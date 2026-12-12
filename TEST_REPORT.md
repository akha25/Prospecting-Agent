# Test report

## Environment

Windows x64, eight logical processors, Python 3.14.2, Node.js 24.19.0, npm 11.17.0 and Chrome 158. Initial dependencies were resolved from the local package caches. API tests use temporary SQLite databases and the browser check used its own smoke-test database.

| Check | Result |
| --- | --- |
| Python API suite | Ten passed. Covers setup, sign-in, session persistence, origin checks, concurrent owner setup, CSV preview and duplicate imports, rollback on malformed CSV, extension pairing scopes and idempotent replay, and analysis recovery with persisted analytics, Excel validation and deduplication, live backup, and restore into a separate workspace. |
| Extension worker test | One passed with simulated Chrome storage, alarms and backend failure. A failed delivery stays queued and retries with the same ID. |
| JavaScript syntax | Popup and service worker parsed successfully. |
| Dashboard production build | TypeScript and Vite build passed. |
| Browser smoke | The local dashboard displayed first-use setup. Created a disposable workspace and saved a company through the UI. The company persisted after restarting the local service. Its queued analysis completed and appeared in analytics. A separate workbook test previewed two rows, imported one company, and skipped one duplicate. |
| Static Vercel build | The output contains the original installer, original extension files, and the privacy notice. |
| ZIP inspection | The Manifest V3 package contains the manifest at the archive root and its referenced scripts, styles and icons. |

Starlette TestClient emitted a deprecation warning for an AnyIO alias. Local Chrome extension installation, actual offline Chrome sync, an internet-disconnected machine, full large-dataset profiling and physical reboot acceptance remain pending.
