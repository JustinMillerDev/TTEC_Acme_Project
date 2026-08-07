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
"Best" is defined by simplicity first, then pronounceability, then memorability.

Proposed weighted scoring model:
- Pattern simplicity (weight highest): fewer separators, repeated characters, and awkward transitions.
- Pronounceability: easy to say aloud without confusion.
- Dictionary match quality: dictionary words only.
- Word length and continuity: longer contiguous recognizable terms score higher when equally simple.
- Support-context relevance: terms aligned to finance/support concepts can be boosted as a tie-breaker.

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
- TTECDigital API base URL is https://d3ot99cmewuv1b.cloudfront.net and is reachable in test environment.
- API requires no authentication for assignment scope.
- API returns firstName, balance, and account phone number consistently.
- Amazon Connect instance permissions allow Lambda association.

Key risks:
- API latency or instability can degrade caller experience.
- Vanity generation quality depends on dictionary/ranking method quality.
- Connect contact flow import differences across accounts may require manual mapping.

Open questions for client:
- Preferred voice (Polly) and locale for prompts?
- Data retention requirement for vanity history?
- Any forbidden words/patterns in vanity outputs?

Known API resources:
- OpenAPI spec: https://d3ot99cmewuv1b.cloudfront.net/docs/openapi.yaml
- Postman collection: https://d3ot99cmewuv1b.cloudfront.net/docs/postman/coding-assignment-api.postman_collection.json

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

### 17.1 Phase 2 Implementation Checklist
Use this checklist to move through the build phase in order.

- [x] Create the Lambda A project structure.
- [x] Implement account-number validation in Lambda A.
- [x] Call GET /allAccountNumbers during Lambda A test runs to confirm the account list format.
- [x] Call GET /accountLookup?accountNumber={id} and verify the success response shape.
- [x] Confirm invalid account numbers return HTTP 404 and map to the not-found branch.
- [x] Confirm malformed account input is blocked before the API call.
- [x] Add Lambda A logging and error mapping for success, not-found, timeout, and 5xx cases.
- [x] Build and test Lambda A locally or through Postman-assisted verification.
- [x ] Create the Lambda B project structure.
- [x] Implement vanity candidate generation using keypad rules.
- [x] Implement the prohibited-terms filter before scoring and persistence.
- [x] Rank candidates and keep the top 5 for storage and top 3 for caller output.
- [x] Write the DynamoDB persistence logic for VanityResults.
- [x] Confirm Lambda B handles empty or low-quality candidate sets gracefully.
- [x] Add Lambda B logging and trace IDs.
- [x] Build the Amazon Connect contact flow shell.
- [x] Add the account input block and retry behavior.
- [x] Add the Lambda A invocation and success/error branches.
- [x] Add the Lambda B invocation and success/error branches.
- [x] Add the final spoken prompts and exit path.
- [x] Deploy the flow to the claimed phone number.
- [x] Package the stack in CDK.
- [x] Verify the deploy-time inputs are limited to the approved set.
- [x] Run an end-to-end test call from the claimed phone number.
- [x] Confirm logs, DynamoDB writes, and the final caller experience match the plan.
- [x] Capture the Connect screenshot, test-call proof, and log evidence.
- [x] Update the docs bundle with any implementation notes or shortcuts taken.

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
- [x] TTEC API base URL is confirmed for the target environment.
- [x] Authentication method is confirmed (for example: API key, bearer token, or IAM).
- [x] Required request payload for account lookup is documented.
- [x] Response schema is confirmed and includes firstName, balance, and account phone number.
- [x] Not-found, timeout, and server error response formats are documented.
- [x] Expected API latency and timeout thresholds are agreed.
- [x] Lambda networking path to API is validated (public endpoint or VPC routing).

Confirmed details:
- Base URL: https://d3ot99cmewuv1b.cloudfront.net
- Auth: none required
- Endpoint: GET /allAccountNumbers
  - Returns a JSON array of valid account numbers (strings).
- Endpoint: GET /accountLookup?accountNumber={id}
  - Returns: accountNumber, balance, firstName, lastName, phoneNumber, status
  - Not found behavior: HTTP 404 for invalid account number

Recommended timeout/retry values (assignment baseline):
- Amazon Connect Get customer input timeout: 8 seconds after prompt (retry prompt up to 2 times).
- Lambda A (Account Lookup) timeout: 6 seconds.
- Lambda A outbound API timeout: 2.5 seconds per request.
- Lambda A retry policy for API calls: 2 retries on network timeout or HTTP 5xx only.
- Retry backoff: exponential, 250 ms then 750 ms, with +/- 20% jitter.
- No retry on HTTP 404 (treat as account-not-found and route IVR accordingly).
- Overall API call budget inside Lambda A: 4.5 seconds max, leaving margin for parsing/response mapping.
- Lambda B (Vanity) timeout: 4 seconds (no external API dependency expected).

