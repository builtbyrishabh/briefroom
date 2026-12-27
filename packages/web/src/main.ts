import { mountBrief } from '@briefroom/ui'
import '@briefroom/ui/styles.css'

const root = document.getElementById('app')
if (!root) throw new Error('Missing application root')
mountBrief(root)
