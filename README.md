# TTEC_Acme_Project
Amazon Connect contact center for Acme Financial Services that verifies account numbers, fetches customer name and balance via API, generates top vanity phone options, stores results in DynamoDB, and deploys end-to-end infrastructure, Lambda integrations, and contact flow using CDK/Terraform.

## Deployment Quick Link
For exact bootstrap, synth, deploy, and troubleshooting commands, see [.docs/deployment-runbook.md](.docs/deployment-runbook.md).

## Call Center Number
The Acme call center phone number created for this project is:

- +1 (866) 899-5712

Use this number for end-to-end test calls through the deployed Amazon Connect flow.

## MCP (Reviewer Access)
This project includes a read-only DynamoDB MCP server to help reviewers inspect vanity results safely without direct write access.

- Location: `tools/dynamodb-readonly-mcp`
- Purpose: expose read-only table tools for reviewer verification workflows.

Included MCP tools:
- `list_tables`
- `describe_table`
- `get_item`
- `query_items`

Quick start:
1. `cd tools/dynamodb-readonly-mcp`
2. `npm install`
3. Copy `.env.example` to `.env` and set the table allowlist.
4. `npm run dev` (or `npm run build && npm start`)

The MCP server auto-loads `.env` via dotenv.

AWS account and region behavior:
- The MCP connects to the AWS account associated with the credentials/profile used to run the process.
- It does not hardcode a specific AWS account ID.
- Region is controlled by `AWS_REGION` in `.env`.
- Table access is restricted by `DDB_TABLE_ALLOWLIST` and IAM permissions.
- Optional `DDB_REGION_ALLOWLIST` can further restrict allowed regions.

## Writing and Documentation

### Architecture Diagram
The architecture diagram for this project is available in two formats:

- Editable Mermaid source (`.mmd`): [.docs/architecture-diagram.mmd](.docs/architecture-diagram.mmd)
- Rendered image (`.png`): [.docs/architecture_diagram.png](.docs/architecture_diagram.png)

### Connect Screenshots
The following screenshots show the configured Amazon Connect flow in the console:

- [contact-flows/acme_customer_flow_screenshot_1.png](contact-flows/acme_customer_flow_screenshot_1.png)
- [contact-flows/acme_customer_flow_screenshot_2.png](contact-flows/acme_customer_flow_screenshot_2.png)

### AI Development Strategy and Reviewer Trace
An AI-assisted implementation workflow was used to accelerate delivery while preserving verification at each step.

- Copilot usage approach:
	- GitHub Copilot was used as a coding partner for implementation, refactoring, and documentation drafting.
	- The implementation was iterated in small steps: propose change, run tests or smoke checks, inspect outputs, and then commit the next improvement.
	- AI output was treated as a draft, then validated through CDK synth/deploy checks, Lambda tests, and deployed batch validation.
- Models used:
	- Primary Copilot model: GPT-5.3-Codex.
	- The model was used for code generation, debugging support, architecture articulation, and reviewer documentation refinement.
- Reviewer documentation trail in `.docs`:
	- Planning and sequencing: [.docs/plan.md](.docs/plan.md)
	- Amazon Connect setup/process notes: [.docs/connectSetUp.md](.docs/connectSetUp.md)
	- Deployment commands and recovery guidance: [.docs/deployment-runbook.md](.docs/deployment-runbook.md)

### Temporary Scripts and Exported Results
This repository includes two working folders to support local validation and reviewer traceability:

- `.tmp`:
	- Contains temporary scripts and outputs used during development, smoke testing, and batch verification.
	- Examples include batch runners and MCP smoke-test scripts, plus transient command output captures.
	- These files are operational helpers and are not part of deployed runtime infrastructure.
- `.exports`:
	- Contains exported result snapshots from test runs (for example, vanity summary outputs for 10-account and 100-account batches).
	- Use these artifacts to review algorithm quality trends and compare before/after tuning outcomes.
	- These files are evidence artifacts for analysis and review, not deployment inputs.

### Testing Strategy (Unit + End-to-End)
Testing for this project is layered across unit tests, local batch validation, and deployed AWS verification.

- Unit testing (Vitest):
	- Lambda A tests: `cd stacks/lambda-A && npm test`
	- Lambda B tests: `cd stacks/lambda-B && npm test`
	- These tests validate handler contracts, success/error shaping, and core ranking behavior.
- Type/build validation:
	- Root compile: `npm.cmd run build`
	- Per-lambda lint/type-check: `npm run lint` in each lambda folder.
- Local algorithm validation:
	- Use `.tmp/batch-vanity-check.ts` to run 10-account quality checks against the current scoring code.
	- Review generated summaries in `.tmp` and exported comparison artifacts in `.exports`.
- Deployed verification:
	- After deployment, run batch/deployed checks and confirm CloudFormation status is `UPDATE_COMPLETE` or `CREATE_COMPLETE`.
	- Use exported summary files (for example 10-account and 100-account outputs) to compare quality, fallback rates, and top-result composition over time.

