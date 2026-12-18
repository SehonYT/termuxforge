const colors=process.stdout.isTTY && !('NO_COLOR' in process.env) && process.env.TERM!=='dumb'
const paint=(code,text)=>colors?'\x1b['+code+'m'+text+'\x1b[0m':text
const blue=s=>paint('1;94',s)
const mint=s=>paint('1;92',s)
const bold=s=>paint('1',s)
const titles={codex:'Codex',opencode:'OpenCode',freebuff:'Freebuff',agy:'Antigravity'}
export function heading(label) {
  console.log('\n  '+blue('❯_')+'  '+bold('TermuxForge')+'  /  '+label+'\n')
}
export function packageTitle(name,version) {
  heading(titles[name]+' '+version)
}
export function step(n,label) {
  const bar=blue('━'.repeat(n*2))+paint('90','─'.repeat((4-n)*2))
  console.log('  '+bar+'  '+bold(n+'/4')+'  '+label)
}
export function ready(name) {
  console.log('\n  '+mint('✓ Ready')+'   '+bold('tforge '+name)+'\n')
}
export function row(name,version,installed) {
  const state=installed?mint('● '+installed):paint('90','○ Available')
  console.log('  '+bold(name.padEnd(10))+' '+version.padEnd(9)+' '+state)
}
