import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'

if (!process.env.CI && existsSync('.git')) {
  const configured = spawnSync('git', ['config', '--get', 'core.hooksPath'], { encoding: 'utf8' })
  if (configured.error) throw configured.error
  const current = configured.stdout.trim()
  const existing = execFileSync('git', ['rev-parse', '--git-path', 'hooks/pre-push'], {
    encoding: 'utf8',
  }).trim()
  if (configured.status === 1 && !existsSync(existing)) {
    execFileSync('git', ['config', '--local', 'core.hooksPath', '.githooks'])
  } else if (current !== '.githooks') {
    console.warn(
      'Preserving your Git hooks. Include .githooks/pre-push in your existing pre-push hook.',
    )
  }
}
