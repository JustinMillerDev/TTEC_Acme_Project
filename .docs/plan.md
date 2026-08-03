# Amazon Connect Contact Center Architecture Plan

## 1. Purpose and Outcome
This document defines the high-level architecture and delivery plan for Acme Financial Services' Amazon Connect experience.

Primary caller outcomes:
- Caller dials support line.
- Caller enters account number.
- System retrieves and speaks back caller first name and current balance.
- System generates and speaks top 3 vanity phone number options derived from the account phone number.
- System stores top 5 vanity options and caller phone number for review.

Primary engineering outcomes:
- 2 Lambda functions (account lookup and vanity generation).
- 1 DynamoDB table for vanity results history.
- 1 Amazon Connect customer contact flow.
- 1 IaC package (AWS CDK or Terraform) for repeatable deployment.
- Documentation package including architecture rationale, tradeoffs, risks, and production-readiness considerations.

## 2. Scope
In scope:
- Amazon Connect inbound customer flow.
- Lambda integration in Connect contact flow.
- TTEC API integration for account lookup.
- Vanity number generation logic and persistence.
- Infrastructure provisioning with IaC.
- Logging, monitoring, and operational baseline.

Out of scope (for this exercise unless added later):
- CRM integration beyond provided API.
- Agent desktop customization.
- Multi-language prompts.
- Full fraud prevention stack.

## 3. High-Level Architecture
Core components:
- Amazon Connect Instance and claimed phone number.
- Contact Flow: IVR prompts, input capture, Lambda invocations, success/failure branches.
- Lambda A: Account Lookup Service (calls provided TTEC API).
- Lambda B: Vanity Number Service (generates vanity candidates and stores top 5 in DynamoDB).
- DynamoDB Table: VanityResults.
- CloudWatch Logs and Metrics for Connect and Lambda observability.
- IAM roles/policies for least-privilege access.
- Secrets Manager or Parameter Store for API credentials and endpoints.

## 4. Architecture Diagram
```mermaid
flowchart TD
    A[Caller] --> B[Amazon Connect Inbound Number]
    B --> C[Customer Contact Flow]

    C --> D[Prompt: Enter Account Number]
    D --> E[Invoke Lambda A: Account Lookup]

    E -->|Success| F[Receive firstName, balance, accountPhone]
    E -->|Not Found / Error| G[Fallback Prompt and Retry / Exit]

    F --> H[Prompt: Read Name and Balance]
    H --> I[Invoke Lambda B: Vanity Generator]

    I --> J[Generate Vanity Candidates]
    J --> K[Rank Best 5 and Store in DynamoDB]
    K --> L[Return Top 3 Vanity Options]

    L --> M[Prompt: Speak 3 Vanity Numbers]
    M --> N[End Contact]

    subgraph External Services
      O[TTEC Account API]
      P[DynamoDB VanityResults Table]
    end

    E --> O
    K --> P
```

## 5. End-to-End Call Flow (Logical)
1. Caller reaches Amazon Connect support number.
2. Contact flow requests account number using DTMF input.
3. Contact flow invokes Account Lookup Lambda with account number.
4. Lambda calls TTEC API and returns:
   - firstName
   - balance
   - phoneNumber assigned to account
5. Contact flow speaks: greeting with firstName and current balance.
6. Contact flow invokes Vanity Lambda with account phone number and caller metadata.
7. Vanity Lambda generates candidates, ranks them, persists best 5 with source phone/caller number in DynamoDB.
8. Vanity Lambda returns top 3 candidates to contact flow.
9. Contact flow reads back top 3 vanity options to caller.
10. Flow ends gracefully.

## 6. Lambda Service Responsibilities
### Lambda A: Account Lookup Service
Input:
- accountNumber (from Connect DTMF)
- optional trace/correlation context

Processing:
- Validate account number format.
- Call provided TTEC API.
- Handle non-200 responses, timeouts, and not-found conditions.

