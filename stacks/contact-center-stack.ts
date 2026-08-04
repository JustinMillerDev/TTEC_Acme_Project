import * as path from "path";
import { Stack, StackProps, Duration, RemovalPolicy } from "aws-cdk-lib";
import { Construct } from "constructs";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { AttributeType, BillingMode, Table } from "aws-cdk-lib/aws-dynamodb";

export interface ContactCenterStackProps extends StackProps {
  readonly apiBaseUrl: string;
}

export class ContactCenterStack extends Stack {
  public readonly lambdaA: NodejsFunction;
  public readonly lambdaB: NodejsFunction;
  public readonly vanityResultsTable: Table;

  constructor(scope: Construct, id: string, props: ContactCenterStackProps) {
    super(scope, id, props);

    this.vanityResultsTable = new Table(this, "VanityResults", {
      partitionKey: {
        name: "sourcePhoneNumber",
        type: AttributeType.STRING
      },
      sortKey: {
        name: "generatedAt",
        type: AttributeType.STRING
      },
      billingMode: BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "ttl",
      removalPolicy: RemovalPolicy.DESTROY
    });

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

    this.lambdaB = new NodejsFunction(this, "LambdaBVanityGenerator", {
      runtime: Runtime.NODEJS_24_X,
      entry: path.join(__dirname, "lambda-B", "src", "handler.ts"),
      handler: "handler",
      timeout: Duration.seconds(4),
      memorySize: 256,
      environment: {
        RESULTS_TABLE_NAME: this.vanityResultsTable.tableName,
        RESULTS_TTL_HOURS: "24"
      },
      bundling: {
        minify: true,
        sourceMap: true,
        target: "es2023"
      }
    });

    this.vanityResultsTable.grantWriteData(this.lambdaB);
  }
}
