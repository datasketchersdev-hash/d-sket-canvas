# Self-host D-SKET Canvas

Use Docker with Compose v2. Choose a fresh project directory and PostgreSQL volume for a first installation.

## Configure Canvas

Copy .env.example to .env. Set separate random values for DATABASE_PASSWORD, JWT_SECRET, JWT_REFRESH_SECRET, STORAGE_SECRET and AI_ENCRYPTION_KEY. Use at least 32 random characters for the signing secrets. A command such as openssl rand -hex 32 prints one suitable value. Repeat it for each secret. AI_ENCRYPTION_KEY must be 64 hex characters.

The default HTTP address is http://localhost:3000. The application port listens on the loopback interface. For an HTTPS deployment, set FRONTEND_URL to your public origin and place a reverse proxy in front of the app. Change CANVAS_HTTP_PORT if you want a different loopback port. Set FRONTEND_URL to the address users actually open when changing the default origin. The build uses FRONTEND_URL for the canonical URL and sharing metadata.

Run these commands from the repository root.

~~~sh
docker compose --env-file .env -p canvas-self-host -f docker/docker-compose.yml -f docker/docker-compose.app.yml build app
docker compose --env-file .env -p canvas-self-host -f docker/docker-compose.yml -f docker/docker-compose.app.yml up -d --wait postgres redis
docker compose --env-file .env -p canvas-self-host -f docker/docker-compose.yml -f docker/docker-compose.app.yml run --rm --no-deps app node node_modules/typeorm/cli.js migration:run -d dist/common/config/data-source.js --transaction each
docker compose --env-file .env -p canvas-self-host -f docker/docker-compose.yml -f docker/docker-compose.app.yml up -d --wait app
~~~

The migration command is for the first installation on the fresh database you just started. For upgrades of an existing database, back up the database and review the pending migrations before applying them.

Open http://localhost:3000. Use the signup form to create a local account. The readiness endpoint is available at /api/v1/health/ready on the app origin.

## Optional integrations

- **Admin** can be granted to existing accounts by setting ADMIN_USER_IDS to the selected account IDs and restarting the backend. The default leaves this setting empty.
- **Meeting audio** can use the included faster-whisper service. Set STT_BACKEND_PROVIDER=faster-whisper and WHISPER_API_URL=http://whisper:9100 in .env. Start the whisper service with --profile local-whisper in the same Compose project, then restart the app. The model is downloaded on first startup. Operators can instead configure their own provider endpoint.
- **AI diagram generation** requires an AI provider. Use your own credentials via the settings screen or configure the OpenAI-compatible settings in .env for the server. For meeting structuring use the MEETING_STRUCTURING_OPENAI settings.
- **Google login** requires your own Google OAuth client and callback URL at /api/v1/auth/google/callback on the public HTTPS origin. Configure the client ID, client secret and callback in .env, set VITE_CANVAS_GOOGLE_OAUTH_ENABLED=true and rebuild the app. Keep email login available unless you have confirmed that Google login is working for your deployment.
- **Object storage** uses a persistent app_storage volume by default. Set STORAGE_PROVIDER=s3 and supply your own S3-compatible endpoint, bucket and credentials for an external object store.
- **Policy pages** can point to your deployment's documents via VITE_CANVAS_TERMS_URL and VITE_CANVAS_PRIVACY_URL. Rebuild after changing these values.

## Development

Use Node.js 24 and pnpm 10.33.0. With the same environment setup and a fresh developer database, apply the migrations before starting the development servers.

~~~sh
pnpm install --frozen-lockfile
./dev.sh local up -d postgres redis
./dev.sh local raw run --rm --no-deps backend-dev corepack pnpm --filter @d-sket/canvas-backend exec typeorm-ts-node-commonjs migration:run -d src/common/config/data-source.ts --transaction each
./dev.sh local up
~~~

The development browser entry point is http://localhost:1080. The wrapper supports a custom COMPOSE_PROJECT_NAME for concurrent installations.
