# Plan: CLI Chat Client — Milestone 2

## Plan Overview

Implement the CLI Chat Client (`goc-cli`), the only user-facing component in the GameOnChat system. The client opens a persistent WebSocket connection to the API Service, reads gamer questions from the terminal, and renders grounded answers with agent attribution in the terminal. It is a plain Node.js script — no build step, no NestJS, no framework.

References:
- Roadmap: `../goc-specs/constitution/roadmap.md` — Milestone 2, CLI Chat Client
- Tech Stack: `../goc-specs/constitution/tech-stack.md` — §6 API Gateway (WebSocket protocol)
- API Service contract: `WS /ws?session_id=<uuid>` on port 3003

---

## Goal

Produce a working Node.js CLI package (`goc-cli`) that a developer can run with `node src/index.js`. On startup it generates a session ID, connects to the API Service WebSocket, and enters an interactive prompt loop. The user types gaming questions and receives answers with `[Agent Name]` attribution, source citations on demand, and graceful handling of clarification requests, streaming tokens, and error events.

---

## Acceptance Criteria

1. **Startup:** Running `node src/index.js` prints a welcome banner with the session ID and the `>` prompt within 2 seconds when `API_BASE_URL` is reachable.

2. **Lore query happy path:**
   ```
   > Who is the Master in Fallout?
   [Lore Keeper] The Master, born Richard Moreau...
   >
   ```

3. **Clarification flow:** When the server emits a `clarification` event the CLI prints the clarification message and returns to the prompt without crashing:
   ```
   > I want something fun
   [Clarification] Which type of game are you looking for — action, RPG, or strategy?
   > RPG
   [Recommender] Based on your preference for RPGs...
   >
   ```

4. **Sources command:** After a `response` event, `/sources` prints the retrieved chunks from that response; before any response, prints `No sources available.`
   ```
   > /sources
   [Source 1] "The Master was a brilliant scientist..." — Fallout / Master's Lair (page 3)
   [Source 2] "Richard Moreau experimented with the FEV..." — Fallout / Master's Army (page 1)
   ```

5. **Help command:**
   ```
   > /help
   Available commands:
     /sources  Show retrieved chunks from the last response
     /help     Show this help message
     /exit     Quit the client
   ```

6. **Exit command:** `/exit` closes the WebSocket and exits with code 0.

7. **SIGINT (Ctrl+C):** Identical to `/exit` — closes the WebSocket cleanly before the process exits.

8. **Error event:** Server-emitted `error` events are printed in red and do not crash the process:
   ```
   [Error] Agent unavailable — please try again.
   >
   ```

9. **Connection failure:** When `API_BASE_URL` is unreachable, the CLI prints a descriptive error message in red and exits with code 1:
   ```
   [Connection Error] Could not connect to ws://localhost:3003 — is the API Service running?
   ```

10. **Chunk events (progressive display):** Incoming `chunk` events append their `content` to the current line without a newline. The line is flushed when a `response` event arrives (completing the full answer). If streaming is not active, `chunk` events are silently ignored.

---

## Context

`goc-cli` is the only user-facing surface in the GOC stack. Everything else — the API Service, Router Agent, Lore Keeper, Reranker, retriever services — is internal infrastructure. The CLI exists to let a developer validate the full end-to-end stack during Milestone 2 development.

The API Service (port 3003) is a NestJS + Fastify service with a `@nestjs/websockets` socket.io gateway. The CLI uses `socket.io-client` to match the server's socket.io transport — raw `ws` would require the server to expose a raw WebSocket path.

Session memory is managed server-side: the API Service holds a window buffer per `session_id`. The CLI generates a UUID v4 once at startup and sends it as a query param at connect time (`?session_id=<id>`). No session state needs to survive a CLI restart.

This component is scoped to Milestone 2. Progressive streaming (`chunk` events) is in the Icebox — the CLI must handle `chunk` events gracefully but streaming is not a hard requirement for this milestone.

---

## Execution Steps

### Step 1 — Scaffold the package

- [x] Create `package.json` with name `goc-cli`, `"main": "src/index.js"`, scripts (`start: "node src/index.js"`, `test: "jest"`), and dependencies: `socket.io-client`, `inquirer`, `chalk`, `uuid`, `dotenv`.
- [x] Create `jest.config.js` (CommonJS, `testEnvironment: "node"`, `testMatch: ["**/tests/**/*.test.js"]`).
- [x] Install dev deps: `jest`, `@jest/globals`.
- [x] Create directory skeleton: `src/`, `tests/`.
- [x] Create `src/index.js` as an empty entrypoint (just a `// TODO` comment).

**Verify:**
- `npm install` succeeds with no peer-dep errors.
- `npm test` runs with 0 tests and exits 0.
- `node -e "require('./src/index.js')"` exits without error.

---

### Step 2 — Session ID generation

- [ ] Write failing test `tests/session.test.js`: assert `generateSessionId()` returns a valid UUID v4 string (matches `/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i`), and returns a different value on each call.
- [ ] Implement `src/session.js`: exports `generateSessionId()` that calls `uuidv4()` from the `uuid` package and returns the result.
- [ ] Make tests pass.

**Verify:**
- `generateSessionId()` returns a UUID v4 string matching the regex.
- Two consecutive calls return different values.
- `npm test` passes.

---

### Step 3 — WebSocket client wrapper

- [ ] Write failing test `tests/ws-client.test.js`: mock `socket.io-client`'s `io()` factory; assert `connect(sessionId)` calls `io` with the correct URL (`${API_BASE_URL}/ws?session_id=${sessionId}&api_key=${API_KEY}`), returns a client object with `send(content)` and `disconnect()` methods, and that `send(content)` emits the `message` event with `{ content }`.
- [ ] Implement `src/ws-client.js`: exports `connect(sessionId)` which calls `io(url, { transports: ['websocket'] })` and returns an object with `send(content)` (emits `'message'` with `{ content }`), `disconnect()` (calls `socket.disconnect()`), and `on(event, handler)` (delegates to `socket.on`).
- [ ] Load `API_BASE_URL` (default `ws://localhost:3003`) and `API_KEY` from `process.env` inside the module.
- [ ] Make tests pass.

**Verify:**
- `connect('abc-123')` builds URL `ws://localhost:3003/ws?session_id=abc-123&api_key=` when `API_KEY` is unset.
- `send('hello')` emits `{ event: 'message', payload: { content: 'hello' } }` on the socket.
- `disconnect()` calls `socket.disconnect()`.
- `npm test` passes.

---

### Step 4 — Event renderer

- [ ] Write failing test `tests/renderer.test.js`: spy on `process.stdout.write` and `console.log`; assert:
  - `renderResponse({ content: 'X', agent_used: 'LORE', sources: [] })` prints `[Lore Keeper] X`.
  - `renderResponse({ content: 'X', agent_used: 'RECOMMENDATION' })` prints `[Recommender] X`.
  - `renderResponse({ content: 'X', agent_used: 'HARDWARE' })` prints `[Hardware Expert] X`.
  - `renderResponse({ content: 'X', agent_used: 'GENERAL_CHAT' })` prints `[Chat] X`.
  - `renderClarification({ message: 'M' })` prints `[Clarification] M`.
  - `renderError({ message: 'E' })` output includes `[Error] E` (and chalk red styling applied).
  - `renderChunk({ content: 't' })` calls `process.stdout.write('t')` without a newline.
- [ ] Implement `src/renderer.js`: exports `renderResponse`, `renderClarification`, `renderError`, `renderChunk`, and `renderSources`. Uses `chalk` for colors (green for agent attribution, yellow for clarification, red for error). Agent name mapping: `LORE` → `Lore Keeper`, `RECOMMENDATION` → `Recommender`, `HARDWARE` → `Hardware Expert`, `GENERAL_CHAT` → `Chat`.
- [ ] Make tests pass.

**Verify:**
- All five event types produce the expected stdout output.
- `renderError` output is styled red (chalk wraps the string).
- `renderChunk` does not add a newline.
- Unknown `agent_used` values fall back to displaying the raw string.
- `npm test` passes.

---

### Step 5 — Command parser

- [ ] Write failing test `tests/commands.test.js`: assert `parseCommand(input)` returns:
  - `'/sources'` → `{ isCommand: true, command: 'sources' }`.
  - `'/help'` → `{ isCommand: true, command: 'help' }`.
  - `'/exit'` → `{ isCommand: true, command: 'exit' }`.
  - `'  /sources  '` (leading/trailing whitespace) → `{ isCommand: true, command: 'sources' }`.
  - `'hello world'` → `{ isCommand: false, command: null }`.
  - `''` (empty string) → `{ isCommand: false, command: null }`.
  - `'/unknown'` → `{ isCommand: true, command: 'unknown' }` (parser does not validate commands).
- [ ] Implement `src/commands.js`: exports `parseCommand(input)` which trims the input and returns `{ isCommand, command }`.
- [ ] Make tests pass.

**Verify:**
- All seven cases match expected output.
- `npm test` passes.

---

### Step 6 — Sources display

- [ ] Write failing test `tests/sources.test.js`: spy on `console.log`; assert:
  - `displaySources([])` prints `No sources available.`
  - `displaySources(null)` prints `No sources available.`
  - `displaySources([{ text: 'Chunk A', metadata: { game: 'Fallout', page: 'Master' } }])` prints a line containing `[Source 1]` and `Chunk A`.
  - A sources array with two items prints two `[Source N]` lines.
- [ ] Implement `src/sources.js`: exports `displaySources(sources)` which iterates the array and calls `renderer.renderSources` (or prints directly using chalk). Stores nothing — it only formats and prints.
- [ ] Update `src/renderer.js` to export `renderSources(sources)` used by `displaySources`.
- [ ] Make tests pass.

**Verify:**
- `displaySources(null)` → `No sources available.`
- `displaySources([])` → `No sources available.`
- `displaySources([{ text: 'T', metadata: {} }])` → prints `[Source 1] T`.
- Metadata fields `game` and `page` are appended when present: `— Fallout / Master (page 2)`.
- `npm test` passes.

---

### Step 7 — Input loop

- [ ] Write failing test `tests/input.test.js`: mock `inquirer` prompt; assert:
  - `startInputLoop(handlers)` calls `inquirer.prompt` in a loop.
  - When the user enters a non-command string, `handlers.onMessage(content)` is called.
  - When the user enters `/exit`, `handlers.onExit()` is called and the loop terminates.
  - When the user enters `/sources`, `handlers.onSources()` is called.
  - When the user enters `/help`, `handlers.onHelp()` is called.
  - Empty input (whitespace-only) is ignored — `onMessage` is not called.
- [ ] Implement `src/input.js`: exports `startInputLoop(handlers)` as an async function. Uses `inquirer` `input` prompt in a `while(true)` loop. Calls `parseCommand` on each line; dispatches to the appropriate handler. Breaks the loop when `handlers.onExit()` is called.
- [ ] Make tests pass.

**Verify:**
- Non-command input `'Tell me about Elden Ring'` triggers `onMessage('Tell me about Elden Ring')`.
- `/exit` triggers `onExit()` and the loop does not call `prompt` again.
- Whitespace-only input `'   '` is silently skipped.
- `/help` triggers `onHelp()` without sending a message.
- `npm test` passes.

---

### Step 8 — Main entry point wiring

- [ ] Write failing test `tests/index.test.js`: mock `ws-client`, `session`, `renderer`, `input`, and `sources` modules; assert:
  - `main()` calls `generateSessionId()` once.
  - `main()` calls `connect(sessionId)`.
  - `main()` registers `response`, `clarification`, `chunk`, and `error` event handlers on the client.
  - `main()` calls `startInputLoop` with handlers for `onMessage`, `onSources`, `onHelp`, and `onExit`.
  - On `response` event, the last sources array is stored and `renderResponse` is called.
  - On `onSources` handler call, `displaySources` is called with the stored last sources.
  - On `onExit` handler call, `client.disconnect()` is called before `process.exit(0)`.
- [ ] Implement `src/index.js`: `async function main()` that wires all modules. Prints welcome banner on startup: `GameOnChat CLI — session: <id>`. Stores the last `response.sources` in a local variable. Passes `onMessage` as `(content) => client.send(content)`.
- [ ] Register a `process.on('SIGINT', ...)` handler that calls `client.disconnect()` then `process.exit(0)`.
- [ ] Make tests pass.

**Verify:**
- `main()` wires all event handlers without throwing.
- `onExit` calls `client.disconnect()` then `process.exit(0)`.
- SIGINT handler calls `client.disconnect()` then `process.exit(0)`.
- After a `response` event, the internal `lastSources` variable holds the response's `sources` array.
- `npm test` passes.

---

### Step 9 — `.env.example` and graceful connection error handling

- [ ] Create `.env.example` with:
  ```
  API_BASE_URL=ws://localhost:3003
  API_KEY=
  ```
- [ ] Update `src/ws-client.js` to listen for the socket `connect_error` event: on error, call `renderError({ message: 'Could not connect to <url> — is the API Service running?' })` and `process.exit(1)`.
- [ ] Write failing test `tests/ws-client-error.test.js`: mock `io` to emit `connect_error`; assert `renderError` is called with the descriptive message and `process.exit` is called with `1`.
- [ ] Make tests pass.

**Verify:**
- With API Service unreachable, the CLI prints the connection error in red and exits with code 1.
- With API Service reachable, no error is emitted.
- `.env.example` is committed; `.env` is listed in `.gitignore`.
- `npm test` passes with all prior tests still green.
