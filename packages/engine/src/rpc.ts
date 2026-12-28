import type { ChildProcessByStdio } from 'node:child_process'
import { EventEmitter, on } from 'node:events'
import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'

export type ServerProcess = ChildProcessByStdio<Writable, Readable, null>
type Fields = Record<string, unknown>

export function object(value: unknown): Fields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Invalid Codex response')
  }
  return value as Fields
}

type Pending = {
  resolve: (result: Fields) => void
  reject: (error: Error) => void
  timeout: NodeJS.Timeout
}

// Server requests and client requests have independent ID spaces.
export class CodexRpc {
  private nextId = 0
  private pending = new Map<number, Pending>()
  private failure?: Error
  private child: ServerProcess
  private events = new EventEmitter<{ notification: [string, Fields]; close: [] }>()

  notifications(): AsyncIterableIterator<[string, Fields]> {
    if (this.failure) throw this.failure
    return on(this.events, 'notification', { close: ['close'] }) as AsyncIterableIterator<
      [string, Fields]
    >
  }

  get disconnectReason() {
    return this.failure ?? new Error('Codex disconnected')
  }

  constructor(child: ServerProcess) {
    this.child = child
    child.once('error', (error) => this.close(error))
    child.stdin.on('error', (error) => this.close(error))
    const lines = createInterface({ input: child.stdout })
    lines.once('error', (error) => this.close(error))
    lines.once('close', () => this.close(new Error('Codex disconnected')))
    lines.on('line', (line) => {
      if (this.failure) return
      try {
        this.receive(object(JSON.parse(line)))
      } catch (error) {
        this.close(
          error instanceof SyntaxError
            ? new Error('Invalid Codex JSON')
            : error instanceof Error
              ? error
              : new Error(String(error)),
        )
      }
    })
  }

  send(message: Fields) {
    if (this.failure) throw this.failure
    this.child.stdin.write(`${JSON.stringify(message)}\n`)
  }

  request(method: string, params: Fields) {
    return new Promise<Fields>((resolve, reject) => {
      if (this.failure) return reject(this.failure)
      const id = ++this.nextId
      const timeout = setTimeout(
        () => this.close(new Error(`Codex timed out on ${method}`)),
        30_000,
      )
      this.pending.set(id, { resolve, reject, timeout })
      this.send({ id, method, params })
    })
  }

  private receive({ id, method, params, result, error }: Fields) {
    if (typeof method === 'string') {
      if (id === undefined) {
        this.events.emit('notification', method, object(params ?? {}))
        return
      }
      // There is no human approval UI yet. Never grant additional permissions.
      if (
        method === 'item/commandExecution/requestApproval' ||
        method === 'item/fileChange/requestApproval'
      ) {
        this.send({ id, result: { decision: 'decline' } })
      } else if (method === 'item/permissions/requestApproval') {
        this.send({ id, result: { permissions: {}, scope: 'turn' } })
      } else {
        this.send({ id, error: { code: -32601, message: 'Unsupported server request' } })
      }
      this.events.emit('notification', 'briefroom/declined', { ...object(params ?? {}), method })
      return
    }

    if (typeof id !== 'number') throw new Error('Invalid Codex response ID')
    const request = this.pending.get(id)
    if (!request) return
    if (error) request.reject(new Error(String(object(error).message ?? 'Codex request failed')))
    else request.resolve(object(result))
    clearTimeout(request.timeout)
    this.pending.delete(id)
  }

  close(reason = new Error('Session closed')) {
    if (this.failure) return
    this.failure = reason
    for (const request of this.pending.values()) {
      clearTimeout(request.timeout)
      request.reject(reason)
    }
    this.pending.clear()
    this.events.emit('close')
    this.child.stdin.end()
    this.child.kill()
  }
}