Networking assumption used to close Step 1:
- Lambda A uses public egress (no VPC attachment) to call the CloudFront API endpoint over HTTPS 443.
- If organization policy requires VPC-only Lambda, add NAT egress and verify connectivity before Phase 2.

### 19.2 Caller Input and IVR Behavior
- [x] Account number format is confirmed (length, characters, leading zeros rules).
- [x] Maximum account number retries in IVR is confirmed.
- [x] Caller message for invalid account number is approved.
- [x] Caller message for account-not-found is approved.
- [x] Final branch behavior after max retries is approved (hang up, transfer, or callback guidance).

Confirmed details:
- Account number format: 3-digit numeric input.
- Maximum retries for account number entry: 2 attempts total.
- Approved invalid-input message: "I'm sorry, the number you provided was invalid. The IVR will hang up now."
- Approved account-not-found message: "I'm sorry, we could not find an account with that number. Please check the number and try again."
- Behavior after max retries: play approved invalid-input message, then hang up.

Caller input verification checklist:
- Confirm the caller can enter exactly 3 digits using DTMF.
- Confirm the flow rejects fewer than 3 digits as invalid input.
- Confirm the flow rejects more than 3 digits as invalid input.
- Confirm non-numeric input is rejected as invalid input.
- Confirm the caller gets exactly 2 attempts total before hangup.
- Confirm the invalid-input prompt plays before the hangup on the final failure.

### 19.3 Amazon Connect Environment Readiness
- [x] Target AWS account ID and region are confirmed.
- [x] Amazon Connect instance exists and is accessible to implementation team.
- [x] Team has permission to edit contact flows and claim phone numbers.
- [x] Connect-to-Lambda association permission is available.
- [x] Voice language/locale and Polly voice are selected.
- [x] Test phone number is claimed and routable.

Confirmed details:
- AWS account ID: 642109039832
- AWS region: us-west-2
- Amazon Connect instance exists and implementation team can access it.
- Team can edit contact flows and claim phone numbers.
- Connect-to-Lambda association permission is available.
- Voice language/locale and Polly voice are selected.
- Test phone number is claimed and routable.

### 19.4 Vanity Number Policy and Quality Rules
- [x] Definition of "best" vanity results is approved (simplicity first, then pronounceability, then memorability).
- [x] Allowed word sources are defined (dictionary only, abbreviations allowed or not).
- [x] Prohibited words/patterns list is defined.
- [x] Number of spoken results to caller is confirmed (3) and number stored is confirmed (5).
- [x] Policy for low-quality or no-word matches is defined.

Confirmed details:
- Priority order: simple over all else.
- Allowed word source: dictionary words only.
- Prohibited content: nothing inappropriate for work, including offensive, sexual, violent, hateful, or otherwise unsafe terms/patterns.
- Spoken results returned to caller: 3.
- Vanity results stored in DynamoDB: 5.
- If no dictionary-word candidate meets the minimum simplicity threshold, the Lambda returns fewer than 3 vanity options rather than forcing low-quality filler results.

### 19.5 DynamoDB Data and Retention
- [x] Table naming convention and primary key design are approved.
- [x] Required attributes are confirmed (caller number, account number/phone, top results, timestamps).
- [x] Data retention period is approved.
- [x] TTL usage decision is confirmed.
- [x] Reviewer or team read-access requirements are confirmed.

Confirmed details:
- Table name: VanityResults
- Primary key design:
  - PK: sourcePhoneNumber (string)
  - SK: generatedAt (ISO8601 timestamp or epoch)
- Reasoning: this supports time-ordered lookup by source number and keeps the model simple for reviewer queries.
- Required item attributes:
  - sourcePhoneNumber
  - callerPhoneNumber
  - accountPhoneNumber
  - top5VanityNumbers
  - top3Returned
  - generatedAt
  - requestId
  - traceId
- Recommended retention: 24 hours to keep storage costs as low as possible.
- TTL: enabled, using generatedAt or a derived expiresAt field for automatic cleanup after 24 hours.
- Team read access: minimal direct access for operations and troubleshooting.
- Reviewer read access: through the MCP endpoint only.


