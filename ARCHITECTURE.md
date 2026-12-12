# PROSPECTX AI architecture

The existing static installer stays at the repository root. The new Windows application lives in `frontend/` and `backend/`. The separate Manifest V3 companion pairs to the loopback service. The original extension retains its on-device capture and export path.

| Component | Implementation |
| --- | --- |
| Dashboard | React 19.2.4, TypeScript 5.9.3, Vite 7.3.1 |
| Local HTTP service | Python 3.14, FastAPI 0.135.3, Uvicorn 0.44.0, Pydantic 2.12.5 |
| Storage | SQLite via SQLAlchemy 2.0.48, foreign keys, WAL |
| Development | Vite on 127.0.0.1:5173 proxies API requests to 127.0.0.1:8765 |
| Installed operation | FastAPI serves the built dashboard and same-origin API on 127.0.0.1:8765 |
| Hosted production | Existing Vercel project serves the static installer from GitHub main |

The launcher emits a first-use setup code to its local console. The dashboard exchanges that code for the initial account. Passwords use scrypt with per-account salts. The API stores hashes of random session tokens and exposes the token only as an HttpOnly SameSite=Strict cookie. Browser API writes check their Origin. Public health reports SQLite reachability only.

The local service owns the database and workflow state. A single SQLite write transaction saves deterministic analysis and completes its job together. If the process exits during a job, SQLite rolls back both changes and the job remains queued.

The extension uses an origin-bound, single-use pairing code and a separate expiring bearer token. It captures only when the user clicks the capture control. Retries use stable IDs so a reconnect or lost response cannot add the same capture twice. Vercel hosts public installation assets and the privacy notice.
