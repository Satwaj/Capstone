# What this project teaches

Each topic names the file to open, and a question an interviewer might ask.

## Backend

| Topic | Open | Can you explain |
| --- | --- | --- |
| Sessions with cookies and JWT | `shared/src/auth.js` | Why is the token in an httpOnly cookie and not in local storage? |
| OAuth sign-in | `Auth/src/config/passport.js` | What attack does the `state` value prevent? |
| CSRF protection | `shared/src/service.js`, `checkOrigin` | Why can another website not submit a form as you? |
| Rate limiting | `shared/src/rate-limit.js` | Why does it use Redis when there are several copies? |
| Message queues | `notification/src/mq.js` | Why is a failed email retried once and then dropped? |
| Streaming | `Ai-orchestration/src/routes/agent.routes.js` | Why Server-Sent Events here and WebSockets for the terminal? |

## System design

| Topic | Open | Can you explain |
| --- | --- | --- |
| Interfaces between parts | `Sandbox/server/src/runtime` | How can the same code run on Kubernetes and Render? |
| Reconciliation loops | `Sandbox/server/src/services/sweeper.js` | What goes wrong if you rely only on events? |
| Content-addressed storage | `Sandbox/server/src/services/checkpoints.js` | How do fifty versions fit in the space of one? |
| Races and unique indexes | `Sandbox/server/src/models/sandbox.model.js` | Two tabs press Start together. What happens? |
| Moving data between services | `Auth/src/routes/auth.routes.js`, `adoptGuest` | Why must the move be safe to repeat? |
| Working within a memory limit | `Sandbox/host/prepare.js`, `makeRoomForBuild` | Why did installing one small package use 480 MB? |
| Doing work ahead of time | `Sandbox/host/src/manager.js`, `prepareStandby` | What does a standby cost, and when is it worth it? |
| Working without a dependency | `shared/src/rate-limit.js` | What should happen when Redis is down? |

## AI engineering

| Topic | Open | Can you explain |
| --- | --- | --- |
| Tool calling | `Ai-orchestration/src/agents/tools.js` | Why must `old_text` match exactly once? |
| Prompt design | `Ai-orchestration/src/agents/prompts.js` | Why is every line kept short? |
| Saving tokens | `Ai-orchestration/src/agents/middleware.js` | Models have no memory, so what is sent with each call? |
| Self-repair | `Ai-orchestration/src/agents/code.agent.js` | Who checks the work, and why not the model? |

A lesson from building it: to save tokens, the model's earlier edits were first cut from the conversation. It then forgot them and added the same import twice. Later, a note saying a file was "already saved" made it doubt its work and save the same files eleven times. Some context is worth paying for, and what a tool tells a model matters as much as the prompt.

## DevOps

| Topic | Open | Can you explain |
| --- | --- | --- |
| Docker layers | `Dockerfile` | Why is `package.json` copied before the code? |
| Kubernetes basics | `k8s/base/services.yml` | What is the difference between readiness and liveness? |
| Overlays | `k8s/overlays` | What differs between a laptop and AWS? |
| Network policies | `k8s/cluster/policy.yml` | Why is 169.254.0.0/16 blocked? |
| Autoscaling | `k8s/base/autoscaling.yml` | What happens when CPU stays above 70%? |
| CI | `.github/workflows/ci.yml` | Which check would catch a broken API? |
| Metrics | `shared/src/metrics.js` | Why record the route pattern and not the full address? |

## Security

| Topic | Open | Can you explain |
| --- | --- | --- |
| Path traversal and symlinks | `Sandbox/agent/src/workspace.js`, `resolve` | Why is checking for `..` not enough? |
| SSRF | `shared/src/sandbox-token.js` | What could an id like `evil.com/#` have done? |
| Running hostile code | `Sandbox/host/src/manager.js` | Why does each sandbox have its own Linux user? |

## Colour and accessibility

`frontend/src/lib/design.js` mixes colours in OKLab, which follows human sight, and keeps text at a contrast of at least 4.5 to 1. Why does halfway between blue and yellow look wrong in RGB?

## What was broken at the start

1. The MongoDB and Redis servers no longer existed, so two services stopped as soon as they started.
2. Kubernetes was off, and the ingress controller was missing and since retired.
3. The terminal and file API had no protection. Anyone with a sandbox's address could run commands in it.
4. The AI's final answer was never sent to the browser.
5. The code panel could only show files, not edit them.
