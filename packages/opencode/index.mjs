import {setLoader} from '../../shared/elf/index.mjs'

// OpenCode 2 uses the Bun executable in the platform-specific npm package.
export const checks = [['debug','paths']]
export function prepare({file,lib}) { setLoader(file,lib) }