### a) Why this implementation, struggles faced, and problems overcome
- Vanity quality strategy: implementation evolved from simple single-word matching to a mixed strategy (single words, phrase composition, placement-aware scoring, controlled fallback) to increase hit coverage while preserving readability.
- Dictionary packaging in CDK bundling: moved word lists into repo-managed files and copied them into Lambda B bundles at deploy time so runtime behavior is deterministic and reviewer-visible.
- Connect-compatible response design: Lambda outputs were flattened to simple string fields because Connect flow branching and attribute usage are more reliable with flat key-value payloads.
- Main struggles and fixes:
	- Connect routing to error branch even when Lambda invoked successfully: addressed by tightening response shape and status fields.
	- Cross-platform bundling commands (`cp` vs Windows shell behavior): fixed by using Windows-compatible copy commands in the bundling hook.
	- Test brittleness as ranking logic changed: shifted tests toward behavior assertions (success/error contract and fallback handling) instead of hardcoded top-word assumptions.

### b) Shortcuts taken that would be bad practice in production
- Some infrastructure settings are optimized for assignment speed, not durability:
	- DynamoDB and log groups use destructive removal policies in this environment.
- Contact flow references include environment-specific values and rely on tightly scoped assumptions (single reviewer/dev account pattern).
- The Connect instance ARN and instance ID are hardcoded for assignment speed; in production/enterprise environments, these values should be sourced from managed configuration such as Azure DevOps Library variable groups or AWS Systems Manager Parameter Store.
- Error handling and observability are good for debugging, but not yet full enterprise standards (for example, no centralized tracing backend beyond CloudWatch).
- Security posture is assignment-level:
	- The upstream API was integrated to satisfy the project requirements, but this integration was not fully productionized.
	- Reviewer workflows prioritize speed over hardened identity boundaries.
- Performance tuning is intentionally lightweight (simple limits and heuristics over full-scale optimization studies).

### c) What could be done with more time
- Harden the contact flow lifecycle:
	- Formal export/import versioning, drift detection, and stricter reviewer deployment isolation.
- Improve vanity algorithm quality metrics:
	- Build an offline evaluation dataset with labeled outcomes (good vanity, acceptable fallback, poor vanity) across diverse phone-number patterns and business contexts.
	- Calibrate scoring weights and thresholds against that dataset, including placement bonuses, short-word penalties, fallback caps, and top-3 composition rules, so tuning is driven by repeatable evidence instead of ad-hoc adjustments.
	- Define objective quality metrics (for example: top-1 acceptability rate, top-3 coverage, fallback usage rate, and readability score distribution) and track them over larger batch sizes.
	- Publish a quality/fallback dashboard per algorithm version to compare before/after performance, highlight regressions quickly, and support release decisions.
- Expand automated testing:
	- More integration tests against ephemeral AWS resources and richer failure injection (timeouts, throttling, partial outages).
- Add CI/CD pipelines for infrastructure and flows:
	- Implement a multi-stage pipeline (lint/test/synth/deploy) to promote CDK-managed AWS resources across dev, test, and production with approval gates.
	- Treat Amazon Connect flow JSON as versioned artifacts in the same pipeline, with validation checks, drift detection, and controlled rollout/rollback between environments.
- Strengthen deployments:
	- Parameterized stack/function naming for concurrent reviewer deployments in shared accounts.
- Improve MCP hosting and reviewer access model:
	- Host the MCP service on Amazon ECS Fargate for managed scaling, easier reviewer access, and centralized operations.

### d) Production-readiness considerations for scale, security, and abuse resistance
- Security and abuse prevention:
	- Strict least-privilege IAM for Connect, Lambda, DynamoDB, and deployment roles.
	- Secrets management and rotation for all sensitive integration data.
	- WAF/rate-limiting patterns where applicable, plus anomaly alerting for abuse traffic.
	- Input validation and output encoding at every external boundary.
- Reliability at high traffic:
	- Capacity planning and load testing for Lambda concurrency and DynamoDB access patterns.
	- Backoff/retry policies with idempotency guarantees for persistence paths.
	- Circuit-breaker behavior for upstream dependency degradation.
- Operational maturity:
	- End-to-end distributed tracing and correlation IDs across Connect -> Lambda A -> Lambda B.
	- SLOs, alert thresholds, runbooks, and on-call escalation paths.
	- Canary and rollback strategies for flow and Lambda deployments.
- Multi-region resilience and continuity:
	- Deploy duplicate stacks in at least two regions with region-specific configuration and independent failure domains.
	- Replicate or rehydrate required datasets and configuration (for example, DynamoDB recovery strategy, flow artifacts, and environment variables) so failover can be executed quickly.
	- Define explicit failover/failback runbooks, RTO/RPO targets, and game-day drills to validate operational readiness.
	- Use health checks and traffic-routing controls to shift callers to a healthy region during regional degradation.
- Data governance and compliance:
	- PII minimization, masking/redaction, retention controls, and auditable access.
	- Environment segregation (dev/test/prod) with promotion gates and policy checks.
