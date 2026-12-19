const {execFileSync}=require('node:child_process')
const {join}=require('node:path')
exports.applyNativePatch=(file,version,target)=>{
  execFileSync(process.execPath,[join(__dirname,'hook.mjs'),file,version,target],{stdio:'inherit',timeout:180000})
  return true
}
