"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.ContactCenterStack = void 0;
const path = __importStar(require("path"));
const aws_cdk_lib_1 = require("aws-cdk-lib");
const aws_lambda_1 = require("aws-cdk-lib/aws-lambda");
const aws_lambda_nodejs_1 = require("aws-cdk-lib/aws-lambda-nodejs");
const aws_dynamodb_1 = require("aws-cdk-lib/aws-dynamodb");
class ContactCenterStack extends aws_cdk_lib_1.Stack {
    lambdaA;
    lambdaB;
    vanityResultsTable;
    constructor(scope, id, props) {
        super(scope, id, props);
        this.vanityResultsTable = new aws_dynamodb_1.Table(this, "VanityResults", {
            partitionKey: {
                name: "sourcePhoneNumber",
                type: aws_dynamodb_1.AttributeType.STRING
            },
            sortKey: {
                name: "generatedAt",
                type: aws_dynamodb_1.AttributeType.STRING
            },
            billingMode: aws_dynamodb_1.BillingMode.PAY_PER_REQUEST,
            timeToLiveAttribute: "ttl",
            removalPolicy: aws_cdk_lib_1.RemovalPolicy.DESTROY
        });
        this.lambdaA = new aws_lambda_nodejs_1.NodejsFunction(this, "LambdaAAccountLookup", {
            runtime: aws_lambda_1.Runtime.NODEJS_24_X,
            entry: path.join(__dirname, "lambda-A", "src", "handler.ts"),
            handler: "handler",
            timeout: aws_cdk_lib_1.Duration.seconds(6),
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
        this.lambdaB = new aws_lambda_nodejs_1.NodejsFunction(this, "LambdaBVanityGenerator", {
            runtime: aws_lambda_1.Runtime.NODEJS_24_X,
            entry: path.join(__dirname, "lambda-B", "src", "handler.ts"),
            handler: "handler",
            timeout: aws_cdk_lib_1.Duration.seconds(4),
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
exports.ContactCenterStack = ContactCenterStack;
