# Development status

This milestone implements an initial end-to-end local workflow. The original browser-only extension and public download paths remain available. Production readiness depends on completing and verifying the remaining requirements.

| Phase | Implemented and tested | Remaining |
| --- | --- | --- |
| 1. Foundation | Local service, owner setup, persistent sessions, health, React shell, Windows launcher | Multi-user roles, complete migration history |
| 2. Core prospecting | Manual intake, CSV and Excel preview and import, domain deduplication, search and CSV export | Live discovery, saved lists, bulk edits, contact data cleaning, richer ICP and quality reports |
| 3. Intelligence | Captured website metadata as evidence, heuristic industry and unverified signals, sourced contact records and role-based scoring | Live website and directory research, automated decision-maker discovery, evidence verification, configurable weights and size inputs |
| 4. Independent AI | Deterministic analysis and introduction draft without model dependencies | Optional provider adapters, provider health, circuit breaker, local ML benchmarks |
| 5. CRM and outreach | Stage tracking, introduction generation and editing, local prospect notes | Activity timeline, contact management, campaigns, outreach approval and suppression |
| 6. Chrome extension | MV3 companion, paired transport, offline storage workflow test, popup and side panel source, ZIP | Real Chrome installation and capture/sync acceptance, reviewer screenshots, store review |
| 7. Orchestration | Persistent local analysis queue and recovery, pause/resume/cancel for queued jobs, retry and status | Agent-specific jobs, full workflow sequencing and scheduling |
| 8. Analytics | Saved record totals, average score, draft count, pipeline stages | Time-series charts, geographic views, date filters and additional exports |
| 9. Production readiness | Windows launcher, static output, automated tests, package, privacy notice, SQLite snapshot and restore | Migration system, Chrome acceptance, desktop restart and full test matrix |

The preliminary score currently uses matched keywords, desired industry and record completeness. Decision-maker relevance uses saved, source-linked contacts when a target role is supplied. Company size and buying-signal points stay at zero pending eligible inputs. A captured mention does not verify a business event.

See [test report](TEST_REPORT.md) for executed checks. The next prospecting scope is live research and verified data inputs, full provider fallbacks, and richer CRM.


## Expanded sales workspace acceptance

| Workstream | Current implementation | Next acceptance checks |
| --- | --- | --- |
| Prospecting | Manual intake, CSV and Excel, captured evidence, contact provenance and deterministic scoring | Configured permitted discovery, automated decision-maker discovery, saved ICPs and signal review |
| Independent intelligence | Local rules and templates, persistent analysis jobs | Provider isolation, circuit breaking, failure and offline tests across configured integrations |
| Outbound and inbound | Editable manual outreach drafts | Campaign approvals and suppression, provider adapters, local inbound capture and reply classification |
| CRM and meetings | Prospect stages and notes | Deals, activity audit, availability and conflict prevention, meeting briefs and follow-up drafts |
| Voice, social and MCP | Initial product design | Permissioned adapters, local call processing, authorized social drafts and least-privilege MCP tools |
| Recovery and release | Local SQLite snapshot and restore, production installer, automatic Vercel deployments | Workspace isolation, migrations, installed Chrome capture-to-sync and full acceptance tests |