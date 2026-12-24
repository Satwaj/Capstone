# Architecture

## The whole picture

```mermaid
flowchart LR
  B[Browser] -->|pages, /api| G[API services]
  B -->|files, terminal, preview| R[Router or workspace host]
  G --> M[(MongoDB)]
  G -.->|shared rate limits| X[(Redis)]
  G -->|chat| Q[Groq models]
  G -->|start, stop| S
  R --> S
  subgraph S[One sandbox per open project]
    A[Agent: files, terminal, builds] --- V[Vite: live preview]
  end
  G -.->|sign-in alerts| K[RabbitMQ] --> E[Email]
```

Dotted lines are optional. If Redis, RabbitMQ or email is missing, the app still works.

## Two ways to run sandboxes

| | Kubernetes | Workspace host |
| --- | --- | --- |
| Used on | Laptop, AWS | Render, docker compose |
| A sandbox is | A pod | Two Linux processes with their own user |
| Address | `id.preview.example.com` | `host/s/id/preview/` |
| Separation | Containers, network rules, quotas | Linux users and file permissions |

Render cannot create containers on demand, so the original design could not run there. Both versions sit behind the same three functions, `create`, `destroy` and `list`, in `Sandbox/server/src/runtime`. The rest of the code does not know which one is active.

## What happens when you send a message

```mermaid
sequenceDiagram
  participant U as Browser
  participant A as AI service
  participant S as Sandbox
  participant M as Model
  U->>S: save a version (so it can be undone)
  U->>A: message
  A->>S: file list and the likely files
  A->>M: message + files
  M-->>A: edits
  A->>S: write files
  S-->>U: preview updates
  A->>S: does it compile?
  alt errors
    A->>M: fix these errors (at most twice)
  end
  A-->>U: summary
```

## Decisions

**Few tokens.** The free models allow 8,000 tokens a minute. Likely files are sent with the question instead of being asked for, long results are shortened when resent, animations are imported instead of written, and the compile check does not use the model at all. The closing message travels with the last edit, so a typical request needs one model call, or about 3,000 tokens.

**Fallback models.** Each model has its own allowance. When one is at its limit the next takes over, and if all are, the request waits for the shortest delay.

**Versions work like Git.** Each file's content is stored once under its hash. A version is a list of paths and hashes, so fifty versions of a project take little more space than one.

**A cleanup loop instead of expiry events.** The first design deleted sandboxes when a Redis key expired. If the service was restarting at that moment, the event was lost and the pod ran for ever. Now a loop compares the database with what is running every minute, so a missed step is corrected on the next pass. Kubernetes itself works this way.

**One sandbox per project, guaranteed by the database.** A unique index allows one active sandbox per project, so two tabs opened together share one instead of racing.

**One image, many services.** All backend services share an image and differ in the start command. Locally and on Render one process runs them all. On Kubernetes each has its own deployment and scales separately.

**Built for a very small server.** Render's free plan gives a tenth of a CPU, so one second of work takes ten. Measured at that speed on a laptop, opening the first project after a sleep went from failing after 160 seconds to ready in 2, with the preview loaded in 7. What made the difference:

- The AI libraries, the slowest to load, are loaded on first use.
- Node's compiled code, and browser-ready copies of React, the icons, charts and animations, are made while the image is built. Vite never processes them again.
- Projects share one read-only set of packages, found one folder up. `npm install` in a sandbox fetches only what is missing.
- While nobody is using the host, one blank sandbox is kept ready and handed to the next person.
- The app answers before its databases have connected, and wakes the workspace while it is still starting itself.

**Memory is the other limit.** Everything has to fit in 512 MB. Preparing the standard packages with Vite took up to 700 MB and was repeated whenever a package was installed, which made Render restart the service. Now Vite only processes what a project adds. Installs and builds take turns, and when two people are working, a project's preview pauses while it is being published. Two heavy projects publishing together peak at about 425 MB. The local setup has the same limit, so the tests would notice if this got worse.

**Guests can become users.** When a guest signs in with Google, the auth service sends each service a signed ticket, valid for one minute, and each moves its own data. If any step fails, the person stays a guest, nothing is lost, and trying again is safe.

## Security

User code is treated as hostile.

- Each sandbox has a token derived from the server's secret. The agent rejects every request without it.
- Sandbox ids must be UUIDs, because they become part of internal addresses.
- File paths are checked after following links, so a project cannot reach outside its folder.
- On Kubernetes, sandboxes run without root, without cluster credentials, in their own namespace, and cannot reach private addresses.
- Published sites are served from a separate origin, so their scripts cannot read a user's session.
- Sessions are in an httpOnly cookie, never in the address bar or in local storage.

## Known limits

- On Render, sandboxes share one machine's memory. A heavy build can slow down its neighbour.
- The sandbox service runs as a single copy, because it queues version saves in memory.
- A guest who signs out without saving to Google cannot get their projects back.
