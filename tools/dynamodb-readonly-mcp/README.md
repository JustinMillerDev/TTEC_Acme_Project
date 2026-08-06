# DynamoDB Read-Only MCP

Read-only MCP server for DynamoDB with explicit safety controls:

- table allowlist (`DDB_TABLE_ALLOWLIST`)
- optional region allowlist (`DDB_REGION_ALLOWLIST`)
- capped reads (`DDB_MAX_LIMIT`)
- no write tools are exposed

## Exposed tools

- `list_tables`
- `describe_table`
- `get_item`
- `query_items`

## Setup

1. `cd tools/dynamodb-readonly-mcp`
2. `npm install`
3. copy `.env.example` to `.env` and edit values
4. run local dev server: `npm run dev`
5. or build/start: `npm run build && npm start`

The server auto-loads `.env` via `dotenv`, so reviewers only need to copy `.env` and run.

## Example MCP client configuration

Use stdio transport and launch `npm run dev` from this folder.

## Notes

- `query_items.expressionAttributeValues` and `get_item.key` accept plain JSON and are marshalled to DynamoDB AttributeValues internally.
- `query_items.nextToken` is base64-encoded `LastEvaluatedKey`.
