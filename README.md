# PROSPECTX AI

Local-first B2B prospecting for Windows. The dashboard stores records, research evidence, draft text and analysis jobs in SQLite on your computer. Core features use local code and have no AI model, API key, or subscription dependency.

## Run on Windows

Install Python 3.14 and Node.js 24. From the repository root, build the dashboard and prepare the Python environment.

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend run build
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\start.ps1
```

Open [the local dashboard](http://127.0.0.1:8765) if it does not open automatically. Enter the first-use setup code printed in the launcher console and choose a password of at least 12 characters. The database defaults to `data/prospectx.sqlite3`. Set `PROSPECTX_DATA_DIR` before launching to choose a different directory. For frontend development, run `npm.cmd --prefix frontend run dev` alongside the local service and open [the Vite server](http://127.0.0.1:5173).

## Use the workspace

- Add a company or preview a UTF-8 CSV or an Excel .xlsx workbook. Imports accept up to 16 MB and require `name` and `website` columns. Optional columns are `industry`, `location`, and `description`. Excel reads the first visible worksheet and accepts up to 50,000 data rows and 100 columns. Use plain values in prospect columns. The import keeps the existing company when a domain already exists.
- Open a company to analyze saved evidence, set its stage, or edit an introduction draft. Analysis accepts comma-separated ICP keywords and optional target industry and decision-maker role. Missing scoring inputs receive zero points.
- Save a decision-maker from the company profile with a role and source URL. Email syntax checks are local. The profile distinguishes a publicly listed or guessed address from verified delivery.
- Queue an analysis from a company profile and monitor it under Analysis jobs. Jobs and their results are stored on the same device.
- Open Analytics for the current prospect count, pipeline stages, average score and saved drafts.

## SchoolProspect Engine

Open **Schools** in the local workspace to preview and save contact observations from public school pages. The workflow supports pasted HTML and opt-in single-page fetching, source-linked records, and CSV and Excel export. See [SchoolProspect setup, API, and roadmap](docs/SCHOOLPROSPECT.md).

## Back up and restore a local workspace

A backup uses SQLite's online backup API, so the local service can remain running. The command reads from the default workspace or the directory in the current shell's `PROSPECTX_DATA_DIR`.

```powershell
.\.venv\Scripts\python.exe -m backend.app.backup backup .\backups\workspace-2026-12-13.sqlite3
.\.venv\Scripts\python.exe -m backend.app.backup restore .\backups\workspace-2026-12-13.sqlite3 .\data\restored
```

Keep backup files private. They contain workspace data and credential hashes. Restore writes to a separate SQLite file and refuses an existing database or SQLite sidecar. Use PowerShell's `$env:PROSPECTX_DATA_DIR` to point the launcher at the restored directory when ready. Sign in and pair the extension again when using the restored copy.

## Pair the Chrome companion

Package the extension using the Windows script or load the `chrome-extension` directory as an unpacked extension in a Chrome test profile. In the extension popup, copy the extension ID. Generate a code under **Chrome extension** in the local dashboard and enter it in the popup. Pairing codes last five minutes and access tokens last one hour.

```powershell
powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\scripts\package-extension.ps1
```

On an authorized public company website, open the popup, select **Capture current page**, review the details, and select **Save prospect**. When the service is unreachable the capture waits in this Chrome profile until you reconnect and pair if needed. The original browser-only extension is still available in `extension/` and through the [developer preview](https://prospecting-agent-plum.vercel.app).

## Hosted dashboard demo

The Vercel site serves a read-only dashboard at /demo/. It uses fictional sample data inside the browser. The working workspace uses the on-device FastAPI service and SQLite database.

## Test

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q
node --test scripts/test-extension-queue.mjs
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend run build:demo
node scripts/build-site.mjs
```

The Vercel configuration builds the public installer, dashboard demo, and privacy notice. The Windows application and its SQLite data run on the local machine.

See [development status](DEVELOPMENT_STATUS.md), [architecture](ARCHITECTURE.md), [test report](TEST_REPORT.md), and [Chrome Web Store package notes](docs/CHROME_WEB_STORE.md).
