import {
  DescribeTableCommand,
  DynamoDBClient,
  GetItemCommand,
  QueryCommand,
  type QueryCommandInput
} from "@aws-sdk/client-dynamodb";
import { marshall, unmarshall } from "@aws-sdk/util-dynamodb";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult
} from "@modelcontextprotocol/sdk/types.js";
import { config as loadDotenv } from "dotenv";

loadDotenv();

type JsonObject = Record<string, unknown>;

function parseCsv(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

const region = process.env.AWS_REGION ?? "us-west-2";
const tableAllowlist = new Set(parseCsv(process.env.DDB_TABLE_ALLOWLIST));
const regionAllowlist = parseCsv(process.env.DDB_REGION_ALLOWLIST);
const maxLimit = clamp(Number(process.env.DDB_MAX_LIMIT ?? "50"), 1, 100);

if (tableAllowlist.size === 0) {
  throw new Error("DDB_TABLE_ALLOWLIST is required and must contain at least one table name.");
}

if (regionAllowlist.length > 0 && !regionAllowlist.includes(region)) {
  throw new Error(`AWS_REGION '${region}' is not in DDB_REGION_ALLOWLIST.`);
}

const ddb = new DynamoDBClient({ region });

function ensureAllowedTable(tableName: unknown): string {
  if (typeof tableName !== "string" || tableName.trim().length === 0) {
    throw new Error("tableName is required and must be a non-empty string.");
  }

  const normalized = tableName.trim();
  if (!tableAllowlist.has(normalized)) {
    throw new Error(`Table '${normalized}' is not in allowlist.`);
  }

  return normalized;
}

function parseNextToken(nextToken: unknown): Record<string, unknown> | undefined {
  if (nextToken === undefined || nextToken === null || nextToken === "") {
    return undefined;
  }

  if (typeof nextToken !== "string") {
    throw new Error("nextToken must be a string.");
  }

  try {
    const decoded = Buffer.from(nextToken, "base64").toString("utf8");
    return JSON.parse(decoded) as Record<string, unknown>;
  } catch {
    throw new Error("nextToken is not valid base64 JSON.");
  }
}

function createNextToken(value: unknown): string | undefined {
  if (!value) return undefined;
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64");
}

function ok(data: unknown): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(data, null, 2)
      }
    ]
  };
}

function fail(message: string): CallToolResult {
  return {
    isError: true,
    content: [
      {
        type: "text",
        text: JSON.stringify({ error: message }, null, 2)
      }
    ]
  };
}

