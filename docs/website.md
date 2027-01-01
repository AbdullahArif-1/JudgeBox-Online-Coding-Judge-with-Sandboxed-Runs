# Run the JudgeBox website

Use Node.js 22.12 or newer and npm from the repository root.

```sh
cd frontend
npm ci
npm run dev -- --mode prototype --port 5173 --strictPort
```

Open http://127.0.0.1:5173 and select a problem from the catalogue. The Monaco workspace saves drafts in this browser. Run and Submit use the sample input, selected simulated verdict and stored example output. CPU time, memory, worker PIDs and rankings on the website are demonstration data. The Linux terminal client exercises the real compiler and daemon.

To reproduce the browser checks with Playwright's Chromium channel on Linux, run the following from `frontend/`.

```sh
npm run lint
npm run build
npx playwright install --with-deps chromium
JUDGEBOX_BROWSER=chromium npm test
```

With Google Chrome already installed, `npm test` uses Chrome by default. The suite starts its own local Vite server. Screenshot tests cover eleven routes at three viewport sizes in both themes. The accessibility test runs axe on each route in each theme.
