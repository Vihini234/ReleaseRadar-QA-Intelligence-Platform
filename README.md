# ReleaseRadar — Final MVP 1.0

[![ReleaseRadar CI](https://github.com/Vihini234/ReleaseRadar-QA-Intelligence-Platform/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Vihini234/ReleaseRadar-QA-Intelligence-Platform/actions/workflows/ci.yml?query=branch%3Amain)

**From test execution to intelligent release decisions.**

ReleaseRadar is a QA portfolio project: a QA intelligence and release-risk management MVP with a Playwright test suite that exercises it at the API and UI layers. The application provides a React/TypeScript dashboard, Node/Express API, MySQL persistence via Prisma, Playwright evidence ingestion, transparent rule-based failure classification, requirements and test-case records, defect tracking, release evaluation, analytics and CSV reporting.

> Scope note: This is a complete MVP implementation, not a production-certified enterprise service. Authentication/RBAC, secure multi-tenant isolation, object storage for screenshots/traces, a hosted LLM integration, full Allure/JUnit XML parsers, and production deployment hardening are future extensions. Rule-based failure explanations are hints, not confirmed root causes. Release decisions always require human approval.

## What this project demonstrates
- **API testing** — CRUD, persistence checks (created, updated and deleted records are read back), status codes and error bodies for `/api/projects`, `/api/requirements` and `/api/test-cases`.
- **UI automation** — Playwright tests that drive the real React forms and tables for defects and releases, using role- and label-based locators.
- **Negative and boundary testing** — invalid, missing and wrong-type fields, length limits (e.g. 2 and 120 character names accepted, 1 and 121 rejected), non-existent IDs, cross-project links, and browser form validation.
- **Data-safe test design** — each test creates its own uniquely named records and deletes only what it created; seeded demo data is never touched.
- **Defect discovery** — writing the tests found 4 API defects, which are documented below and tracked in the suite with `test.fail()`.
- **CI on every push** — GitHub Actions builds the backend and frontend and runs the full Playwright suite against a fresh MySQL service on every push and pull request to `main`.

## Test strategy
- **Two layers.** API tests (Playwright `request` fixture) cover business rules, validation and error handling quickly and precisely. UI tests cover what a user does end to end: open a page, fill a form, see the result, reload and confirm it was saved. Rules that only the API enforces are tested at the API layer; the UI tests focus on user workflows and form validation.
- **Unique test data.** Names and keys include a timestamp and a random number (e.g. `PW-API create <timestamp>-<random>`, `REQ-PW-<timestamp>-<random>`, `PW-UI defect <timestamp>-<random>`), so tests never collide with each other or with existing data.
- **Clean up only what was created.** `projects-api.spec.ts` records every project ID it creates and deletes those in `afterAll`. The other API and UI specs create one temporary project in `beforeAll` and delete it in `afterAll`; the database cascade removes the requirements, test cases, defects, releases and evaluations created inside it. Those files run in a single worker so `beforeAll` creates exactly one project.
- **Seeded demo data is never modified.** Tests never update or delete records they did not create. Cross-project checks use a second temporary project instead of seeded records. No test depends on seed data, so the suite also passes on CI's empty database.
- **Known defects are documented, not hidden.** A test that exposes a real defect asserts the *correct* behaviour and is marked with `test.fail()`. It is reported as passed while the defect exists; once the defect is fixed, Playwright reports it as "unexpectedly passed" so the marker can be removed.

## Test suite
Spec files are in `automation/playwright/tests`. Counts are from `npx playwright test --list` (Chromium).

| Spec file | Layer | What it covers | Tests |
|---|---|---|---|
| `api-health.spec.ts` | API | `/api/health` responds with status `ok` | 1 |
| `dashboard.spec.ts` | UI | Dashboard headings render; Projects navigation button is present | 2 |
| `final-workflows.spec.ts` | UI + API | Dashboard loads, Projects page opens, health and dashboard summary endpoints respond | 3 |
| `projects-api.spec.ts` | API | Project CRUD with persistence checks, default and trimmed fields, 7 invalid payloads (400), 2/120 character boundaries, 404 for a missing project, 3 known defects | 21 |
| `requirements-testcases-api.spec.ts` | API | Requirement and test-case CRUD with persistence checks, validation (400), missing project/requirement (404), cross-project and non-existent requirement links (400), `onDelete: SetNull` when a linked requirement is deleted, duplicate key rejection, 1 known defect | 26 |
| `defects-releases-ui.spec.ts` | UI | Create a defect via the form, change its status and confirm it after reload; create a release, evaluate it and check the decision, score and blockers; empty title and coverage above 100% are blocked | 5 |
| **Total** | | | **58** |

## Latest results
Full suite run locally on **2026-12-03** (Windows 11, Node.js 22.16, Chromium, XAMPP MySQL):

| Result | Count |
|---|---|
| Passed | 58 |
| — of which passed normally | 54 |
| — of which expected failures (`test.fail()`, known defects) | 4 |
| Failed | 0 |
| Flaky | 0 |
| Skipped | 0 |

Duration: about 15 seconds. The same suite also passes in GitHub Actions on an empty MySQL database (see the CI badge above for the current status).

## Defects found during testing
These were found while writing the API tests. Each is tracked by a `test.fail()` test that asserts the expected behaviour.

| # | Endpoint | Expected | Actual | Root cause |
|---|---|---|---|---|
| 1 | `GET /api/projects/abc` (non-numeric id) | 400 Bad Request | 500 Internal Server Error | `idSchema.parse()` throws a `ZodError`, which is not caught in the route, so the generic error handler returns 500. The same `idSchema.parse()` pattern is used by the other `/:id` routes; only `GET /api/projects/:id` is covered by a test. |
| 2 | `PUT /api/projects/999999999` (missing project) | 404 `Project not found` | 500 Internal Server Error | `prisma.project.update()` is called without first checking that the project exists; Prisma throws `P2025` (record not found), which is not mapped to 404. |
| 3 | `DELETE /api/projects/999999999` (missing project) | 404 `Project not found` | 500 Internal Server Error | Same as #2: `prisma.project.delete()` throws `P2025`, which is not mapped to 404. |
| 4 | `POST /api/requirements` with a key that already exists in the same project | 409 Conflict | 500 Internal Server Error | The `@@unique([projectId, key])` constraint correctly blocks the duplicate (no second row is created), but Prisma's `P2002` unique-constraint error is not mapped to 409. |

None of these defects corrupt data; they return the wrong status code and an internal error message instead of a clear client error.

## Possible next steps
- **Fix the 4 defects**: validate route IDs with `safeParse` (or map `ZodError` to 400), and map Prisma `P2025` to 404 and `P2002` to 409 in the error handler. Then remove the matching `test.fail()` markers.
- **Add more negative UI tests**, e.g. API errors shown to the user, duplicate requirement keys entered through the form, and delete confirmations.
- **Add test reporting artifacts in CI**: upload the Playwright HTML report (and traces for failures) with `actions/upload-artifact`, so every CI run has reviewable evidence.

## Stack
- Frontend: React 18, TypeScript, Vite, Recharts, Lucide
- Backend: Node.js 20+, Express, TypeScript, Zod
- Database: MySQL 8+ (XAMPP MySQL supported)
- ORM: Prisma 6
- Automation: Playwright + TypeScript
- CI: GitHub Actions

## Prerequisites
Install Node.js 20 LTS or newer, XAMPP (Apache + MySQL) or another MySQL 8 server, and Git. Python is not used.

## 1. Database setup with phpMyAdmin
1. Start MySQL in XAMPP (Apache is only needed to open phpMyAdmin).
2. Open http://localhost/phpmyadmin.
3. Create a database named `releaseradar` using `utf8mb4_unicode_ci`.

## 2. Backend setup
Open a terminal in `backend`:
```powershell
npm install
Copy-Item .env.example .env
```
Edit `backend/.env`. Default XAMPP root with no password:
```env
DATABASE_URL="mysql://root@127.0.0.1:3306/releaseradar"
PORT=8000
FRONTEND_ORIGIN="http://localhost:5173"
```
If MySQL root has a password, encode special URL characters (for example `@` as `%40`) in the connection string.
Then run:
```powershell
npx prisma generate
npx prisma db push
npm run db:seed
npm run dev
```
API health: http://127.0.0.1:8000/api/health

## 3. Frontend setup
In a second terminal, from `frontend`:
```powershell
npm install
npm run dev
```
Open http://localhost:5173.

## 4. Import sample Playwright results
The seed creates a demo project with ID 1 on a fresh database. From the project root, use a PowerShell terminal:
```powershell
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/test-runs/ingest -ContentType 'application/json' -InFile './sample-data/test-run.json'
```
If your project ID differs, edit `project_id` in the JSON first. You can also use the Test executions page's Import JSON control.

## 5. Run Playwright automation
In a third terminal:
```powershell
cd automation/playwright
npm install
npx playwright install chromium
npm test
```
The tests expect the frontend and backend to be running and the database to be configured. Tests can also be run with the Playwright UI using `npm run test:ui`.

## Functional modules
1. Command Centre dashboard with live project, run, pass-rate and defect metrics.
2. Project management: create, list, edit and delete projects.
3. Test execution ingestion: import normalized Playwright JSON and inspect run details via API.
4. Failure analysis: rule-based categorization (timeout, locator, environment/network, auth, assertion, test data) with investigation guidance.
5. Defect management: create, prioritize, update lifecycle status and delete defects.
6. Requirements and test-case registry: create and list requirements/test cases with optional requirement association.
7. Release readiness: create releases and evaluate latest run, coverage, regression completion and critical defects; score and blockers are persisted.
8. Quality analytics: daily execution trends and failure-category counts.
9. Reports: CSV export for projects, test runs and defects.

## API reference
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Health check |
| GET/POST | `/api/projects` | List/create projects |
| GET/PUT/DELETE | `/api/projects/:id` | Project detail/update/delete |
| GET | `/api/dashboard/summary` | Dashboard KPIs |
| GET/POST | `/api/test-runs`, `/api/test-runs/ingest` | List/import runs |
| GET | `/api/test-runs/:id` | Run results + analysis |
| GET/POST | `/api/defects` | List/create defects |
| PATCH/DELETE | `/api/defects/:id/status`, `/api/defects/:id` | Update/delete defect |
| GET/POST | `/api/requirements` | List/create requirements |
| PUT/DELETE | `/api/requirements/:id` | Update/delete requirement |
| GET/POST | `/api/test-cases` | List/create test cases |
| PUT/DELETE | `/api/test-cases/:id` | Update/delete test case |
| GET/POST | `/api/releases` | List/create releases |
| POST | `/api/releases/:id/evaluate` | Evaluate release readiness |
| GET | `/api/analytics/overview` | Quality trends and failure categories |
| GET | `/api/reports/summary.csv` | CSV report download |

## CI and verification
GitHub Actions (`.github/workflows/ci.yml`) runs on every push and pull request to `main`. It starts a MySQL 8 service with an empty `releaseradar` database, installs the backend, generates Prisma Client, creates the tables with `prisma db push`, builds the backend and frontend (including a strict TypeScript check), installs Playwright Chromium and runs the full Playwright suite. The suite does not need seed data, so it runs on the empty CI database. For local verification, follow the setup above and run the Playwright suite.

## Security and operational notes
- `.env` is ignored by Git. Never commit database passwords or API keys.
- Do not expose the development API publicly without authentication, authorization, rate limiting, input/output review and HTTPS.
- Project deletion cascades to its requirements, cases, defects, releases, test runs and results.
- The release score is an illustrative configurable model, not an industry standard.
