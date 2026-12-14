# ProspectX Verify

A standalone school lookup website. It is separate from the ProspectX Chrome extension and does not need it. No AI model, paid API or database is required to run a lookup.

## Run locally

With Node.js 22 or newer:

```sh
npm ci
npm test
npm start
```

Open http://127.0.0.1:4174. Start with **DAV Public School Delhi**, then choose the exact campus. You can also paste a public HTTPS school website. The standalone installer is not needed.

## Evidence and coverage

- A short source-backed DAV directory covers three example Delhi campuses. Other name lookups use Wikidata website suggestions and always require confirmation. That directory is incomplete: use the official URL if the school is absent.
- The scanner reads up to eight HTML pages on the same site, including one level of additional leadership links. It honors robots rules, never signs in or works around a block, and skips PDFs and JavaScript-only content. It does not crawl the entire internet or maintain an exhaustive school directory.
- Names require an explicit nearby role, a structured staff card or table row, or a direct statement on the current leadership page. An ambiguous pupil title such as “Head of School” is not treated as a staff role. Public professional contacts only; personal webmail addresses are suppressed. A user-provided or Wikidata-suggested domain is not an independent accreditation check.
- The checked time means the page was read, not that a person still holds the job today or that an email accepts mail. Conflicting identities are shown rather than resolved by guessing. English role labels are supported in this release.
- CSV includes the source, evidence excerpt, timestamp, and blank rows for missing roles. Do not use published contacts as consent for bulk outreach.

## Bulk lookup across countries

The included International Sample CSV has six official school websites across six countries. It contains no contact records: the engine has to read the original site to find any.

Import a UTF-8 CSV with `school_name,website,country` into the **Bulk** panel. Up to 300 distinct URLs per import and 20 schools per batch; pause and export anytime. Country labels are from your list, not inferred. The app skips rows without usable HTTPS websites and flags exact URLs shared by different schools. Data and progress stay in this browser. Bulk exports retain up to five source observations per role per school; open an individual lookup to see the complete evidence set.

The interface links to official starting points for India, England, the United States, New Zealand and Australia. CSVs can include other countries too. This version does not ingest every government registry automatically and does not indiscriminately crawl schools.

## Principal watchlist

Without setup, the watchlist stays in this browser. Rechecks occur on opening the site and in a visible tab when due, and you can also recheck manually. A missing or conflicting name does not replace the baseline. A different name must still be present on another successful check at least 12 hours later. Browser alerts require opt-in and the site open.

Optional server-side watching requires a host and Supabase project. Apply `supabase.sql`, then add server environment variables `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VERIFIER_ACCESS_KEY` and `CRON_SECRET`. Keep all keys out of public code. The Supabase table is not exposed to ordinary website visitors. This is a single-workspace prototype, not multi-tenant: give the access key only to authorized people. Cloud changes appear on the watchlist; this version does not send alerts to email or a phone while the browser is closed.

Schedule an authenticated GET of `/api/cron` using `Authorization: Bearer <CRON_SECRET>`. Each run checks up to four due schools, prioritizing the oldest; a full 20-school queue consequently needs more than one run. The database is not contacted by default. Do not enable a paid plan or exceed quotas without the owner deciding to do so.

## Separate Vercel project

Import the repository as a **new Vercel project**, set its root to `school-verifier` when using the monorepo (or repository root for this downloaded package), and leave the extension deployment alone. Set `VERIFIER_ACCESS_KEY` to a strong unshared key before allowing hosted lookups. To enable daily optional Vercel Cron, add `"crons":[{"path":"/api/cron","schedule":"0 7 * * *"}]` to the separate project’s `vercel.json` and set the cloud-watch variables first. Check your plan's cron and function quotas. [Vercel Hobby is restricted to personal, non-commercial use](https://vercel.com/docs/plans/hobby); do not use it for a business prospecting operation. Use an eligible workspace or run locally instead.

Normal scans use public DNS and direct HTTPS. For managed test networks that lack DNS egress, `VERIFIER_KNOWN_SITES_FETCH=1` enables a fixed allowlisted demo transport only; it is not needed in a normal deployment.

## What was tested

Run `npm test` for deterministic tests of campus matching, published evidence, false person rejection, role conflicts, missing values, source scope, and principal change rules. The prototype does not claim that every school or language is supported.