Output to Connect:
- firstName
- balance
- accountPhoneNumber
- status code and user-safe error state

Design notes:
- Keep response shape Connect-friendly (flat key/value where practical).
- Use deterministic error categories for easy flow branching.

### Lambda B: Vanity Number Service
Input:
- accountPhoneNumber (from Lambda A/API data)
- callerNumber (from contact attributes if available)

Processing:
- Convert numeric phone values to candidate alpha mappings using keypad rules.
- Generate candidate vanity strings.
- Score and rank candidates.
- Persist top 5 candidates plus source numbers/timestamp.

Output to Connect:
- top3VanityNumbers
- persistence status
- optional requestId for traceability

## 7. Vanity Ranking Strategy (Definition of Best)
"Best" is defined by memorability and usability for callers.

Proposed weighted scoring model:
- Dictionary match quality (weight high): prefers real words or common abbreviations.
- Word length and continuity: longer contiguous recognizable terms score higher.
- Pronounceability: avoids awkward letter patterns that are hard to say.
- Pattern simplicity: fewer separators/repeats and easier cadence improves score.
- Support-context relevance: terms aligned to finance/support concepts can be boosted.

Why this definition:
- The objective of vanity numbers is recall and ease of verbal sharing, not just random letter substitutions.
- Prioritizing recognizable patterns increases customer callback success.

## 8. DynamoDB Data Model (High-Level)
Table name (proposed): VanityResults

Primary key design (proposed):
- PK: sourcePhoneNumber (string)
- SK: generatedAt (ISO8601 timestamp or epoch)

Core attributes:
- callerPhoneNumber
- accountPhoneNumber
- top5VanityNumbers (list)
- top3Returned (list)
- scoringMetadata (optional compact map)
- requestId / traceId
- ttl (optional for retention policy)

Rationale:
- Enables historical lookup by source number.
- Supports time-ordered retrieval.
- Keeps data model simple for review and auditing.

## 9. Contact Flow Design (High-Level)
Recommended blocks and branches:
- Entry greeting.
- Get customer input (account number).
- Input validation branch (invalid format -> reprompt with retry cap).
- Invoke Lambda A (Account Lookup).
- Success branch: read first name and balance.
- Failure branch: friendly apology, retry or terminate.
- Invoke Lambda B (Vanity Generator) using account phone number.
- Success branch: speak top 3 vanity options.
- Failure branch: continue without vanity output (do not block balance experience).
- Exit message.

Flow behavior principles:
- Keep retries bounded to avoid caller loops.
- Use clear caller prompts and concise spoken output.
- Separate customer-safe messaging from internal error details.

## 10. IaC Delivery Plan (CDK or Terraform)
Provisioned resources:
- Lambda A and Lambda B.
- IAM roles and policies for each Lambda.
- DynamoDB table.
- Log groups and retention settings.
- Connect Lambda associations.
- Contact flow artifact deployment/import.
- Optional alarms and dashboard widgets.

Recommended module boundaries:
- connect-module
- lambda-module
- data-module (DynamoDB)
- observability-module
- security-module (secrets/roles)

Deployment goals:
- Single command deployment with environment parameters.
- Environment portability (dev/test/reviewer account).
- Minimal manual post-deploy steps documented clearly.

## 11. Security, Compliance, and Privacy
Controls to include:
- Least-privilege IAM for Connect and Lambda integrations.
- Encrypt data at rest (DynamoDB default KMS) and in transit (HTTPS/TLS).
- Secrets in Secrets Manager or Parameter Store (not hardcoded).
- Log redaction strategy to avoid exposing account-sensitive fields.
- Input validation and output sanitization for all external calls.
- Rate limiting/retry with backoff for API calls.

Financial-services considerations:
- Treat account number and phone number as sensitive customer data.
- Define data retention period and deletion policy.
- Document auditability approach for generated vanity records.

