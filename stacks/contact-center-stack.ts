import * as fs from "fs";
import * as path from "path";
import { Stack, StackProps, Duration, RemovalPolicy } from "aws-cdk-lib";
import { Construct } from "constructs";
import * as connect from "aws-cdk-lib/aws-connect";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import { ServicePrincipal } from "aws-cdk-lib/aws-iam";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import * as logs from "aws-cdk-lib/aws-logs";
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
      functionName: "acme-lambda-a-account-lookup",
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

    new logs.LogGroup(this, "LambdaALogGroup", {
      logGroupName: `/aws/lambda/${this.lambdaA.functionName}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY
    });

    this.lambdaB = new NodejsFunction(this, "LambdaBVanityGenerator", {
      functionName: "acme-lambda-b-vanity-generator",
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
        target: "es2023",
        commandHooks: {
          beforeInstall: () => [],
          beforeBundling: () => [],
          afterBundling: (inputDir: string, outputDir: string) => [
            `copy /Y "${path.join(inputDir, "stacks", "lambda-B", "src", "vanity-words.json")}" "${path.join(outputDir, "vanity-words.json")}"`,
            `copy /Y "${path.join(inputDir, "stacks", "lambda-B", "src", "google-10000-english-usa-no-swears-medium.txt")}" "${path.join(outputDir, "google-10000-english-usa-no-swears-medium.txt")}"`,
            `copy /Y "${path.join(inputDir, "stacks", "lambda-B", "src", "google-10000-english-usa-no-swears-short.txt")}" "${path.join(outputDir, "google-10000-english-usa-no-swears-short.txt")}"`
          ]
        }
      }
    });

    this.lambdaB.addPermission("AllowConnectInvokeLambdaB", {
      principal: new ServicePrincipal("connect.amazonaws.com"),
      sourceArn: props.connectInstanceArn,
      action: "lambda:InvokeFunction"
    });

    new logs.LogGroup(this, "LambdaBLogGroup", {
      logGroupName: `/aws/lambda/${this.lambdaB.functionName}`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY
    });

    this.vanityResultsTable.grantWriteData(this.lambdaB);

    const lambdaAAssociation = new connect.CfnIntegrationAssociation(this, "LambdaAConnectAssociation", {
      instanceId: props.connectInstanceArn,
      integrationArn: this.lambdaA.functionArn,
      integrationType: "LAMBDA_FUNCTION"
    });

    const lambdaBAssociation = new connect.CfnIntegrationAssociation(this, "LambdaBConnectAssociation", {
      instanceId: props.connectInstanceArn,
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
      content: contactFlowTemplate
    });

    this.customerContactFlow.addResourceDependency(lambdaAAssociation);
    this.customerContactFlow.addResourceDependency(lambdaBAssociation);

    new cloudwatch.Alarm(this, "LambdaAErrorsAlarm", {
      metric: this.lambdaA.metricErrors({ period: Duration.minutes(5), statistic: "sum" }),
      threshold: 1,
      evaluationPeriods: 1,
      datapointsToAlarm: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      alarmDescription: "Lambda A has one or more errors in a 5-minute period."
    });

    new cloudwatch.Alarm(this, "LambdaBErrorsAlarm", {
      metric: this.lambdaB.metricErrors({ period: Duration.minutes(5), statistic: "sum" }),
      threshold: 1,
      evaluationPeriods: 1,
      datapointsToAlarm: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      alarmDescription: "Lambda B has one or more errors in a 5-minute period."
    });

    new cloudwatch.Alarm(this, "LambdaAHighDurationAlarm", {
      metric: this.lambdaA.metricDuration({ period: Duration.minutes(5), statistic: "p99" }),
      threshold: 5000,
      evaluationPeriods: 1,
      datapointsToAlarm: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      alarmDescription: "Lambda A p99 duration is approaching timeout."
    });

    new cloudwatch.Alarm(this, "LambdaBHighDurationAlarm", {
      metric: this.lambdaB.metricDuration({ period: Duration.minutes(5), statistic: "p99" }),
      threshold: 3000,
      evaluationPeriods: 1,
      datapointsToAlarm: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_OR_EQUAL_TO_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      alarmDescription: "Lambda B p99 duration is approaching timeout."
    });
  }
}
