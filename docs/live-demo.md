# Live demo verification

Follow the [current startup and login instructions](../README.md). The historical Sprint 2 archive assembly has been retired.

For an isolated Linux rehearsal with Node 24 and Chromium, use a fresh Compose project and unused port. The browser script restarts this database and stops this judge briefly.

```sh
export COMPOSE_PROJECT_NAME=jbcheck$$ DEMO_PORT=3190 JUDGEBOX_BROWSER=chromium
docker compose up -d --build --wait
docker compose build verify
docker compose run --rm verify
(cd frontend && npm ci && npx playwright install chromium)
bash demo/e2e.sh
docker compose down
```

The browser uses real HTTP and checks publication, role denial, approved execution, scores, private records, restart and outage. The separate frontend npm test suite uses prototype data and intercepted responses. Never target a shared stack.
