import * as cdk from "aws-cdk-lib";
import { ContactCenterStack } from "../stacks/contact-center-stack";
import {
  DEFAULT_ACCOUNT_API_BASE_URL,
  DEFAULT_CONNECT_INSTANCE_ARN,
  DEFAULT_CONNECT_INSTANCE_ID
} from "../stacks/shared/defaults";

const app = new cdk.App();

const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.CDK_DEFAULT_REGION;
const connectInstanceArn = process.env.CONNECT_INSTANCE_ARN ?? DEFAULT_CONNECT_INSTANCE_ARN;
const connectInstanceId = process.env.CONNECT_INSTANCE_ID ?? DEFAULT_CONNECT_INSTANCE_ID;

function assertValidConnectConfiguration(instanceArn: string, instanceId: string): void {
  const arnPattern = /^arn:aws:connect:[a-z0-9-]+:\d{12}:instance\/[0-9a-f-]{36}$/;
  const idPattern = /^[0-9a-f-]{36}$/;

  if (instanceArn === DEFAULT_CONNECT_INSTANCE_ARN || instanceId === DEFAULT_CONNECT_INSTANCE_ID) {
    throw new Error(
      "Set CONNECT_INSTANCE_ARN and CONNECT_INSTANCE_ID to real values before synth/deploy."
    );
  }

  if (!arnPattern.test(instanceArn)) {
    throw new Error("CONNECT_INSTANCE_ARN is invalid. Expected an Amazon Connect instance ARN.");
  }

  if (!idPattern.test(instanceId)) {
    throw new Error("CONNECT_INSTANCE_ID is invalid. Expected a UUID-style instance ID.");
  }
}

assertValidConnectConfiguration(connectInstanceArn, connectInstanceId);

new ContactCenterStack(app, "ContactCenterStack", {
  env: {
    account,
    region
  },
  apiBaseUrl: process.env.API_BASE_URL ?? DEFAULT_ACCOUNT_API_BASE_URL,
  connectInstanceArn,
  connectInstanceId
});
