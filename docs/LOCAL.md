# Running Capstone on your computer

## Once, to set up

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and [Node.js](https://nodejs.org) 22 or newer.
2. Download the project:

```bash
git clone https://github.com/Satwaj/Capstone.git
cd Capstone
```

3. For the AI, get a free key at https://console.groq.com/keys. Copy `.env.example` to a new file called `.env`, and put the key after `GROQ_API_KEY=`. Without a key everything else still works.

## Every day

1. Open **Docker Desktop** and wait until it is running.
2. In the project folder, run:

```bash
npm run dev
```

3. Open **http://localhost:5173** and choose **Try it as a guest**.

The first start takes a few minutes, because Docker downloads and builds everything. Later starts are much quicker.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts everything |
| `Ctrl+C` | Stops the website |
| `npm run stop` | Stops the database, API and sandboxes. Your projects are kept |
| `npm run logs` | Shows what the services are doing |
| `npm test` | Runs the backend unit tests |
| `npm run smoke` | Checks every API, while the project is running |

## When you change code

| You change | What happens |
| --- | --- |
| `frontend` | The page updates as soon as you save |
| Any backend folder | That service is rebuilt and restarted, which takes a little while. Then reload the page |
| `.env` | Press `Ctrl+C` and run `npm run dev` again |

## What is running

| Address | What |
| --- | --- |
| http://localhost:5173 | The website, for development |
| http://localhost:8080 | The API, and the website as it is on Render |
| http://localhost:8090 | Sandboxes, previews and published sites |

Local projects are stored in a database on your computer, not on the live site.

## If something goes wrong

| Problem | Do this |
| --- | --- |
| "Docker is not running" | Open Docker Desktop, wait a minute, and try again |
| "Port 5173 is already in use" | It is probably still running in another terminal. Press `Ctrl+C` there |
| The AI says its key was rejected | Create a new Groq key, put it in `.env`, and run `npm run dev` again |
| "Someone else is using Capstone" | A project is open in another browser. Close it, or wait about three minutes |
| Something else | Run `npm run logs` and read the last lines |

Google sign-in also needs `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`, and this redirect address in Google Cloud: `http://localhost:8080/api/auth/google/callback`. Then sign in at http://localhost:8080. Guest mode needs none of this.
