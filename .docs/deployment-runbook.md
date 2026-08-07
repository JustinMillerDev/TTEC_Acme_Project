# Deployment Runbook (TTEC Acme Connect)

This runbook documents the exact commands and environment settings to synthesize and deploy this stack reliably from a fresh terminal or new chat context.

## 1) Prerequisites

- Node.js + npm installed
- AWS CLI v2 installed
- AWS credentials configured for the target account
- You are in repository root: `c:\develop\Projects\TTEC`

## 2) First-time AWS CLI setup

If CLI is not configured yet:

```powershell
& "C:\Program Files\Amazon\AWSCLIV2\aws.exe" configure
```

Then verify identity:

```powershell
& "C:\Program Files\Amazon\AWSCLIV2\aws.exe" sts get-caller-identity
```

## 3) Required environment variables (per terminal session)

Set these in the terminal before synth/deploy:

```powershell
$env:CONNECT_INSTANCE_ARN="arn:aws:connect:us-west-2:642109039832:instance/cdc232e5-097b-4633-b0db-6e47293445e5"
$env:CONNECT_INSTANCE_ID="cdc232e5-097b-4633-b0db-6e47293445e5"
```

Optional override:

```powershell
$env:API_BASE_URL="https://d3ot99cmewuv1b.cloudfront.net"
```

Notes:
- The app has fail-fast validation in `bin/app.ts`.
- If `CONNECT_INSTANCE_ARN` / `CONNECT_INSTANCE_ID` are missing or placeholder values, synth/deploy will fail by design.

## 4) First deploy in an account/region: bootstrap

Run once per account+region:

```powershell
npx.cmd cdk bootstrap aws://642109039832/us-west-2
```

## 5) Build, synth, deploy

Use repo scripts:

```powershell
npm.cmd run build
npm.cmd run synth
npm.cmd run deploy
```

Direct CDK alternative:

```powershell
npx.cmd cdk deploy ContactCenterStack --require-approval never
```

## 6) Verify deployment status

Use AWS CLI directly:

```powershell
& "C:\Program Files\Amazon\AWSCLIV2\aws.exe" cloudformation describe-stacks --stack-name ContactCenterStack --region us-west-2 --query "Stacks[0].StackStatus" --output text
```

Expected terminal state:
- `UPDATE_COMPLETE` (or `CREATE_COMPLETE` on first create)

## 7) Lambda A payload/debug behavior

Current Lambda A behavior:
- Accepts both flat test payloads and native Connect `ContactFlowEvent` payload shape.
- Logs structured diagnostics (`lambda_a_invoked`, `account_lookup_response`, `account_lookup_success`) without logging full raw event payload.

## 8) Known gotchas from this project

1. PowerShell script policy may block `npx`.
- Use `npx.cmd` instead.

2. PATH and aliases differ across terminal tabs.
- Prefer explicit `.cmd` executables (`npm.cmd`, `npx.cmd`) for consistency.

3. Contact flow JSON validity matters.
- Invalid flow language returns `InvalidContactFlowException` during deploy.
- Start with a known-valid minimal flow, then replace with console-exported production flow JSON.

4. Connect IntegrationAssociation requires ARN in this stack config.
- `instanceId` property is currently fed with Connect instance ARN to satisfy validation/deploy behavior in this environment.

## 9) Quick recovery for failed/interrupted deploys

Use this sequence when synth/deploy fails due to terminal state drift, missing env vars, or stale shell context.

Important:
- The values below are environment-specific examples for this project setup.
- Replace `CONNECT_INSTANCE_ARN` and `CONNECT_INSTANCE_ID` if deploying to a different Connect instance/account.

```powershell
& "C:\Program Files\Amazon\AWSCLIV2\aws.exe" sts get-caller-identity
npm.cmd run build
$env:CONNECT_INSTANCE_ARN="arn:aws:connect:us-west-2:642109039832:instance/cdc232e5-097b-4633-b0db-6e47293445e5"
$env:CONNECT_INSTANCE_ID="cdc232e5-097b-4633-b0db-6e47293445e5"
npm.cmd run synth
npx.cmd cdk deploy ContactCenterStack --require-approval never
& "C:\Program Files\Amazon\AWSCLIV2\aws.exe" cloudformation describe-stacks --stack-name ContactCenterStack --region us-west-2 --query "Stacks[0].StackStatus" --output text
```

Expected final status:
- `UPDATE_COMPLETE` (or `CREATE_COMPLETE` on first create)
