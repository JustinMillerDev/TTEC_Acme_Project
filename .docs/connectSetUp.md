# Amazon Connect Console Setup Guide

## Purpose
This guide describes how to set up an Amazon Connect instance in the AWS Console for the Acme/TTEC assignment.

Outcome:
- A usable Amazon Connect instance in us-west-2.
- Admin access for the implementation team.
- A claimed phone number for inbound testing.
- Baseline routing components ready for contact flow and Lambda integration.

## Prerequisites
- AWS account access to account 642109039832.
- Permission to create and manage Amazon Connect resources.
- Ability to create IAM users/roles (if needed).
- Region set to us-west-2.

Recommended minimum permissions:
- AmazonConnect_FullAccess (or equivalent scoped policy)
- IAM read/write permissions for role association where required
- CloudWatch Logs access
- Lambda read/invoke permissions for flow testing

## Step 1: Create the Amazon Connect Instance
1. Sign in to AWS Console.
2. Switch region to us-west-2.
3. Open Amazon Connect.
4. Select Create instance.
5. Choose identity management method.
   - Store users in Amazon Connect.
   - Link to an existing directory.
   - SAML 2.0 based authentication.
   - Recommended for this assignment: Store users in Amazon Connect unless team policy requires directory integration or SSO.
6. Set admin user details for the initial Connect administrator.
7. Configure telephony options.
   - Enable inbound calls.
   - Outbound can stay disabled unless needed.
8. Configure data storage options.
   - Accept defaults for assignment unless policy requires custom S3/KMS.
9. Review and create the instance.
10. Wait for status to become Active.

Validation:
- You can open the instance access URL.
- Admin can sign in successfully.

## Step 2: Add and Verify Team Access
1. In Amazon Connect, go to Users, User management.
2. Add implementation team users (or map federated users).
3. Assign security profiles.
   - Minimum profiles: Admin for setup owner, Supervisor/Agent for test users.
4. Assign routing profile and hierarchy group (can be basic defaults initially).
5. Test login for at least one non-admin implementation user.

Validation:
- Team members can access the Connect instance.
- Assigned roles match expected setup responsibilities.

## Step 3: Claim an Inbound Phone Number
1. In Amazon Connect, go to Channels, Telephony, Phone numbers.
2. Select Claim a number.
3. Choose:
   - Country/region needed for testing.
   - Number type (toll-free or DID) based on assignment preference.
4. Claim number and assign to your inbound contact flow (temporary flow is fine initially).

Validation:
- Claimed number appears as active.
- Test call reaches Amazon Connect.

## Step 4: Create Baseline Routing Components
1. Create a basic Queue (for example: AcmeSupportQueue).
2. Create at least one Routing Profile linked to the queue.
3. Create or verify Hours of Operation.
4. Assign a test user to the routing profile.

Validation:
- Queue and routing profile exist and are linked.
- At least one test user is routable.

## Step 5: Create Initial Contact Flow Shell
1. Go to Routing, Contact flows.
2. Create a new Contact Flow (type: Customer).
3. Add a simple entry prompt and disconnect block.
4. Save and Publish.
5. Attach this flow temporarily to the claimed phone number.

Validation:
- Calling the number plays the prompt and exits cleanly.

## Step 6: Enable Lambda Integration Prerequisites
1. Go to Routing, Contact flows, then open the flow editor.
2. Confirm Invoke AWS Lambda function block is available.
3. In Amazon Connect integration settings, prepare Lambda association path.
4. Verify IAM permissions allow Connect to invoke Lambda.

Validation:
- Lambda association option is visible.
- No permission errors when selecting Lambda integration settings.

## Step 7: Logging and Observability Baseline
1. Open your Amazon Connect instance in the AWS Console.
2. In the left navigation, go to Data storage or Instance settings, then find contact flow logging.
3. Confirm logging is enabled for the instance.
4. Save changes if you had to turn logging on.
5. Open CloudWatch Logs in the same region.
6. Search for the Amazon Connect log group created for your instance.
7. Open the log group and check whether any log streams exist.
8. Place a fresh test call to the claimed phone number.
9. Return to the log group and refresh after a short wait.
10. If a stream appears, open it and confirm you can see the call events.
11. Record the log group name for later troubleshooting during IVR and API tests.
12. If the log group exists but no streams appear, verify the flow is published, the phone number points to that flow, and the call actually reaches the instance.

Validation:
- Contact flow logging is enabled in the instance.
- CloudWatch log streams appear after a fresh test call.
- You can open a stream and see call events.
- Team can access relevant logs.

## Step 8: Assignment Readiness Checklist
Mark complete when all are true:
- Instance exists in us-west-2.
- Team can access the instance.
- Phone number is claimed and reachable.
- Basic contact flow is published and attached.
- Queue/routing baseline exists.
- Lambda association path is available.
- Logging is accessible.

## Troubleshooting Quick Hits
- Cannot access instance URL:
  - Verify user exists in Connect or SSO mapping is correct.
  - Confirm browser popup/script blockers are not interfering.
- Cannot claim number:
  - Verify region supports requested number type.
  - Check service quotas and telephony country constraints.
- Lambda not visible in flow:
  - Confirm Lambda is in same region.
  - Confirm Connect-Lambda association is configured.
  - Verify IAM permissions for invoke.
- Log group exists but no log streams:
   - Confirm contact flow logging is enabled in the Connect instance settings.
   - Confirm the claimed phone number points to the published flow you tested.
   - Republish the flow after any logging or flow changes.
   - Make a fresh test call and wait a short period for the first stream to appear.
- Calls not reaching flow:
  - Confirm phone number is assigned to the expected contact flow.
  - Re-publish flow and retry.

## Evidence to Capture for Documentation
- Screenshot of instance overview page.
- Screenshot of phone number assignment.
- Screenshot of published contact flow canvas.
- Optional screenshot of user/security profile assignment.

## Notes for This Assignment
- Account: 642109039832
- Region: us-west-2
- Keep setup simple and reproducible; document any manual Console-only steps for reviewer replay.
