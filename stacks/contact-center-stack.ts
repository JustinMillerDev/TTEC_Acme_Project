import * as fs from "fs";
import * as path from "path";
import { Fn, Stack, StackProps, Duration, RemovalPolicy } from "aws-cdk-lib";
import { Construct } from "constructs";
import * as connect from "aws-cdk-lib/aws-connect";
import { ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { AttributeType, BillingMode, Table } from "aws-cdk-lib/aws-dynamodb";

export interface ContactCenterStackProps extends StackProps {
  readonly apiBaseUrl: string;
  readonly connectInstanceArn: string;
  readonly connectInstanceId: string;
}

export class ContactCenterStack extends Stack {
  public readonly lambdaA: NodejsFunction;
  public readonly lambdaB: NodejsFunction;
  public readonly vanityResultsTable: Table;
  public readonly customerContactFlow: connect.CfnContactFlow;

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

    this.lambdaA.addPermission("AllowConnectInvokeLambdaA", {
      principal: new ServicePrincipal("connect.amazonaws.com"),
      sourceArn: props.connectInstanceArn,
      action: "lambda:InvokeFunction"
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

    this.lambdaB.addPermission("AllowConnectInvokeLambdaB", {
      principal: new ServicePrincipal("connect.amazonaws.com"),
      sourceArn: props.connectInstanceArn,
      action: "lambda:InvokeFunction"
    });

    this.vanityResultsTable.grantWriteData(this.lambdaB);

    const lambdaAAssociation = new connect.CfnIntegrationAssociation(this, "LambdaAConnectAssociation", {
      instanceId: props.connectInstanceId,
      integrationArn: this.lambdaA.functionArn,
      integrationType: "LAMBDA_FUNCTION"
    });

    const lambdaBAssociation = new connect.CfnIntegrationAssociation(this, "LambdaBConnectAssociation", {
      instanceId: props.connectInstanceId,
      integrationArn: this.lambdaB.functionArn,
      integrationType: "LAMBDA_FUNCTION"
    });

    const contactFlowTemplate = fs.readFileSync(
      path.join(__dirname, "..", "contact-flows", "acme-customer-flow.json"),
      "utf8"
    );

    this.customerContactFlow = new connect.CfnContactFlow(this, "AcmeCustomerFlow", {
      instanceArn: props.connectInstanceArn,
      name: "AcmeCustomerFlow",
      type: "CONTACT_FLOW",
      state: "ACTIVE",
      description: "Source-controlled starter customer flow for Acme Financial Services.",
      content: Fn.sub(contactFlowTemplate, {
        LambdaAArn: this.lambdaA.functionArn,
        LambdaBArn: this.lambdaB.functionArn
      })
    });

    this.customerContactFlow.addDependency(lambdaAAssociation);
    this.customerContactFlow.addDependency(lambdaBAssociation);
  }
}