### 19.6 Security and Compliance Baseline
- [x] Sensitive fields are classified (account number, phone, balance, name).
- [x] Logging redaction rules are approved.
- [x] Secret storage approach is approved (Secrets Manager or Parameter Store).
- [x] Encryption requirements are confirmed (at rest and in transit).
- [x] IAM least-privilege approach is approved for Lambda, Connect, and DynamoDB.

Confirmed details:
- Sensitive fields: account number, phone number, balance, first name, last name.
- Treat these fields as customer data and avoid exposing them in logs or reviewer outputs unless strictly necessary.
- Logging redaction rules:
  - Never log full account numbers.
  - Mask phone numbers except for last 4 digits.
  - Do not log full balances unless required for troubleshooting; prefer rounded or omitted values.
  - Do not log first or last names together with account numbers unless strictly necessary.
  - Do not log API auth material, tokens, headers, or secrets.
  - Log only request IDs, trace IDs, status codes, timing, and minimal non-sensitive error context by default.
- Secret storage approach: Secrets Manager.
- Encryption at rest: DynamoDB uses AWS-managed encryption by default; any secrets stored in Secrets Manager remain encrypted there as well.
- Encryption in transit: HTTPS/TLS for API calls, Connect integrations, and console/operational access.
- IAM least privilege scope:
  - Lambda can only read the specific secret it needs and write to its own logs and DynamoDB table.
  - Connect can only invoke the approved Lambda functions and access the approved contact flow resources.
  - DynamoDB access is limited to the VanityResults table and only the actions required for write and read by the approved roles.


### 19.7 IaC and Deployment Strategy
- [x] IaC framework is chosen (CDK or Terraform).
- [x] Environment parameter strategy is defined (dev, test, reviewer).
- [x] Required deploy-time inputs are listed (API URL, secret names, Connect instance/ARNs).
- [x] Contact flow deployment/import approach is confirmed.
- [x] Rollback strategy is documented.

Confirmed details:
- IaC framework: CDK.
- Environment strategy: dev only.
- Lean dev-only deploy-time inputs:
  - apiUrl
  - secretName
  - connectInstanceId
  - claimedPhoneNumber
  - lambdaAccountLookupArn
  - lambdaVanityArn
- Contact flow approach: store the flow definition as JSON in the repo and deploy it via CDK, attaching it to the claimed phone number during stack deployment.
- Rollback strategy: rely on CDK/CloudFormation rollback for failed deployments, and keep the last known-good contact flow JSON in the repo for quick redeploy in dev.


### 19.8 Testing and Acceptance Criteria
- [x] End-to-end success path acceptance criteria are documented.
- [x] Error-path acceptance criteria are documented.
- [x] Test account data and expected responses are available.
- [x] Required evidence artifacts are confirmed (Connect flow screenshot, call proof, logs).
- [x] Reviewer handoff checklist is approved.

Confirmed details:
- A test call to the claimed phone number reaches the published Connect contact flow.
- Caller is prompted for an account number and enters a valid value.
- Lambda A returns firstName, balance, and accountPhoneNumber for that account.
- The flow speaks the caller's name and balance back successfully.
- Lambda B returns vanity options based on the account phone number.
- The flow speaks up to 3 vanity options to the caller.
- Lambda B writes the expected record to DynamoDB with the required attributes.
- CloudWatch logs capture the call and Lambda activity without exposing sensitive data.
- The call ends cleanly without errors or unhandled retries.

Confirmed error-path details:
- Invalid account number input triggers the approved invalid-input prompt.
- The caller is given up to 2 retries for account number entry.
- After max retries, the flow plays the approved invalid-input message and hangs up.
- Unknown account numbers trigger the approved account-not-found message.
- Account-not-found responses do not continue to vanity generation.
- Lambda A timeout or 5xx response routes the caller to the friendly failure branch.
- Vanity generation failure does not block the caller from hearing the balance readback.
- Vanity generation failure is handled gracefully with a shortened or skipped vanity section.
- Logs capture the failure with request IDs or trace IDs, but without sensitive account data.

Test account examples and expected responses:
- Valid account input example:
  - Input: a known valid 10-digit account number from GET /allAccountNumbers.
  - Expected Lambda A response: firstName, balance, and accountPhoneNumber populated with real account values.
  - Expected caller experience: greeting plus balance readback, followed by up to 3 vanity options.
  - Expected persistence: one DynamoDB item written to VanityResults with top 5 stored candidates.
- Invalid format input example:
  - Input: too short, too long, or contains non-numeric characters.
  - Expected caller experience: approved invalid-input message, then retry up to 2 times, then hang up.
  - Expected Lambda A response: validation failure, no API call to TTEC.
