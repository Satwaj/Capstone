# Capstone

Describe an app, watch an AI build it, edit the code yourself, restyle it, and publish it. All in the browser.

📖 **[Read the case study](https://satwaj.vercel.app/work/ai-cloud-sandbox-ide)** · 🌐 **[My portfolio](https://satwaj.vercel.app)**

## What it does

- **AI chat** that writes and edits the project's files, checks that the app compiles, and repairs its own mistakes. Every AI change can be undone.
- **Prompt generator** that turns a rough idea, in any language, into a detailed brief.
- **Design Studio** for colours, fonts and motion, with instant preview and no AI cost. Mix palettes, make one from a single colour, import Google Fonts or upload a font file.
- **Ready-made animations** built on GSAP: smooth scroll, marquee, reveals, counters, tilt, parallax.
- **Code editor**, file search, and a real terminal next to a live preview.
- **Version history** with comparison and restore.
- **One-click publishing** to a public link, and download as a zip.

## Run it

You need Docker, and a free [Groq key](https://console.groq.com/keys) for the AI.

```bash
npm run dev
```

Open http://localhost:5173 and choose **Try it as a guest**. The first start creates `.env`, where the Groq key goes. All steps: [docs/LOCAL.md](docs/LOCAL.md)

Dashboards: `docker compose --profile monitoring up -d`, then http://localhost:3001.

## Test it

```bash
npm install && npm test                       # backend unit tests
npm test --prefix frontend                    # interface logic
npm test --prefix Sandbox/agent               # file handling
npm install --prefix frontend && npm run smoke   # every API, against the running app
npm run smoke -- --ai                         # the same, plus one real AI request
```

For Postman, import [docs/Capstone.postman_collection.json](docs/Capstone.postman_collection.json) and run the requests from top to bottom.

## Documentation

| Read this | For |
| --- | --- |
| [docs/LOCAL.md](docs/LOCAL.md) | Running it on your computer, step by step |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Putting it online with Render, and optionally Vercel |
| [docs/AWS.md](docs/AWS.md) | Running it on Kubernetes, locally or on AWS |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How it works and why it was built this way |
| [docs/LEARNING.md](docs/LEARNING.md) | What this project teaches, with interview questions |

## Folders

| Folder | Contains |
| --- | --- |
| `frontend` | React interface |
| `gateway` | Runs all backend services in one process, for Render |
| `shared` | Sign-in checks, rate limits, metrics, logging |
| `Auth`, `Ai-orchestration`, `notification` | Backend services |
| `Sandbox/server` | Projects, versions, publishing, starting and stopping sandboxes |
| `Sandbox/agent` | Runs inside each sandbox: files, terminal, builds |
| `Sandbox/host` | Runs sandboxes without Kubernetes |
| `Sandbox/router` | Sends sandbox subdomains to the right pod on Kubernetes |
| `Sandbox/template` | The React project every sandbox starts from |
| `k8s`, `monitoring`, `.github` | Kubernetes, dashboards and CI |
