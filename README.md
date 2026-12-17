# Hush

Hush is a social deduction game. Players share a secret word, except for the spy, and try to identify the spy through questions and voting.

## Workspace

- `apps/client`: React, React Router, Vite, Tailwind CSS, and DaisyUI.
- `apps/server`: NestJS modules and TypeORM backed by PostgreSQL.
- `docker-compose.yml`: PostgreSQL, API, and client containers.
- `ops`: Docker images and Nginx configuration for deployment.
- `docs/deploy.md`: Docker Compose, Vercel, and Render deployment guide.

## Local setup

1. Copy the root `.env.example` to the root `.env`. Set the same Google OAuth web client ID in `GOOGLE_CLIENT_ID` and `VITE_GOOGLE_CLIENT_ID`, set its client secret in the backend-only `GOOGLE_CLIENT_SECRET`, and add `http://localhost:5000` as an authorized JavaScript origin in Google Cloud. Set `SUPERADMIN_EMAIL` to the account to promote, then replace both JWT secret values with long random secrets.
2. Run `npm install`.
3. Run `npm run dev` to start PostgreSQL on port `5050`, the API on port `5500`, and the client on port `5000`.

The one device flow uses separate routes for setup, role reveal, discussion, voting, and results. Online rooms, rounds, chat, public suspect marks, votes, and host elections are handled by separate NestJS modules and stored in PostgreSQL. Socket.IO pushes room changes to connected players, with a periodic refresh as a fallback. The backend seeds the configured `SUPERADMIN_EMAIL` at startup; the first verified Google sign-in with that email links the account and receives the superadmin role.

The client can be installed as a PWA. After the app shell has loaded once, same-device local games work offline; the local bots switch to built-in replies when Groq cannot be reached. Online rooms still need the API. Room bots vote from public chat and suspicion marks when Groq is configured; Groq receives each bot's own role and word, but no other player's hidden role. Push notifications are optional and require HTTPS plus backend VAPID keys.

Google sign-in exchanges an authorization code on the server. Access JWTs expire after 15 minutes by default; the browser refreshes them before expiry using a rotating, HTTP-only refresh cookie backed by hashed PostgreSQL tokens. Only the access JWT is kept in the browser session.

The superadmin health dashboard reports API and PostgreSQL status and can send a manual health ping. Server keep-alive pings `/health/live.json` every 10 minutes while enabled; its setting is persisted in PostgreSQL. Set `BACKEND_URL` to the API's reachable base URL in deployed environments. `KEEP_ALIVE_ENABLED` sets the initial state; after the first start, the saved superadmin setting takes precedence. Health status is available at `/health/data.json`, readiness at `/health/ready.json`, and liveness at `/health/live.json`.

Run the complete stack with Docker using `docker compose up --build -d`. For deployment instructions, see [docs/deploy.md](docs/deploy.md).
