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
const cdk = __importStar(require("aws-cdk-lib"));
const contact_center_stack_1 = require("../stacks/contact-center-stack");
const defaults_1 = require("../stacks/shared/defaults");
const app = new cdk.App();
const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = process.env.CDK_DEFAULT_REGION;
const connectInstanceArn = process.env.CONNECT_INSTANCE_ARN ?? defaults_1.DEFAULT_CONNECT_INSTANCE_ARN;
const connectInstanceId = process.env.CONNECT_INSTANCE_ID ?? defaults_1.DEFAULT_CONNECT_INSTANCE_ID;
function assertValidConnectConfiguration(instanceArn, instanceId) {
    const arnPattern = /^arn:aws:connect:[a-z0-9-]+:\d{12}:instance\/[0-9a-f-]{36}$/;
    const idPattern = /^[0-9a-f-]{36}$/;
    if (instanceArn === defaults_1.DEFAULT_CONNECT_INSTANCE_ARN || instanceId === defaults_1.DEFAULT_CONNECT_INSTANCE_ID) {
        throw new Error("Set CONNECT_INSTANCE_ARN and CONNECT_INSTANCE_ID to real values before synth/deploy.");
    }
    if (!arnPattern.test(instanceArn)) {
        throw new Error("CONNECT_INSTANCE_ARN is invalid. Expected an Amazon Connect instance ARN.");
    }
    if (!idPattern.test(instanceId)) {
        throw new Error("CONNECT_INSTANCE_ID is invalid. Expected a UUID-style instance ID.");
    }
}
assertValidConnectConfiguration(connectInstanceArn, connectInstanceId);
new contact_center_stack_1.ContactCenterStack(app, "ContactCenterStack", {
    env: {
        account,
        region
    },
    apiBaseUrl: process.env.API_BASE_URL ?? defaults_1.DEFAULT_ACCOUNT_API_BASE_URL,
    connectInstanceArn,
    connectInstanceId
});