## 12. Reliability and Operational Readiness
Baseline reliability approach:
- Timeouts and retries on external API calls with fail-fast upper bound.
- Graceful degradation when vanity generation fails.
- Idempotent DynamoDB writes where possible.
- Dead-letter handling strategy for Lambda failures (if asynchronous paths added later).

Observability:
- Structured logs with correlation IDs across Connect -> Lambda A -> Lambda B.
- CloudWatch metrics for invocation count, errors, latency, throttles.
- Alarm thresholds for sustained Lambda/API errors.
- Optional dashboard for reviewer visibility.

## 13. Testing Strategy
Test layers:
- Unit tests for vanity scoring logic and API response mapping.
- Integration tests for Lambda with mocked API and DynamoDB.
- Contact flow test calls in Connect for success and failure paths.
- End-to-end call validation from real phone.

Core scenarios:
- Valid account number returns firstName and balance.
- Invalid or unknown account number handling.
- API timeout/5xx behavior.
- Vanity generation with edge-case phone numbers.
- DynamoDB persistence correctness and retrieval.

## 14. Documentation Plan (Exercise Section 6 Mapping)
The final docs package should include:
- Implementation rationale and key architecture decisions.
- Struggles encountered and resolutions.
- Shortcuts taken for assignment speed that are not production best practices.
- What would be improved with more time.
- Production-scale and security considerations.
- Architecture diagram.
- Amazon Connect flow screenshot.

Suggested documentation files:
- plan.md (this document)
- architecture.md (final as-built narrative)
- operations.md (runbook and alarms)
- assumptions-and-risks.md

## 15. Risks, Assumptions, and Open Questions
Assumptions:
- Provided TTEC API is reachable and stable in test environment.
- API returns firstName, balance, and account phone number consistently.
- Amazon Connect instance permissions allow Lambda association.

Key risks:
- API latency or instability can degrade caller experience.
- Vanity generation quality depends on dictionary/ranking method quality.
- Connect contact flow import differences across accounts may require manual mapping.

Open questions for client:
- Required account number format and max length?
- Preferred voice (Polly) and locale for prompts?
- Data retention requirement for vanity history?
- Any forbidden words/patterns in vanity outputs?

## 16. Delivery Checklist Against Stated Requirements
- Two Lambdas planned: Account Lookup and Vanity Generator.
- One DynamoDB table planned: VanityResults.
- One Amazon Connect customer contact flow planned.
- One IaC package planned: CDK or Terraform deployable stack.
- Documentation bundle planned with rationale, tradeoffs, risks, and production hardening notes.
- Working Connect number planned for end-to-end demonstration.

## 17. Suggested Execution Phases
1. Foundations: finalize assumptions, API contract, and Connect instance readiness.
2. Build Lambda A (account lookup) and test API integration.
3. Build Lambda B (vanity generation + DynamoDB persistence).
4. Build and wire contact flow in Connect.
5. Package all infrastructure in IaC and validate clean deploy.
6. Perform end-to-end tests and capture evidence (call test, flow screenshot).
7. Finalize documentation and handoff.

## 18. Bonus MCP Concept (Reviewer Experience)
Goal:
- Provide a simple MCP endpoint/tooling layer for reviewers to query vanity generation records from DynamoDB.

High-level behavior:
- Query by source phone number and date range.
- Return top generated vanity options and metadata.
- Include safe output filtering to avoid unnecessary sensitive data exposure.

Value:
- Faster QA and reviewer verification without direct table access.

## 19. Step 1 Assumptions Checklist (Ready to Use)
Use this checklist during the Foundations phase before implementation begins.

Status legend:
- [ ] Open
- [x] Confirmed
- [!] Blocked

