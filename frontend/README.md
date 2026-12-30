# BriefReady frontend

React and Vite use the existing Express API through the unmodified copy of `backend/client.js`. Run both terminals from the repository root. Use synthetic messages in local mode.

## Windows PowerShell

Use Node 24.x and npm. Check `node -v` and `npm.cmd -v`. If Node 22 is first on PATH but Node 24 is also installed, run this in **each** terminal. It affects only that session and runs npm with Node 24 even when npm.cmd is next to Node 22.

```powershell
$node24 = Get-Command node.exe -All | Where-Object Version -Like '24.*' | Select-Object -First 1
if (!$node24) { throw 'Install Node 24.x and open a new terminal.' }
$npmCli = Join-Path (Split-Path (Get-Command npm.cmd).Source) 'node_modules/npm/bin/npm-cli.js'
$env:Path = (Split-Path $node24.Source) + ';' + $env:Path
function Invoke-ProjectNpm { node $npmCli @args }
node -v
```

Use `Invoke-ProjectNpm` in place of `npm.cmd` below if using that workaround.

### Terminal 1 · API

```powershell
Set-Location backend
npm.cmd ci
npm.cmd test
$env:AI_PROVIDER = 'local'
$env:DB_PATH = ':memory:'
$env:PORT = '4000'
$env:HOST = '127.0.0.1'
npm.cmd start
```

### Terminal 2 · UI

```powershell
Invoke-RestMethod http://127.0.0.1:4000/health  # expect ok and local
Set-Location frontend
npm.cmd ci
npm.cmd run dev
```

Open [BriefReady](http://127.0.0.1:5173). Use Ctrl+C to stop each server. Install once per checkout or when lockfiles change. Vite requires port 5173. Development defaults to the origin in `.env.example`. To change the API, set `VITE_API_URL` before starting Vite.

### Checks

With both servers running on their default ports, run these from `frontend` in a third Node 24 terminal.

```powershell
npm.cmd test
npm.cmd run lint
npm.cmd run test:e2e
$env:VITE_API_URL = 'http://127.0.0.1:4000'
npm.cmd run build
```

Playwright uses installed Chrome (or set `BROWSER_CHANNEL=msedge` for Edge). Run against the isolated local server only. The tests exercise the clipboard, download a synthetic file and deliberately inject some failed requests. The API limits analyses to 20/minute per IP. Leave a minute between full browser runs. Restarting the in-memory API clears all test data.

For a second isolated demo, set backend `PORT` to `4001` and `FRONTEND_ORIGINS` to `http://127.0.0.1:5174`. Set frontend `VITE_API_URL` to `http://127.0.0.1:4001` and run `npm.cmd run dev -- --port 5174`. Set `BRIEFREADY_TEST_UI_PORT=5174` and `BRIEFREADY_TEST_API_PORT=4001` in the browser test terminal to target that pair.

### Review and storage

The tab saves only a private session reference scoped to the API origin. Refresh restores saved work while that record exists. Closing the tab or starting over can lose access. New project leaves the backend record intact. Unsaved edits are held in memory. The API stores facts and tasks separately. Exact, unique task matches are linked automatically. Verify any other links again after a refresh. The local analyser flags the Round 1 change from “Practice trades only.” to “Allow real orders too.” Other contradictions can be missed. Check the saved and proposed briefs before accepting or resolving.

### Production configuration

Set `VITE_API_URL` to the public HTTPS API origin **before building** (no path or credentials). Serve `dist/` as static files. A missing production origin blocks submissions. Set backend `FRONTEND_ORIGINS` to the exact public frontend origin without a trailing slash, configure persistent database storage, restart the API and verify its `/health` provider. Keep any AI credentials solely on the server.
