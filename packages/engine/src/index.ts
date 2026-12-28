import { spawn } from 'node:child_process'
import { connectCodex } from './codex.ts'

export type Agent = {
  provider: 'codex'
  instructions: string
  model?: string
}

export type AgentEvent =
  | { type: 'text'; itemId: string; delta: string }
  | { type: 'activity'; name: string; stage: 'started' | 'completed' }
  | { type: 'declined'; request: string }

export type TurnOptions = {
  signal?: AbortSignal
  onEvent?: (event: AgentEvent) => void
}

export type TurnResult = { turnId: string; status: 'completed' | 'interrupted'; text: string }

export interface Session {
  readonly threadId: string
  run(prompt: string, options?: TurnOptions): Promise<TurnResult>
  close(): void
}

export type SessionOptions = { cwd: string; threadId?: string; ephemeral?: boolean }

export function openSession(agent: Agent, options: SessionOptions): Promise<Session> {
  if (agent.provider !== 'codex') throw new Error('Unsupported provider')
  const child = spawn('codex', ['app-server', '--forced-login-method', 'chatgpt'], {
    cwd: options.cwd,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  return connectCodex(child, agent, options)
}
