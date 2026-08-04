import * as cdk from "aws-cdk-lib";
import { ContactCenterStack } from "../stacks/contact-center-stack";

const app = new cdk.App();

const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.CDK_DEFAULT_REGION;

new ContactCenterStack(app, "ContactCenterStack", {
  env: {
    account,
    region
  },
  apiBaseUrl: process.env.API_BASE_URL ?? "https://d3ot99cmewuv1b.cloudfront.net",
  connectInstanceArn:
    process.env.CONNECT_INSTANCE_ARN ??
    "arn:aws:connect:us-west-2:111111111111:instance/00000000-0000-0000-0000-000000000000",
  connectInstanceId:
    process.env.CONNECT_INSTANCE_ID ?? "00000000-0000-0000-0000-000000000000"
});
