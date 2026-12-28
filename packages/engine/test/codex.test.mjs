import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createInterface } from 'node:readline'
import { PassThrough } from 'node:stream'
import test from 'node:test'
import { connectCodex } from '../src/codex.ts'

const agent = { provider: 'codex', instructions: 'Draft only.', model: 'test-model' }

// Run the real line protocol without a Codex installation, account or network.
function server(t) {
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const child = Object.assign(new EventEmitter(), { stdin, stdout, kill: () => stdout.end() })
  const lines = createInterface({ input: stdin })[Symbol.asyncIterator]()
  t.after(() => {
    stdin.end()
    stdout.end()
  })
  t.signal.addEventListener('abort', () => stdout.end())
  return {
    open: (threadId) => connectCodex(child, agent, { cwd: '/work', threadId }),
    async read(method) {
      const message = JSON.parse((await lines.next()).value)
      assert.equal(message.method, method)
      return message
    },
    send: (message) => stdout.write(`${JSON.stringify(message)}\n`),
    disconnect: () => stdout.end(),
  }
}

async function initialize(peer, threadId, type = 'chatgpt') {
  const session = peer.open(threadId)
  const init = await peer.read('initialize')
  peer.send({ id: init.id, result: {} })
  await peer.read('initialized')
  const account = await peer.read('account/read')
  peer.send({ id: account.id, result: { account: type ? { type } : null } })
  return { session }
}

async function ready(t, threadId, sandbox = 'readOnly') {
  const peer = server(t)
  const { session } = await initialize(peer, threadId)
  const request = await peer.read(threadId ? 'thread/resume' : 'thread/start')
  assert.equal(request.params.threadId, threadId)
  assert.equal(request.params.developerInstructions, agent.instructions)
  assert.equal(request.params.modelProvider, 'openai')
  assert.equal(request.params.model, agent.model)
  assert.equal(request.params.sandbox, 'read-only')
  assert.equal(request.params.approvalPolicy, 'on-request')
  assert.equal(request.params.approvalsReviewer, 'user')
  peer.send({
    id: request.id,
    result: {
      thread: { id: threadId ?? 'thread' },
      approvalPolicy: 'on-request',
      approvalsReviewer: 'user',
      modelProvider: 'openai',
      sandbox: { type: sandbox },
    },
  })
  return { peer, session: await session }
}

function finish(peer, status, id = 'turn') {
  peer.send({
    method: 'turn/completed',
    params: {
      threadId: 'thread',
      turn: {
        id,
        status,
        error: status === 'failed' ? { message: 'Provider failed' } : null,
      },
    },
  })
}

test('turns isolate early events by thread and turn, and avoid duplicating final text', async (t) => {
  const { peer, session } = await ready(t)
  const events = []
  const result = session.run('Find roles', { onEvent: (event) => events.push(event) })
  const request = await peer.read('turn/start')
  assert.equal(request.params.input[0].text, 'Find roles')
  assert.equal(request.params.threadId, session.threadId)
  const params = { threadId: 'thread', turnId: 'turn', itemId: 'reply', delta: 'Found' }
  const method = 'item/agentMessage/delta'
  peer.send({ method, params: { ...params, threadId: 'other' } })
  peer.send({ method, params: { ...params, turnId: 'other' } })
  peer.send({ method, params })
  peer.send({ id: request.id, result: { turn: { id: 'turn' } } })
  finish(peer, 'failed', 'other')
  peer.send({
    method: 'item/completed',
    params: {
      ...params,
      item: { type: 'agentMessage', id: 'reply', text: 'Found two' },
    },
  })
  finish(peer, 'completed')
  assert.deepEqual(await result, { status: 'completed', turnId: 'turn', text: 'Found two' })
  assert.deepEqual(
    events.map((event) => event.delta),
    ['Found', ' two'],
  )
  session.close()
  await assert.rejects(session.run('Closed'), /Session closed/)
})

test('resume targets the original native thread and handles cancellation before start acknowledgement', async (t) => {
  const { peer, session } = await ready(t, 'thread')
  const controller = new AbortController()
  const result = session.run('Start', { signal: controller.signal })
  const request = await peer.read('turn/start')
  await assert.rejects(session.run('Overlap'), /active turn/)
  controller.abort()
  peer.send({ id: request.id, result: { turn: { id: 'turn' } } })
  const stop = await peer.read('turn/interrupt')
  assert.deepEqual(stop.params, { threadId: 'thread', turnId: 'turn' })
  peer.send({ id: stop.id, result: {} })
  finish(peer, 'interrupted')
  assert.equal((await result).status, 'interrupted')
  const next = session.run('Continue')
  const again = await peer.read('turn/start')
  peer.send({ id: again.id, result: { turn: { id: 'next' } } })
  finish(peer, 'completed', 'next')
  assert.equal((await next).status, 'completed')
  session.close()
})

test('denies permission requests even when their IDs overlap outgoing requests', async (t) => {
  const { peer, session } = await ready(t)
  const events = []
  const result = session.run('Research', { onEvent: (event) => events.push(event) })
  const { id } = await peer.read('turn/start')
  const params = { threadId: 'thread', turnId: 'turn' }
  for (const kind of ['commandExecution', 'fileChange', 'permissions']) {
    peer.send({ id, method: `item/${kind}/requestApproval`, params })
    const response = await peer.read()
    assert.equal(response.id, id)
    assert.deepEqual(
      response.result,
      kind === 'permissions' ? { permissions: {}, scope: 'turn' } : { decision: 'decline' },
    )
  }
  peer.send({ id, result: { turn: { id: 'turn' } } })
  finish(peer, 'completed')
  await result
  assert.deepEqual(
    events.map((event) => event.type),
    ['declined', 'declined', 'declined'],
  )
  session.close()
})

test('no implicit API billing or elevated sandbox', async (t) => {
  for (const type of ['apiKey', null]) {
    const { session } = await initialize(server(t), undefined, type)
    await assert.rejects(session, /codex login/)
  }
  await assert.rejects(ready(t, undefined, 'workspaceWrite'), /read-only/)
})

test('turn failures and dropped connections reject without replaying the prompt', async (t) => {
  for (const failure of ['failed', 'disconnect']) {
    const { peer, session } = await ready(t)
    const result = session.run('Start')
    const { id } = await peer.read('turn/start')
    peer.send({ id, result: { turn: { id: 'turn' } } })
    if (failure === 'failed') finish(peer, 'failed')
    else peer.disconnect()
    await assert.rejects(result, failure === 'failed' ? /Provider failed/ : /disconnected/)
  }
})