### 19.1 API Contract and Connectivity
- [ ] TTEC API base URL is confirmed for the target environment.
- [ ] Authentication method is confirmed (for example: API key, bearer token, or IAM).
- [ ] Required request payload for account lookup is documented.
- [ ] Response schema is confirmed and includes firstName, balance, and account phone number.
- [ ] Not-found, timeout, and server error response formats are documented.
- [ ] Expected API latency and timeout thresholds are agreed.
- [ ] Lambda networking path to API is validated (public endpoint or VPC routing).

Owner:
Validation method:
Due date:

### 19.2 Caller Input and IVR Behavior
- [ ] Account number format is confirmed (length, characters, leading zeros rules).
- [ ] Maximum account number retries in IVR is confirmed.
- [ ] Caller message for invalid account number is approved.
- [ ] Caller message for account-not-found is approved.
- [ ] Final branch behavior after max retries is approved (hang up, transfer, or callback guidance).

Owner:
Validation method:
Due date:

### 19.3 Amazon Connect Environment Readiness
- [ ] Target AWS account ID and region are confirmed.
- [ ] Amazon Connect instance exists and is accessible to implementation team.
- [ ] Team has permission to edit contact flows and claim phone numbers.
- [ ] Connect-to-Lambda association permission is available.
- [ ] Voice language/locale and Polly voice are selected.
- [ ] Test phone number is claimed and routable.

Owner:
Validation method:
Due date:

### 19.4 Vanity Number Policy and Quality Rules
- [ ] Definition of "best" vanity results is approved (memorability, pronounceability, simplicity).
- [ ] Allowed word sources are defined (dictionary only, abbreviations allowed or not).
- [ ] Prohibited words/patterns list is defined.
- [ ] Number of spoken results to caller is confirmed (3) and number stored is confirmed (5).
- [ ] Policy for low-quality or no-word matches is defined.

Owner:
Validation method:
Due date:

### 19.5 DynamoDB Data and Retention
- [ ] Table naming convention and primary key design are approved.
- [ ] Required attributes are confirmed (caller number, account number/phone, top results, timestamps).
- [ ] Data retention period is approved.
- [ ] TTL usage decision is confirmed.
- [ ] Reviewer or team read-access requirements are confirmed.

Owner:
Validation method:
Due date:

### 19.6 Security and Compliance Baseline
- [ ] Sensitive fields are classified (account number, phone, balance, name).
- [ ] Logging redaction rules are approved.
- [ ] Secret storage approach is approved (Secrets Manager or Parameter Store).
- [ ] Encryption requirements are confirmed (at rest and in transit).
- [ ] IAM least-privilege approach is approved for Lambda, Connect, and DynamoDB.

Owner:
Validation method:
Due date:

### 19.7 IaC and Deployment Strategy
- [ ] IaC framework is chosen (CDK or Terraform).
- [ ] Environment parameter strategy is defined (dev, test, reviewer).
- [ ] Required deploy-time inputs are listed (API URL, secret names, Connect instance/ARNs).
- [ ] Contact flow deployment/import approach is confirmed.
- [ ] Rollback strategy is documented.

Owner:
Validation method:
Due date:

### 19.8 Testing and Acceptance Criteria
- [ ] End-to-end success path acceptance criteria are documented.
- [ ] Error-path acceptance criteria are documented.
- [ ] Test account data and expected responses are available.
- [ ] Required evidence artifacts are confirmed (Connect flow screenshot, call proof, logs).
- [ ] Reviewer handoff checklist is approved.

Owner:
Validation method:
Due date:

### 19.9 Foundational Exit Criteria (Go/No-Go)
Proceed to Phase 2 only when all items below are confirmed:
- [ ] API contract details are confirmed and testable.
- [ ] Connect permissions and phone number are ready.
- [ ] Account input format and IVR retry behavior are approved.
- [ ] Vanity generation policy (including prohibited terms) is approved.
- [ ] Data retention and security controls are approved.
- [ ] IaC approach and deploy inputs are finalized.

Go/No-Go decision:
- Date:
- Decision owner:
- Decision:
- Notes:
