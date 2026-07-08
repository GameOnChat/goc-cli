# Validation: CLI Chat Client

## Definition of Done

The implementation is complete and mergeable when all of the following pass.

---

## Automated Checks

```bash
cd goc-cli
npm install
npm test   # must exit 0, all tests green
```

Expected test files and coverage:

| Test file | What it covers |
|---|---|
| `tests/session.test.js` | UUID v4 format, uniqueness across calls |
| `tests/ws-client.test.js` | URL construction, `message` event emission, `disconnect()` delegation |
| `tests/ws-client-error.test.js` | `connect_error` → `renderError` + `process.exit(1)` |
| `tests/renderer.test.js` | All five event types rendered to stdout; agent name mapping; chalk red on error; `renderChunk` no-newline |
| `tests/commands.test.js` | All seven `parseCommand` cases; whitespace trimming; unknown commands pass through |
| `tests/sources.test.js` | `null` and `[]` → `No sources available.`; single and multi-source formatting |
| `tests/input.test.js` | `onMessage`, `onExit`, `onSources`, `onHelp` dispatch; empty input ignored; loop terminates on exit |
| `tests/index.test.js` | Full wiring: `generateSessionId`, `connect`, event handler registration, `lastSources` storage, `onExit` calls `disconnect` then `process.exit(0)`, SIGINT handler |

---

## Manual Smoke Test

Requires a running API Service on `ws://localhost:3003`.

```bash
cd goc-cli
cp .env.example .env
# optionally set API_KEY in .env
node src/index.js
```

**Full chat flow:**

1. CLI prints welcome banner with session ID and `>` prompt.
2. Type `Who is the Master in Fallout?` → response appears as `[Lore Keeper] <answer>`.
3. Type `/sources` → retrieved chunks from the lore response are printed with `[Source N]` labels.
4. Type `/help` → available commands are listed.
5. Type `/exit` → process exits cleanly with code 0 (verify with `echo $?`).

**Ctrl+C exit:**

1. Start the CLI.
2. Press Ctrl+C at the prompt.
3. Process exits with code 0 — no stack trace, no hanging process.

**Connection failure:**

```bash
API_BASE_URL=ws://localhost:9999 node src/index.js
```

Expected: error printed in red (`[Connection Error] Could not connect to ws://localhost:9999 — is the API Service running?`), process exits with code 1 (verify with `echo $?`).

**Error event handling:**

Trigger a server error response (e.g. by sending a query that causes the router to fail). Expected: error message appears in red in the terminal, the prompt re-appears, and the process does not crash.

---

## Structural Checks

- [ ] `src/index.js` exports (or contains) `async function main()` and calls it
- [ ] `src/session.js` exports `generateSessionId()`
- [ ] `src/ws-client.js` exports `connect(sessionId)`
- [ ] `src/renderer.js` exports `renderResponse`, `renderClarification`, `renderError`, `renderChunk`, `renderSources`
- [ ] `src/commands.js` exports `parseCommand(input)`
- [ ] `src/sources.js` exports `displaySources(sources)`
- [ ] `src/input.js` exports `startInputLoop(handlers)`
- [ ] `.env.example` committed with `API_BASE_URL` and `API_KEY` placeholders
- [ ] `.env` listed in `.gitignore`
- [ ] No hardcoded URLs or API keys in any source file
- [ ] `npm test` exits 0 with all test files green
