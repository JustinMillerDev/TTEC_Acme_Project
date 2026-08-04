import * as path from "path";
import { Stack, StackProps, Duration } from "aws-cdk-lib";
import { Construct } from "constructs";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";

export interface ContactCenterStackProps extends StackProps {
  readonly apiBaseUrl: string;
}

export class ContactCenterStack extends Stack {
  public readonly lambdaA: NodejsFunction;

  constructor(scope: Construct, id: string, props: ContactCenterStackProps) {
    super(scope, id, props);

    this.lambdaA = new NodejsFunction(this, "LambdaAAccountLookup", {
      runtime: Runtime.NODEJS_24_X,
      entry: path.join(__dirname, "lambda-A", "src", "handler.ts"),
      handler: "handler",
      timeout: Duration.seconds(6),
      memorySize: 256,
      environment: {
        API_BASE_URL: props.apiBaseUrl,
        API_TIMEOUT_MS: "2500"
      },
      bundling: {
        minify: true,
        sourceMap: true,
        target: "es2023"
      }
    });
  }
}
