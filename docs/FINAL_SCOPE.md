# Final MVP scope and known limitations

Implemented in this package: dashboard KPIs, project CRUD, normalized JSON test-run ingestion, test-result persistence, rule-based failure categories and guidance, defect CRUD/status, requirement and test-case creation/listing, release creation/evaluation with persisted score/blockers, execution trend/failure category analytics, CSV report export, and Playwright smoke tests.

Not implemented / future hardening: user authentication and RBAC, true multi-tenancy, attachment/object storage, full Allure/JUnit XML parsing, LLM-powered analysis, configurable quality-gate administration UI, advanced flaky-test detection, PDF exports, audit log UI, deployment and secrets management.

The release score weights are an initial example and should be reviewed with a QA/release owner. A release recommendation is decision support, not approval.