- Account-not-found example:
  - Input: a numeric account number that is not returned by GET /allAccountNumbers.
  - Expected Lambda A response: not-found status mapped from HTTP 404.
  - Expected caller experience: approved account-not-found message, no vanity generation.
- API failure example:
  - Input: valid account number, but the upstream API times out or returns 5xx.
  - Expected Lambda A response: friendly error state with no sensitive details.
  - Expected caller experience: failure branch, no account details read back, no vanity generation.
- Vanity failure example:
  - Input: valid account lookup, but vanity generation or DynamoDB write fails.
  - Expected caller experience: balance readback still occurs; vanity portion is shortened or skipped.
  - Expected logging: failure is captured with requestId or traceId only.

Confirmed evidence artifacts:
- Connect flow screenshot showing the published flow and the key success/error branches.
- Call proof showing at least one successful end-to-end test call to the claimed number.
- CloudWatch logs for the call and Lambda invocations, with sensitive fields redacted.
- DynamoDB proof showing the expected VanityResults item was written for the successful call.
- Optional supporting notes capturing the test account used and any failure-path test results.

Reviewer handoff checklist:
- Confirm the Connect contact flow screenshot is included in the docs package.
- Confirm the successful test call proof is included and references the claimed phone number.
- Confirm CloudWatch logs are attached or linked and do not expose sensitive data.
- Confirm the DynamoDB proof shows the expected VanityResults record for the test call.
- Confirm the test account example and expected responses are documented in the plan.
- Confirm the known error-path behavior is documented for invalid input, not found, API failure, and vanity failure.
- Confirm the reviewer knows where to find the plan, connect setup notes, and any supporting artifacts.


### 19.9 Foundational Exit Criteria (Go/No-Go)
Proceed to Phase 2 only when all items below are confirmed:
- [x] API contract details are confirmed and testable.
- [x] Connect permissions and phone number are ready.
- [x] Account input format and IVR retry behavior are approved.
- [x] Vanity generation policy (including prohibited terms) is approved.
- [x] Data retention and security controls are approved.
- [x] IaC approach and deploy inputs are finalized.

API contract verification checklist:
- Confirm the base URL is reachable from the Lambda runtime.
- Confirm GET /allAccountNumbers returns a JSON array of valid account numbers.
- Confirm GET /accountLookup?accountNumber={id} returns firstName, balance, lastName, phoneNumber, and accountNumber.
- Confirm a known valid account returns HTTP 200 with usable values for the contact flow.
- Confirm an invalid account number returns HTTP 404 and is mapped to the account-not-found branch.
- Confirm malformed input never reaches the upstream API and is rejected by validation first.
- Confirm the Lambda timeout and API timeout leave enough margin for the flow to respond cleanly.
- Confirm a manual test call or Postman test reproduces the expected success and not-found behaviors.

Connect readiness verification checklist:
- Confirm the Amazon Connect instance is accessible to the implementation team.
- Confirm the team can edit and publish contact flows in the instance.
- Confirm the team can claim or use the approved inbound phone number.
- Confirm the claimed phone number routes to the intended contact flow.
- Confirm Lambda association permissions are available for the Connect instance.
- Confirm a test call to the claimed number reaches the published flow.
- Confirm the account input block, Lambda blocks, and exit path are all reachable in a live call.

Vanity policy verification checklist:
- Confirm Lambda B enforces the prohibited-terms denylist before ranking or persistence.
- Confirm generated candidates are normalized before the denylist check runs.
- Confirm obvious obfuscations and repeated-character variants are rejected.
- Confirm any candidate containing a prohibited term is dropped and replaced.
- Confirm the Lambda can still return acceptable candidates without using an external moderation API.
- Confirm the final spoken and stored vanity outputs only include approved terms.

Data retention and security verification note:
- The detailed retention rules are already defined in section 19.5.
- The detailed security and compliance controls are already defined in section 19.6.
- Confirm those two sections still match the current implementation and review expectations before Phase 2.

IaC and deploy-input verification checklist:
- Confirm the IaC framework remains CDK.
- Confirm the environment strategy remains dev-only.
- Confirm the deploy-time inputs are limited to apiUrl, secretName, connectInstanceId, claimedPhoneNumber, lambdaAccountLookupArn, and lambdaVanityArn.
- Confirm the contact flow is still deployed from JSON in the repo and attached during stack deployment.
- Confirm rollback still relies on CDK/CloudFormation rollback plus the last known-good flow JSON.
- Confirm no extra deploy-time inputs were added without updating the plan.

