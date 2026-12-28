# Briefroom agent engine

The first milestone is one conversation running on one provider. See the [terminal commands](../../README.md#try-the-agent-engine) to try it.

## Principles

1. **Let the provider run the agent.** Submit one user instruction as one native turn. The provider decides how many model calls and tools it needs. The engine observes its events until a terminal status arrives.
2. **Keep roles separate from execution.** A role supplies instructions, a provider and an optional model. The same session API works for a Chief or a specialist. An instruction describes desired behavior. Enforce permissions in code.
3. **Keep native sessions intact.** Each open session owns one local child process and a native thread. Continue the conversation using its thread ID. Never replay the transcript or retry a prompt automatically after a lost connection. A partial reply cannot establish success.
4. **Keep authentication with the provider.** Codex handles ChatGPT sign-in. Briefroom reads the account type and rejects other modes. No access token, transcript or account record is stored in a Briefroom database.
5. **Isolate concurrent work.** One active turn per session. Match notifications by thread and turn IDs. Subscribe before sending the turn because the provider can respond before acknowledging the request. Abort requests wait for confirmation or fail after a timeout.
6. **Keep the boundary testable.** The public contract in [index.ts](src/index.ts) exposes typed events and results. [codex.ts](src/codex.ts) translates the native protocol. [rpc.ts](src/rpc.ts) owns the process connection and declines approval requests. Protocol tests run offline without user credentials.

## Lifecycle

```text
openSession   → initialize → initialized → account/read → thread/start or thread/resume
session.run   → turn/start → text and activity events → turn/completed
signal.abort  → turn/interrupt → wait for the provider's terminal status
session.close → end the local connection
```

Text events are incremental and grouped by item ID. The result contains the last assistant message and a completed or interrupted status. A failed turn rejects and closes the session. To recover, resume the same native thread and check what happened before repeating work.

## Next boundary

A second provider should implement this same session contract through its own runtime. Add delegation above sessions so each specialist can run in a separate thread. That layer will own the relationship between an assigned task, its child thread and the Chief responsible for the reply. External actions will require separate authorization tied to the exact destination and draft.
