# Deploying to Render

Render hosts everything, including the frontend. Two free services are created:

- **capstone-app**: the website, API and AI
- **capstone-workspace**: runs users' code, and holds no database or AI keys

## 1. Create a database

The old MongoDB cluster no longer exists, so a new one is needed.

1. Sign in at https://cloud.mongodb.com and create a free **M0** cluster.
2. Under **Database Access**, add a user with a generated password.
3. Under **Network Access**, allow `0.0.0.0/0`. Free Render services have no fixed address, so the password is what protects the database.
4. Copy the connection string and add a database name before the `?`, for example `...mongodb.net/capstone?retryWrites=true`.

## 2. Create the services

1. Push this repository to GitHub.
2. In Render choose **New > Blueprint** and select the repository. It reads `render.yaml`.
3. Fill in the values it asks for:

| Name | Value |
| --- | --- |
| `MONGO_URI` | The connection string from step 1 |
| `GROQ_API_KEY` | From https://console.groq.com/keys |
| `WORKSPACE_HOST_URL` | `https://capstone-workspace.onrender.com` for now |
| `API_URL` | `https://capstone-app.onrender.com` for now |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Leave empty to start with guest sign-in only |

4. After the first deploy, look at the real address of each service. If Render added letters to a name, correct `WORKSPACE_HOST_URL` and `API_URL` under **Environment**.

`JWT_SECRET` and `WORKSPACE_HOST_KEY` are generated for you.

## 3. Check it

```bash
npm run smoke -- https://capstone-app.onrender.com
```

## 4. Google sign-in (optional)

At https://console.cloud.google.com/apis/credentials create an OAuth client of type **Web application** with this redirect address, then add the id and secret in Render:

```
https://capstone-app.onrender.com/api/auth/google/callback
```

## 5. Admin page (optional)

In capstone-app, add `ADMIN_EMAILS` with the Gmail address you sign in with. After you sign in with Google, an **Admin** link appears on your projects page. It lists every project and can delete them together with their versions, chats and published sites. Nobody else can open it.

## Good to know

- Free services sleep after 15 minutes without visitors. The next visit takes about a minute.
- Work is not lost when a service sleeps. Versions are in MongoDB, and the project is restored when it is opened again.
- The free plan has 512 MB of memory, so `MAX_SANDBOXES` is 1: one person at a time, and opening another project takes only seconds. On a larger plan, raise it by one for each extra 200 MB.
- Sandboxes on Render are separated by Linux users, not by containers. That suits a demo. For strangers in large numbers, use Kubernetes.

## Frontend on Vercel (optional)

Render already serves the frontend, so this only makes sense if you want Vercel's network.

1. In `frontend/vercel.json` replace `REPLACE-WITH-YOUR-APP` with your Render address.
2. Import the repository in Vercel and set the root directory to `frontend`.
3. In Render, set `PUBLIC_URL` on capstone-app to the Vercel address, and use that address in the Google redirect as well.
