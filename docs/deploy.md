# Hush deployment

Hush runs as a React/Vite client, a NestJS API, and PostgreSQL. It does not require Redis. The client and API can run together with Docker Compose, or deploy separately to Vercel and Render.

## Environment and secrets

Copy `.env.example` to `.env` for local work. Do not commit `.env`. Keep database credentials, Google client secret, and JWT secrets on the API host only.

| Variable | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | API | PostgreSQL connection string |
| `DB_MIGRATIONS_RUN` | API | Apply TypeORM migrations before startup when `true`; use one API instance while they run |
| `PORT` | API | Port supplied by the container platform; defaults to `5500` locally |
| `BACKEND_URL` | API and client build | Public API origin, without `/api`; used by keep-alive and client URL construction |
| `CLIENT_ORIGIN` | API | Exact browser origin allowed by CORS, for example `https://hush.example.com` |
| `VITE_API_URL` | Client build | API origin embedded into the static client; do not append `/api` |
| `VITE_GOOGLE_CALLBACK_URL` | Client build | Full Hush API endpoint that receives the popup authorization code; defaults to the API URL plus `/api/auth/google` |
| `GOOGLE_CLIENT_ID` | API and client build | Google OAuth web client ID |
| `GOOGLE_CLIENT_SECRET` | API | Google OAuth client secret |
| `GOOGLE_REDIRECT_URI` | API | Browser origin sent to Google's token endpoint; must match the requesting client origin |
| `SUPERADMIN_EMAIL` | API | Verified Google account promoted to superadmin |
| `JWT_ACCESS_SECRET` | API | Long random secret for access tokens |
| `JWT_REFRESH_SECRET` | API | Separate long random secret for refresh-token hashing |
| `KEEP_ALIVE_ENABLED` | API | Initial scheduled-ping setting; a saved superadmin setting takes precedence after startup |
| `GROQ_API_KEYS` | API | Optional comma-separated Groq API keys for conversational bot replies; keys rotate when a request fails |
| `GROQ_API_KEY` | API | Optional single-key fallback when `GROQ_API_KEYS` is not set |
| `GROQ_MODELS` | API | Optional comma-separated Groq models to try; defaults to `llama-3.3-70b-versatile` |
| `VAPID_SUBJECT` | API | Contact URI for Web Push, such as `mailto:you@example.com` |
| `VAPID_PUBLIC_KEY` | API and client profile endpoint | Public Web Push key; used by the client to subscribe devices |
| `VAPID_PRIVATE_KEY` | API only | Private Web Push key; never expose it in client variables |

## Install Hush and play offline

The client is an installable PWA. Serve it from HTTPS in production; the service worker caches the app shell and static game files. On iOS, open Hush in Safari and choose **Share → Add to Home Screen**. On Android or desktop, use the browser's **Install app** or **Add to Home screen** option, or use the install button in Hush.

After the app has loaded once while online, **Share one phone** can run without internet. Its players, roles, votes, messages, and scores are stored on that device. When Groq is unreachable, the local bot uses built-in replies and a chat-and-suspicion based vote. **Local Wi-Fi** play does not need internet either when the host device and the API are reachable on the same network; a hosted API still needs an internet connection.

Push notifications need a supported browser, HTTPS, and a VAPID key pair. Generate a pair once with `npx web-push generate-vapid-keys`, then set `VAPID_SUBJECT`, `VAPID_PUBLIC_KEY`, and `VAPID_PRIVATE_KEY` on the API service. Keep the same pair across deploys and do not commit the private key. After deployment, players can enable notifications from their Hush profile. The app sends generic room alerts for round start, voting, results, and tags; notification text does not include the secret word or chat contents.

Bots can use Groq to choose a vote from the public room chat and public suspicion marks. Each bot receives only its own assigned role and, when it is a regular player, its own secret word. It is never given the hidden spy roster. If Groq is unavailable, bots fall back to the public marks and chat clues.

For Google sign-in, configure `CLIENT_ORIGIN` and `GOOGLE_REDIRECT_URI` to the deployed browser origin. Add that origin as an Authorized JavaScript origin and `GOOGLE_REDIRECT_URI` as an Authorized redirect URI in Google Cloud. Set `VITE_GOOGLE_CALLBACK_URL` to the full API URL ending in `/api/auth/google`. The client ID must match in `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`.

## Run the full stack with Docker Compose

Install Docker Desktop, create `.env`, and set `VITE_GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CALLBACK_URL`, `GOOGLE_REDIRECT_URI`, and the API's Google and JWT values. For local use, the example file contains localhost URLs. Then run:

```sh
docker compose up --build -d
```

The default local URLs are:

| Service | URL |
| --- | --- |
| Client | `http://localhost:5000` |
| API home | `http://localhost:5500/` |
| API reference | `http://localhost:5500/api` |
| Health dashboard | `http://localhost:5500/health` |
| Liveness JSON | `http://localhost:5500/health/live.json` |
| Readiness JSON | `http://localhost:5500/health/ready.json` |
| PostgreSQL | `localhost:5050` |

Compose waits for PostgreSQL, starts the API, applies pending migrations, and then starts the client after the API readiness check passes. PostgreSQL data lives in the `hush_postgres_data` volume. The database port is bound to localhost. The client and API ports can be changed with `CLIENT_HOST_PORT` and `SERVER_HOST_PORT`.

The Vite API origin, Google callback endpoint, and Google client ID are baked into the client image at build time. Set `VITE_API_URL`, the full `VITE_GOOGLE_CALLBACK_URL` ending in `/api/auth/google`, and `VITE_GOOGLE_CLIENT_ID` before `docker compose up --build`. Rebuild the client after changing any of them. Set `GOOGLE_REDIRECT_URI` to the browser origin used by the client.

