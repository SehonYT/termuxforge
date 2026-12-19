/* LD_PRELOAD shim: glibc syscall() firewall for Android 10 app seccomp.
 * Blocked arm64 syscall numbers get a proper ENOSYS (with errno) instead of
 * SIGSYS; everything else is forwarded through an inline svc. */
extern long *__errno_location(void);

static int blocked_nr(long nr) {
  switch (nr) {
    case 99: case 283: case 291: case 424: case 434: case 435: case 436:
    case 437: case 438: case 439: case 440: case 441:
      return 1;
  }
  return 0;
}

long syscall(long nr, long a1, long a2, long a3, long a4, long a5, long a6) {
  register long x8 asm("x8") = nr;
  register long x0 asm("x0") = a1;
  register long x1 asm("x1") = a2;
  register long x2 asm("x2") = a3;
  register long x3 asm("x3") = a4;
  register long x4 asm("x4") = a5;
  register long x5 asm("x5") = a6;
  register long ret asm("x0");
  if (blocked_nr(nr)) {
    *__errno_location() = 38; /* ENOSYS */
    return -1;
  }
  asm volatile("svc #0"
    : "=r"(ret)
    : "r"(x8), "0"(x0), "r"(x1), "r"(x2), "r"(x3), "r"(x4), "r"(x5)
    : "memory", "cc");
  if (ret >= -4095 && ret <= -1) {
    *__errno_location() = -ret;
    return -1;
  }
  return ret;
}
