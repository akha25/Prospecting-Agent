# SchoolProspect Engine

## Project audit

The current PROSPECTX application already provides a loopback FastAPI service, password-backed sessions, SQLite with foreign keys, backup and restore, deterministic scoring, CSV and Excel utilities, and a React workspace. The existing Chrome companion uses an origin-bound pairing code, a durable local queue, and minimum Chrome permissions for user-initiated company captures. The Vercel dashboard is a read-only demo.

The general prospect scoring worker processes saved records. The Chrome companion captures one page when instructed. A school source catalog, crawler scheduler, global discovery connectors, and outreach adapters need school-specific behavior.

## Phase 1

SchoolProspect is a separate workspace page within the local application. It uses its own school, source, and contact tables in the existing SQLite database. It adds no model, provider key, or browser automation dependency.

- Enter a school, its country and website, and the URL and category of one public page about that school.
- Paste the page HTML or choose **Fetch public page** if the source permits automated access. Fetch checks robots.txt, accesses one page, and returns the HTML for review. Use the final public URL.
- Choose **Preview contacts** to review supported role mailboxes, phone candidates and explicitly labeled professional roles. The parser looks at mailto and tel links, page text, and school JSON-LD. It skips personal-name email formats and does not generate addresses.
- Save the source. Each observation can be traced to the supplied URL, source category, extraction time, and extraction method. Saving the same school and source replaces the observations for that source. Observations from different sources stay distinct so their provenance is retained.
- Find saved records by country, school name, city, curriculum or category. Export CSV or Excel from the school workspace. Both exports include source and verification status.

The school website and source category are supplied by the operator. Extracted contacts remain unverified. Phone candidate values are kept as published. This phase does not establish an email mailbox's deliverability or verify a person's identity.

## Public fetch controls

The fetcher accepts public HTTP and HTTPS on standard ports, uses the resolved public IP that it validated, and preserves hostname-based HTTPS certificate validation. It rejects local and private address resolution, does not follow redirects, and stops when robots.txt disallows access or its status is inconclusive. Each response is capped at 512 KiB. Fetches are serialized with a cooldown. The operator is responsible for confirming source terms and restrictions before fetching or importing.

## Local API

All endpoints require the existing local workspace session. Preview import is the default.

| Endpoint | Purpose |
| --- | --- |
| POST /api/schools/fetch | Fetch a public school page by source_url with permitted set to true |
| POST /api/schools/import | Preview contact extraction from supplied HTML |
| POST /api/schools/import?preview=false | Save school, current source snapshot and contact observations |
| GET /api/schools | Browse or search saved schools. Optional q, country and offset |
| GET /api/schools/{id} | Show saved school and source evidence |
| GET /api/schools/export.csv | Export school and contact evidence as CSV |
| GET /api/schools/export.xlsx | Export school and contact evidence as Excel |

## Following phases

1. Add country-specific permitted discovery connectors and a source quality and limits catalog.
2. Add persistent crawl jobs, site navigation, retries, crawl budgets, incremental results, and restart recovery.
3. Add country-aware phone normalization, DNS checks, verification states, suppression, retention controls, and audit trails.
4. Add dedicated Chrome school extraction, the global explorer and crawler dashboard.
5. Add separate approval-driven outreach after the relevant sending and compliance requirements are established.

The hosted Vercel demo remains distinct from the local authenticated workspace.

## Phase 1 verification

The Python suite passed 18 tests. School-specific tests cover conservative extraction, authenticated preview and import, duplicate-source handling, persistence after restart, CSV and Excel exports, robots.txt checks, and rejection of local addresses. The Vite dashboard build passed. The Chrome smoke test previewed, saved, and reopened three observations from a synthetic school page with their source evidence. Network behavior was tested with controlled transports. Live school website coverage has yet to be measured.