To enable AI-generated Hush Bot replies, add one or more Groq keys to the API's `.env` as `GROQ_API_KEYS=key-one,key-two`. The server rotates across configured keys when requests fail. `GROQ_API_KEY` remains available for a single key, and `GROQ_MODELS` can list fallback models. Without a Groq key, tagged bots still reply with a short built-in fallback. Keep Groq keys on the API service; never add them to client `VITE_` variables.

Useful operations:

```sh
docker compose ps
docker compose logs -f server
docker compose logs -f client
docker compose down
```

`docker compose down` keeps the PostgreSQL volume. To remove application containers and retain database contents, do not pass `-v`.

For a public Docker deployment, put the client and API behind an HTTPS reverse proxy, set `BACKEND_URL`, `VITE_API_URL`, and `CLIENT_ORIGIN` to their public origins, and keep PostgreSQL on a private network. WebSocket upgrades must be forwarded to the API for Socket.IO live updates.

## Deploy the client to Vercel

Create a Vercel project connected to this repository and use these settings:

| Vercel setting | Value |
| --- | --- |
| Root Directory | `apps/client` |
| Include files outside the Root Directory in the Build Step | Enabled |
| Framework Preset | Vite |
| Node.js Version | `22.x` |
| Install Command | Leave blank |
| Build Command | `cd ../.. && npm ci && npm run build:client` |
| Output Directory | `dist` |

`apps/client/vercel.json` rewrites client routes to `index.html`. Set `VITE_API_URL` to the public Render API origin, without a trailing `/api`, `VITE_GOOGLE_CALLBACK_URL` to its full auth endpoint (for example, `https://hush-api.onrender.com/api/auth/google`), and `VITE_GOOGLE_CLIENT_ID` to the Google web client ID. Vite embeds these variables during the build, so redeploy after changing them. Do not add server secrets to Vercel.

## Deploy the API to Render

Create a Render Web Service connected to this repository. Choose the Docker runtime, set the Dockerfile path to `ops/server/Dockerfile`, and use the repository root as the Docker build context. Set the health check path to `/health/ready.json`.

Use Render PostgreSQL or another reachable PostgreSQL provider. Add these environment variables to the API service:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | The hosted PostgreSQL connection string |
| `DB_MIGRATIONS_RUN` | `true` for a single API instance during deployment |
| `BACKEND_URL` | The public API origin, such as `https://hush-api.onrender.com` |
| `CLIENT_ORIGIN` | The exact Vercel or custom-domain client origin |
| `GOOGLE_REDIRECT_URI` | The same browser origin as `CLIENT_ORIGIN` |
| `GOOGLE_CLIENT_ID` | Google OAuth web client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `SUPERADMIN_EMAIL` | Email of the superadmin Google account |
| `JWT_ACCESS_SECRET` | Strong random secret |
| `JWT_REFRESH_SECRET` | Different strong random secret |
| `KEEP_ALIVE_ENABLED` | `true` to start scheduled pings enabled |
| `GROQ_API_KEYS` | Optional comma-separated Groq API keys for AI bot replies |
| `GROQ_MODELS` | Optional comma-separated models; defaults to `llama-3.3-70b-versatile` |
| `VAPID_SUBJECT` | Optional Web Push contact URI, such as `mailto:you@example.com` |
| `VAPID_PUBLIC_KEY` | Optional public Web Push key |
| `VAPID_PRIVATE_KEY` | Optional private Web Push key; API only |

Render supplies `PORT`; the API listens on that value. Keep one API instance while migrations run. For multi-instance deployments, run migrations once as a deployment step and set `DB_MIGRATIONS_RUN=false` on the API instances. Do not expose PostgreSQL publicly unless the provider requires it.

The keep-alive setting is stored in PostgreSQL. `KEEP_ALIVE_ENABLED` provides the initial setting; changes made by a superadmin are saved and take precedence on later restarts. The API pings `/health/live.json` every 10 minutes while enabled. Set `BACKEND_URL` to the public API origin so the scheduled request reaches the deployed service.

On Render, the API also reads Render's `RENDER_EXTERNAL_URL`. If `BACKEND_URL` is unset or still points to localhost, startup links and keep-alive use the service's public `onrender.com` URL automatically. Set `BACKEND_URL` to a custom domain when you want that domain shown and pinged instead.

The API's CORS policy allows the exact `CLIENT_ORIGIN`. Add custom frontend origins explicitly rather than relying on a wildcard. Use HTTPS for public client and API origins so the production refresh cookie can be set securely.

## Migrations and health checks

Schema synchronization is disabled. Run `npm run db:migrate` against the intended `DATABASE_URL` before deploying when migrations are managed manually. The `.env.example` defaults `DB_MIGRATIONS_RUN=true`; the Docker server image and Compose service also apply pending migrations before the API starts. The migrations create both `health_settings` and the push-subscription table used for Web Push.

- `/health/live.json` checks that the API process responds.
- `/health/ready.json` checks PostgreSQL and returns HTTP 503 when it is unavailable.
- `/health/data.json` returns runtime and dependency status for the health page.
- `/health` is the human-readable service health dashboard.
- `/` and `/api` provide the API home and route reference.

For local development, `npm run dev` continues to start only PostgreSQL in Docker, runs migrations, and starts the API and Vite client as local processes.

Platform references: [Vercel build configuration](https://vercel.com/docs/builds/configure-a-build), [Render Docker services](https://render.com/docs/docker), [Render environment variables](https://render.com/docs/environment-variables), and [Render health checks](https://render.com/docs/health-checks).
