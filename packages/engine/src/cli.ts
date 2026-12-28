import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'
import { openSession } from './index.ts'

async function main() {
  const { values } = parseArgs({
    options: { resume: { type: 'string' }, check: { type: 'boolean' } },
  })
  const session = await openSession(
    {
      provider: 'codex',
      instructions:
        'You are a Briefroom assistant. Research and draft only. Never send, submit or change external data.',
    },
    { cwd: process.cwd(), threadId: values.resume, ephemeral: values.check },
  )

  try {
    if (values.check) {
      console.log('Codex connected with ChatGPT. Read-only thread ready. No prompt sent.')
      return
    }
    const input = createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: 'You > ',
    })
    let active: AbortController | undefined
    const stop = () => {
      if (active) active.abort()
      else input.close()
    }
    input.on('SIGINT', stop)
    process.on('SIGINT', stop)
    try {
      console.error('One message per line. Ctrl+C stops a turn. /exit closes the session.')
      console.error(`Resume after a turn with pnpm agent --resume ${session.threadId}`)
      if (input.terminal) input.prompt()
      for await (const line of input) {
        if (line.trim() === '/exit') break
        if (line.trim()) {
          active = new AbortController()
          let lastId: string | undefined
          const result = await session.run(line, {
            signal: active.signal,
            onEvent(event) {
              if (event.type === 'text') {
                if (lastId && lastId !== event.itemId) process.stdout.write('\n')
                process.stdout.write(event.delta)
                lastId = event.itemId
              } else if (event.type === 'declined') {
                console.error(`\n[Declined ${event.request}]`)
              } else if (event.stage === 'started') {
                console.error(`\n[${event.name}]`)
              }
            },
          })
          active = undefined
          console.log(result.status === 'interrupted' ? '\n[Interrupted]' : '')
        }
        if (input.terminal) input.prompt()
      }
    } finally {
      process.off('SIGINT', stop)
      input.close()
    }
  } finally {
    session.close()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
