# Requirements: CLI Chat Client

## Server-Side Stack Context

All GOC server-side services use **NestJS** as the standard framework:

| Service | Stack |
|---|---|
| API Gateway (`goc-api-service`, port 3003) | NestJS + Fastify adapter + `@nestjs/websockets` (socket.io gateway) |
| Retriever services (`goc-retriever-lore`, etc.) | NestJS + Fastify adapter |
| Lore Keeper agent (`goc-lore-agent`, port 3002) | NestJS + LangChain.js |
| Reranker (`goc-reranker`) | NestJS + Fastify adapter + Cohere API |

The CLI is the one exception: it is a plain Node.js terminal process. NestJS is a server-side framework for building structured HTTP/WebSocket services — it is not appropriate for a terminal application with no HTTP server, no dependency injection container, and no request lifecycle. The CLI connects to the NestJS-based API Gateway over socket.io (`socket.io-client` on the client side, `@nestjs/websockets` on the server side).

---

## Scope

This spec covers only the `goc-cli` Node.js package. It does not cover:
- Implementing the API Service or its WebSocket gateway (separate Milestone 2 component).
- The Router Agent, Lore Keeper agent, or any backend service.
- Streaming token delivery from the generation LLM (Icebox — `chunk` event handling is included as a no-op that does not crash, but progressive streaming is not a hard requirement for this milestone).
- Session persistence across process restarts (session_id is ephemeral by design).
- Authentication beyond passing `API_KEY` as a query param at connect time.

---

## Key Decisions

| Decision | Choice | Rationale |
|---|---|---|
| WebSocket library | `socket.io-client` | The API Service uses `@nestjs/websockets` with socket.io. Using `socket.io-client` ensures protocol-level compatibility (socket.io uses a custom framing layer over WebSocket — a raw `ws` client would fail the handshake unless the server explicitly exposes a raw WebSocket path). |
| Input library | `inquirer` | `readline` (built-in) is simpler but its async API requires manual event loop management and SIGINT handling that is error-prone. `inquirer` provides a clean promise-based `input` prompt, reliable Ctrl+C handling, and better cross-platform terminal behaviour, at the cost of one well-maintained dependency. |
| Color library | `chalk` | `chalk` is the most widely adopted Node.js terminal color library, has a clean tagged template API, auto-detects color support (respects `NO_COLOR`/`FORCE_COLOR`), and is actively maintained. `picocolors` is lighter but lacks the same ecosystem maturity. |
| Package format | CommonJS (`"type": "commonjs"`) | Consistent with `goc-lore-agent` and the data pipeline. No build step — scripts run directly with `node`. ESM would require `.mjs` extensions or `"type": "module"` which conflicts with the project's existing CommonJS convention. |
| Session ID | UUID v4 (in-process only) | Session state is managed server-side by the API Service. The CLI generates one UUID v4 at startup and reuses it for the process lifetime. No persistence is needed — restarting the CLI starts a fresh session. |
| Test framework | Jest | Standard Node.js choice; consistent with `goc-lore-agent`. No build step needed for CommonJS. |

---

## Constraints

- Node.js >= 18 (native `fetch` availability, though not used directly; consistent with goc-lore-agent).
- No TypeScript — plain JavaScript (CommonJS). No build step.
- No network calls in unit tests — `socket.io-client` and `inquirer` must be mocked.
- `.env` is gitignored; `.env.example` is committed with placeholder values.
- No hardcoded URLs or API keys in source files.
- The CLI is a developer tool for Milestone 2 validation — not a production user-facing product. UX polish is secondary to correctness and reliability.

---

## `chunk` Event Handling Design

`chunk` events carry a single streamed token: `{ content: string }`. The CLI handles them as follows:

1. On `chunk` received: call `process.stdout.write(content)` — appends the token to the current terminal line without a newline.
2. On `response` received: the `response` event carries the full assembled answer. The CLI flushes a newline (`process.stdout.write('\n')`), then renders the full response with agent attribution over the already-printed stream tokens.

In Milestone 2 the API Service does not stream — it emits a single `response` event. The CLI must not crash if `chunk` events arrive, but progressive display is not validated in this milestone's acceptance criteria.

---

## `/sources` Design

The last `response` event's `sources` array is stored in a single in-memory variable (`lastSources`) in `src/index.js`. It is overwritten on every new `response` event. Calling `/sources` reads and prints `lastSources`.

- If `lastSources` is `null` or an empty array, prints `No sources available.`
- Each source is printed as `[Source N] "<text>" — <game> / <page> (page <chunk_index>)` using available metadata fields.
- Metadata fields are optional — if absent, the source line prints only the text.

---

## Graceful Shutdown

On `/exit` command or SIGINT (Ctrl+C):
1. Call `client.disconnect()` to close the socket cleanly.
2. Call `process.exit(0)`.

The shutdown does not wait for an ACK from the server. socket.io's `disconnect()` is synchronous from the client's perspective — it sends a disconnect packet and closes the transport immediately. A 2-second wait before force-exit is not needed because the CLI holds no server-side resources that require cleanup coordination.

---

## Auth

`API_KEY` is read from `process.env.API_KEY` and appended as a query param at connect time:

```
ws://localhost:3003/ws?session_id=<uuid>&api_key=<key>
```

When `API_KEY` is unset or empty the param is still appended as `api_key=` — the API Service decides whether to reject unauthenticated connections. The CLI does not validate the key locally.
