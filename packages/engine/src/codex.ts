import type { Agent, Session, SessionOptions, TurnOptions, TurnResult } from './index.ts'
import { CodexRpc, object, type ServerProcess } from './rpc.ts'

function identifier(value: unknown) {
  if (typeof value !== 'string' || !value) throw new Error('Missing Codex identifier')
  return value
}

export async function connectCodex(
  child: ServerProcess,
  agent: Agent,
  options: SessionOptions,
): Promise<Session> {
  const rpc = new CodexRpc(child)
  try {
    await rpc.request('initialize', {
      clientInfo: { name: 'briefroom', title: 'Briefroom', version: '0.1.0' },
      capabilities: null,
    })
    rpc.send({ method: 'initialized', params: {} })
    const { account } = await rpc.request('account/read', { refreshToken: false })
    if (!account || object(account).type !== 'chatgpt') {
      throw new Error('Run codex login and sign in with ChatGPT to use Briefroom.')
    }

    const settings = {
      cwd: options.cwd,
      model: agent.model,
      modelProvider: 'openai',
      developerInstructions: agent.instructions,
      sandbox: 'read-only',
      approvalPolicy: 'on-request',
      approvalsReviewer: 'user',
    }
    const opened =
      options.threadId === undefined
        ? await rpc.request('thread/start', { ...settings, ephemeral: options.ephemeral })
        : await rpc.request('thread/resume', {
            ...settings,
            threadId: identifier(options.threadId),
            excludeTurns: true,
          })
    const threadId = identifier(object(opened.thread).id)
    if (options.threadId && threadId !== options.threadId)
      throw new Error('Codex resumed a different thread')
    if (opened.approvalsReviewer !== 'user' || opened.approvalPolicy !== 'on-request') {
      throw new Error('Codex did not confirm manual approval routing')
    }
    if (opened.modelProvider !== 'openai' || object(opened.sandbox).type !== 'readOnly') {
      throw new Error('Codex did not confirm OpenAI and read-only settings')
    }

    let busy = false
    return {
      threadId,
      async run(prompt, options = {}) {
        if (busy) throw new Error('This thread already has an active turn')
        if (!prompt.trim()) throw new Error('A prompt is required')
        options.signal?.throwIfAborted()
        busy = true
        try {
          return await runTurn(rpc, threadId, prompt, options)
        } finally {
          busy = false
        }
      },
      close: () => rpc.close(),
    }
  } catch (error) {
    rpc.close()
    throw error
  }
}

// A provider turn can contain many model calls. Codex owns that whole loop.
async function runTurn(
  rpc: CodexRpc,
  threadId: string,
  prompt: string,
  { signal, onEvent }: TurnOptions,
): Promise<TurnResult> {
  // Subscribe before turn/start. Items can arrive before its acknowledgement.
  const events = rpc.notifications()
  const messages = new Map<string, string>()
  let text = ''
  let interruptTimeout: NodeJS.Timeout | undefined
  const controller = new AbortController()

  try {
    const { turn } = await rpc.request('turn/start', {
      threadId,
      input: [{ type: 'text', text: prompt, text_elements: [] }],
    })
    const turnId = identifier(object(turn).id)
    function interrupt() {
      interruptTimeout = setTimeout(
        () => rpc.close(new Error('Codex did not confirm interruption')),
        10_000,
      )
      void rpc.request('turn/interrupt', { threadId, turnId }).catch((error) => rpc.close(error))
    }
    if (signal?.aborted) interrupt()
    else signal?.addEventListener('abort', interrupt, { once: true, signal: controller.signal })

    for await (const [method, params] of events) {
      if (params.threadId !== threadId) continue
      if (method === 'turn/completed') {
        const finished = object(params.turn)
        if (finished.id !== turnId) continue
        if (finished.status === 'completed' || finished.status === 'interrupted') {
          return { turnId, status: finished.status, text }
        }
        const message = finished.error ? object(finished.error).message : null
        throw new Error(String(message ?? 'Codex turn failed'))
      }
      if (params.turnId !== turnId) continue
      if (method === 'item/agentMessage/delta' && typeof params.delta === 'string') {
        const itemId = identifier(params.itemId)
        text = (messages.get(itemId) ?? '') + params.delta
        messages.set(itemId, text)
        onEvent?.({ type: 'text', itemId, delta: params.delta })
      } else if (method === 'item/started' || method === 'item/completed') {
        const item = object(params.item)
        if (item.type === 'agentMessage') {
          if (method !== 'item/completed' || typeof item.text !== 'string') continue
          const itemId = identifier(item.id)
          const previous = messages.get(itemId) ?? ''
          text = item.text
          if (text.startsWith(previous) && text.length > previous.length) {
            onEvent?.({ type: 'text', itemId, delta: text.slice(previous.length) })
          }
          messages.set(itemId, text)
        } else if (item.type !== 'userMessage' && item.type !== 'reasoning') {
          onEvent?.({
            type: 'activity',
            name: identifier(item.type),
            stage: method === 'item/started' ? 'started' : 'completed',
          })
        }
      } else if (method === 'briefroom/declined') {
        onEvent?.({ type: 'declined', request: identifier(params.method) })
      }
    }
    throw rpc.disconnectReason
  } catch (error) {
    // Never accept a second turn on a connection with an uncertain outcome.
    rpc.close()
    throw error
  } finally {
    controller.abort()
    clearTimeout(interruptTimeout)
    await events.return?.()
  }
}
