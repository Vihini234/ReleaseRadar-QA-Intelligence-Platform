# API examples

Create a project:

```http
POST /api/projects
Content-Type: application/json

{
  "name": "CareerConnect",
  "description": "Sample application used to demonstrate imported QA evidence."
}
```

Ingest test results:

```http
POST /api/test-runs/ingest
Content-Type: application/json

{
  "project_id": 1,
  "name": "Regression run 001",
  "source": "playwright",
  "environment": "staging",
  "results": [
    {"test_name": "Login works", "status": "passed", "duration_ms": 600},
    {"test_name": "Search works", "status": "failed", "duration_ms": 5000, "error_message": "Timeout exceeded"}
  ]
}
```

Evaluate release readiness:

```http
POST /api/releases/evaluate
Content-Type: application/json

{
  "project_id": 1,
  "release_name": "1.0.0",
  "test_run_id": 1,
  "coverage_percent": 85,
  "unresolved_critical_defects": 0,
  "mandatory_regression_complete": true
}
```
