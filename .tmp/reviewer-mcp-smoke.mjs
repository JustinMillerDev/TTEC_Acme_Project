import { spawn } from 'node:child_process';

const serverPath = 'c:/develop/Projects/TTEC/tools/dynamodb-readonly-mcp/dist/index.js';

const child = spawn(process.execPath, [serverPath], {
  stdio: ['pipe', 'pipe', 'pipe'],
  env: {
    ...process.env,
    DDB_TABLE_ALLOWLIST: 'VanityResults',
    AWS_REGION: 'us-west-2',
    DDB_REGION_ALLOWLIST: 'us-west-2',
    DDB_MAX_LIMIT: '50'
  }
});

let buffer = '';
let nextId = 1;
const pending = new Map();

function writeMessage(msg) {
  child.stdin.write(JSON.stringify(msg) + '\n');
}

function request(method, params = {}) {
  const id = nextId++;
  const payload = { jsonrpc: '2.0', id, method, params };
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, method });
    writeMessage(payload);
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        reject(new Error(`Timeout waiting for ${method}`));
      }
    }, 15000);
  });
}

function notify(method, params = {}) {
  writeMessage({ jsonrpc: '2.0', method, params });
}

function handleMessage(msg) {
  if (msg.id && pending.has(msg.id)) {
    const p = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) {
      p.reject(new Error(JSON.stringify(msg.error)));
    } else {
      p.resolve(msg.result);
    }
  }
}

child.stdout.on('data', (chunk) => {
  buffer += chunk.toString('utf8');
  while (true) {
    const newlineIndex = buffer.indexOf('\n');
    if (newlineIndex === -1) {
      break;
    }

    const line = buffer.slice(0, newlineIndex).replace(/\r$/, '');
    buffer = buffer.slice(newlineIndex + 1);

    if (!line.trim()) {
      continue;
    }

    try {
      const msg = JSON.parse(line);
      handleMessage(msg);
    } catch (error) {
      console.error('Failed to parse MCP message line:', line);
    }
  }
});

child.stderr.on('data', (d) => {
  const text = d.toString('utf8').trim();
  if (text) {
    console.error('[mcp-stderr]', text);
  }
});

async function run() {
  const checks = [];
  try {
    const init = await request('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'reviewer-smoke', version: '0.1.0' }
    });
    checks.push({ check: 'initialize', pass: Boolean(init?.serverInfo?.name) });

    notify('notifications/initialized', {});

    const tools = await request('tools/list', {});
    const toolNames = (tools?.tools ?? []).map((t) => t.name).sort();
    checks.push({
      check: 'tools/list contains expected',
      pass: ['describe_table', 'get_item', 'list_tables', 'query_items'].every((n) => toolNames.includes(n)),
      details: toolNames
    });

    const listTables = await request('tools/call', {
      name: 'list_tables',
      arguments: {}
    });
    const listText = listTables?.content?.[0]?.text ?? '';
    checks.push({ check: 'list_tables returns VanityResults', pass: listText.includes('VanityResults') });

    const describeAllowed = await request('tools/call', {
      name: 'describe_table',
      arguments: { tableName: 'VanityResults' }
    });
    const allowedText = describeAllowed?.content?.[0]?.text ?? '';
    checks.push({ check: 'describe_table allowlisted table', pass: allowedText.includes('VanityResults') });

    const describeDenied = await request('tools/call', {
      name: 'describe_table',
      arguments: { tableName: 'NotAllowedTable' }
    });
    const deniedText = describeDenied?.content?.[0]?.text ?? '';
    checks.push({
      check: 'describe_table denies non-allowlisted table',
      pass: describeDenied?.isError === true && deniedText.includes('not in allowlist')
    });

    console.log(JSON.stringify({ ok: checks.every((c) => c.pass), checks }, null, 2));
  } catch (error) {
    console.error(JSON.stringify({ ok: false, error: String(error), checks }, null, 2));
    process.exitCode = 1;
  } finally {
    child.kill();
  }
}

run();
