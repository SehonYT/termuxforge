#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
#include <errno.h>
#include <string.h>
#include <signal.h>
#include <sys/ptrace.h>
#include <sys/wait.h>
#include <sys/uio.h>

struct regs64 { unsigned long long x[31]; unsigned long long sp, pc, pstate; };

int main(int argc, char **argv) {
  if (argc < 2) { fprintf(stderr, "usage: %s prog [args...]\n", argv[0]); return 2; }
  pid_t pid = fork();
  if (pid == 0) {
    ptrace(PTRACE_TRACEME, 0, 0, 0);
    execv(argv[1], argv + 1);
    _exit(127);
  }
  int status;
  if (waitpid(pid, &status, 0) < 0) { perror("wait1"); return 1; }
  long opts = PTRACE_O_EXITKILL | PTRACE_O_TRACESYSGOOD;
  if (ptrace(PTRACE_SETOPTIONS, pid, 0, (void *)opts) < 0) { perror("setoptions"); return 1; }
  int entered = 0, exec_done = 0;
  unsigned long long n = 0;
  int deliver = 0;
  for (;;) {
    if (ptrace(PTRACE_SYSCALL, pid, 0, (void *)(long)deliver) < 0) {
      if (errno == ESRCH) break;
      perror("ptrace_syscall"); break;
    }
    deliver = 0;
    if (waitpid(pid, &status, 0) < 0) break;
    if (WIFEXITED(status)) { printf("[exit %d after %llu syscalls]\n", WEXITSTATUS(status), n); break; }
    if (WIFSIGNALED(status)) { printf("[killed by signal %d after %llu syscalls]\n", WTERMSIG(status), n); break; }
    if (WIFSTOPPED(status)) {
      int st = WSTOPSIG(status);
      if (st == (SIGTRAP | 0x80)) {
        struct regs64 r; struct iovec iov = { &r, sizeof(r) };
        if (ptrace(PTRACE_GETREGSET, pid, (void *)1, &iov) < 0) { }
        entered = !entered;
        n++;
      } else if (st == SIGTRAP && !exec_done) {
        exec_done = 1;
      } else {
        printf("[stopped by signal %d after %llu syscalls]\n", st, n);
        unsigned int si[16];
        memset(si, 0, sizeof(si));
        if (ptrace(PTRACE_GETSIGINFO, pid, 0, si) == 0) {
          printf("signo=%u code=%u syscall=%u arch=%08x call_addr32=%08x\n", si[0], si[2], si[4], si[5], si[3]);
        }
        char pbuf[64];
        snprintf(pbuf, sizeof pbuf, "/proc/%d/maps", pid);
        FILE *f = fopen(pbuf, "r");
        if (f) {
          char line[512];
          while (fgets(line, sizeof line, f))
            if (strstr(line, "antigravity") || strstr(line, "lib") || strstr(line, "ld-linux"))
              printf("MAPS %s", line);
          fclose(f);
        }
        fflush(stdout);
        deliver = st;
      }
    }
  }
  return 0;
}