function asObject(value: unknown, fieldName: string): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${fieldName} must be an object.`);
  }
  return value as JsonObject;
}

const server = new Server(
  {
    name: "dynamodb-readonly-mcp",
    version: "0.1.0"
  },
  {
    capabilities: {
      tools: {}
    }
  }
);

server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "list_tables",
        description: "List allowlisted DynamoDB tables.",
        inputSchema: {
          type: "object",
          properties: {
            prefix: {
              type: "string",
              description: "Optional table name prefix filter."
            }
          }
        }
      },
      {
        name: "describe_table",
        description: "Describe one allowlisted DynamoDB table.",
        inputSchema: {
          type: "object",
          properties: {
            tableName: { type: "string" }
          },
          required: ["tableName"]
        }
      },
      {
        name: "get_item",
        description: "Read a single item by key from an allowlisted table.",
        inputSchema: {
          type: "object",
          properties: {
            tableName: { type: "string" },
            key: { type: "object" },
            consistentRead: { type: "boolean" },
            projectionExpression: { type: "string" },
            expressionAttributeNames: { type: "object" }
          },
          required: ["tableName", "key"]
        }
      },
      {
        name: "query_items",
        description: "Query items from an allowlisted table with capped page size.",
        inputSchema: {
          type: "object",
          properties: {
            tableName: { type: "string" },
            indexName: { type: "string" },
            keyConditionExpression: { type: "string" },
            filterExpression: { type: "string" },
            expressionAttributeValues: { type: "object" },
            expressionAttributeNames: { type: "object" },
            projectionExpression: { type: "string" },
            consistentRead: { type: "boolean" },
            scanIndexForward: { type: "boolean" },
            limit: { type: "number" },
            nextToken: { type: "string" }
          },
          required: ["tableName", "keyConditionExpression", "expressionAttributeValues"]
        }
      }
    ]
  };
});

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  try {
    const { name, arguments: argsRaw } = request.params;
    const args = (argsRaw ?? {}) as Record<string, unknown>;

    if (name === "list_tables") {
      const prefix = typeof args.prefix === "string" ? args.prefix : "";
      const tables = [...tableAllowlist].filter((table) => table.startsWith(prefix));
      return ok({ region, tables, count: tables.length });
    }

    if (name === "describe_table") {
      const tableName = ensureAllowedTable(args.tableName);
      const result = await ddb.send(new DescribeTableCommand({ TableName: tableName }));

      const summary = {
        tableName: result.Table?.TableName,
        tableStatus: result.Table?.TableStatus,
        tableArn: result.Table?.TableArn,
        itemCount: result.Table?.ItemCount,
        tableSizeBytes: result.Table?.TableSizeBytes,
        keySchema: result.Table?.KeySchema,
        attributeDefinitions: result.Table?.AttributeDefinitions,
        globalSecondaryIndexes: result.Table?.GlobalSecondaryIndexes?.map((gsi) => ({
          indexName: gsi.IndexName,
          keySchema: gsi.KeySchema,
          projection: gsi.Projection,
          indexStatus: gsi.IndexStatus
        }))
      };

      return ok(summary);
    }

    if (name === "get_item") {
      const tableName = ensureAllowedTable(args.tableName);
      const key = marshall(asObject(args.key, "key"), { removeUndefinedValues: true });

      const result = await ddb.send(
        new GetItemCommand({
          TableName: tableName,
          Key: key,
          ConsistentRead: args.consistentRead === true,
          ProjectionExpression:
            typeof args.projectionExpression === "string" ? args.projectionExpression : undefined,
          ExpressionAttributeNames:
            args.expressionAttributeNames !== undefined
              ? (asObject(args.expressionAttributeNames, "expressionAttributeNames") as Record<string, string>)
              : undefined
        })
      );

      return ok({
        tableName,
        item: result.Item ? unmarshall(result.Item) : null,
        found: Boolean(result.Item)
      });
    }

    if (name === "query_items") {
      const tableName = ensureAllowedTable(args.tableName);

      if (typeof args.keyConditionExpression !== "string" || args.keyConditionExpression.trim().length === 0) {
        throw new Error("keyConditionExpression is required.");
      }

      const expressionAttributeValuesObj = asObject(
        args.expressionAttributeValues,
        "expressionAttributeValues"
      );

      const input: QueryCommandInput = {
        TableName: tableName,
        IndexName: typeof args.indexName === "string" ? args.indexName : undefined,
        KeyConditionExpression: args.keyConditionExpression,
        FilterExpression: typeof args.filterExpression === "string" ? args.filterExpression : undefined,
        ExpressionAttributeValues: marshall(expressionAttributeValuesObj, { removeUndefinedValues: true }),
        ExpressionAttributeNames:
          args.expressionAttributeNames !== undefined
            ? (asObject(args.expressionAttributeNames, "expressionAttributeNames") as Record<string, string>)
            : undefined,
        ProjectionExpression:
          typeof args.projectionExpression === "string" ? args.projectionExpression : undefined,
        ConsistentRead: args.consistentRead === true,
        ScanIndexForward: args.scanIndexForward !== false,
        Limit: clamp(typeof args.limit === "number" ? Math.floor(args.limit) : maxLimit, 1, maxLimit),
        ExclusiveStartKey: parseNextToken(args.nextToken) as QueryCommandInput["ExclusiveStartKey"]
      };

      const result = await ddb.send(new QueryCommand(input));

      return ok({
        tableName,
        count: result.Count ?? 0,
        scannedCount: result.ScannedCount ?? 0,
        items: (result.Items ?? []).map((item) => unmarshall(item)),
        nextToken: createNextToken(result.LastEvaluatedKey)
      });
    }

    return fail(`Unknown tool: ${name}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return fail(message);
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
