# ReleaseRadar Test Plan

## Scope
Verify the MVP's project management, test evidence ingestion, failure classification, defect lifecycle, requirements/test case registry, release evaluation, analytics and CSV export.

Testing uses two approaches:
- **Automated** — a Playwright suite (`automation/playwright/tests`) with API and UI tests, run locally and in GitHub Actions on every push and pull request to `main`.
- **Manual** — the cases below that are not yet automated (ingestion, failure analysis, analytics, reports and some release scenarios).

## Test strategy
- **API layer** (Playwright `request` fixture): business rules, validation, status codes, error bodies and persistence for projects, requirements and test cases.
- **UI layer** (Playwright browser tests): user workflows for the dashboard, projects navigation, defects and releases, including browser form validation.
- **Test data**: every test creates uniquely named records (timestamp + random suffix) and deletes only what it created. Specs that need several related records create one temporary project in `beforeAll` and delete it in `afterAll`; the database cascade removes everything created inside it. Seeded demo data is never modified, and no automated test depends on seed data.
- **Known defects**: a test that exposes a real defect asserts the correct behaviour and is marked with `test.fail()`, so the suite stays green while the defect is documented. When the defect is fixed, Playwright reports "unexpectedly passed" and the marker is removed.

## Preconditions
- MySQL database `releaseradar` exists and the schema is applied (`npx prisma db push` in `backend`).
- Backend and frontend are running using the root README setup (the Playwright config also starts them if they are not running).
- For manual testing only: demo project exists (run `npm run db:seed` in backend). The automated suite does not need seed data.

## Test cases

| ID | Area | Scenario | Expected result | Automated by |
|---|---|---|---|---|
| RR-PROJ-001 | Projects | Create a project with valid name | Project is saved and appears in the list | `projects-api.spec.ts` |
| RR-PROJ-002 | Projects | Create with a one-character name | API rejects invalid input | `projects-api.spec.ts` |
| RR-PROJ-003 | Projects | Edit a project | Updated details persist after refresh | `projects-api.spec.ts` (API) |
| RR-PROJ-004 | Projects | Delete a project | Confirmation appears; project and dependent records are cascade-deleted | Partly: API delete in `projects-api.spec.ts`; the UI confirmation is manual |
| RR-ING-001 | Ingestion | Import valid normalized Playwright JSON | Test run and all results are stored | Manual |
| RR-ING-002 | Ingestion | Import with an unknown project ID | API returns 404 and stores no run | Manual |
| RR-ING-003 | Ingestion | Import an empty results array | API rejects the payload | Manual |
| RR-AI-001 | Analysis | Failure contains timeout wording | Categorized as synchronization-or-timeout | Manual |
| RR-AI-002 | Analysis | Failure contains locator wording | Categorized as locator-or-ui-change | Manual |
| RR-DEF-001 | Defects | Create critical defect | Defect is listed with critical severity | Partly: `defects-releases-ui.spec.ts` creates a defect through the form (high severity) and checks the list |
| RR-DEF-002 | Defects | Change status to resolved | Updated status persists | `defects-releases-ui.spec.ts` (checked after page reload) |
| RR-REQ-001 | Traceability | Create requirement | Requirement is stored and listed | `requirements-testcases-api.spec.ts` |
| RR-TC-001 | Test design | Create test case | Test case is stored and listed | `requirements-testcases-api.spec.ts` |
| RR-REL-001 | Release | Evaluate release with no test run | Decision is BLOCKED with missing-evidence blocker | `defects-releases-ui.spec.ts` |
| RR-REL-002 | Release | Evaluate with critical defect | Critical defect is reported as a blocker | Manual |
| RR-ANA-001 | Analytics | View overview after importing a run | Daily trend and failure category counts are returned | Manual |
| RR-REP-001 | Reports | Download summary CSV | CSV includes project, run and defect records | Manual |

## Automated suite
Counts are from `npx playwright test --list` (Chromium).

| Spec file | Layer | What it covers | Tests |
|---|---|---|---|
| `api-health.spec.ts` | API | `/api/health` responds with status `ok` | 1 |
| `dashboard.spec.ts` | UI | Dashboard headings render; Projects navigation button is present | 2 |
| `final-workflows.spec.ts` | UI + API | Dashboard loads, Projects page opens, health and dashboard summary endpoints respond | 3 |
| `projects-api.spec.ts` | API | Project CRUD with persistence checks, default and trimmed fields, 7 invalid payloads (400), 2/120 character boundaries, 404 for a missing project, 3 known defects | 21 |
| `requirements-testcases-api.spec.ts` | API | Requirement and test-case CRUD with persistence checks, validation (400), missing project/requirement (404), cross-project and non-existent requirement links (400), `onDelete: SetNull`, duplicate key rejection, 1 known defect | 26 |
| `defects-releases-ui.spec.ts` | UI | Create a defect and change its status (checked after reload); create and evaluate a release; empty title and coverage above 100% are blocked | 5 |
| **Total** | | | **58** |

Latest full run (2026-12-03, local, Chromium): **58 passed** (54 passed normally, 4 expected failures for known defects), 0 failed, 0 flaky, 0 skipped.

Run it with `cd automation/playwright`, `npm install`, `npx playwright install chromium`, then `npm test`.

## Known defects
Found while writing the API tests; each is tracked by a `test.fail()` test.

| ID | Endpoint | Expected | Actual | Root cause |
|---|---|---|---|---|
| KD-01 | `GET /api/projects/abc` (non-numeric id) | 400 | 500 | `idSchema.parse()` throws a `ZodError` that the generic error handler returns as 500. Other `/:id` routes use the same pattern but are not covered by a test. |
| KD-02 | `PUT /api/projects/999999999` (missing project) | 404 `Project not found` | 500 | `prisma.project.update()` throws `P2025`, which is not mapped to 404. |
| KD-03 | `DELETE /api/projects/999999999` (missing project) | 404 `Project not found` | 500 | `prisma.project.delete()` throws `P2025`, which is not mapped to 404. |
| KD-04 | `POST /api/requirements` with a duplicate key in the same project | 409 | 500 | The unique constraint blocks the duplicate (no second row), but Prisma's `P2002` error is not mapped to 409. |

## Not yet covered by automation
Ingestion, failure classification, release evaluation with critical defects, analytics, CSV reports, the project delete confirmation in the UI, and API error messages shown in the UI. These remain manual test cases above.
