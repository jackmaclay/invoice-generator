'use strict';
const { TOOLS, callTool } = require('./cli');

// A small MCP server over stdio (newline-delimited JSON-RPC) exposing the same tools as the command line.
// stdout carries protocol messages only.
function serve(ctx, { input = process.stdin, output = process.stdout } = {}) {
  const send = (msg) => output.write(`${JSON.stringify(msg)}\n`);
  const tools = TOOLS.map((t) => ({
    name: `invoice_${t.name}`,
    description: t.description,
    inputSchema: { type: 'object', properties: t.props, required: t.required || [] },
    annotations: { destructiveHint: !!t.confirm, readOnlyHint: !t.confirm && /^(doctor|next|list|show|email|clients_list|expenses_list|recurring_list|summary)$/.test(t.name) },
  }));

  async function handle(msg) {
    const { id, method, params } = msg;
    const reply = (result) => { if (id !== undefined) send({ jsonrpc: '2.0', id, result }); };
    const error = (code, message) => { if (id !== undefined) send({ jsonrpc: '2.0', id, error: { code, message } }); };
    if (method === 'initialize') {
      return reply({ protocolVersion: (params && params.protocolVersion) || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'invoice', version: ctx.version || '0' } });
    }
    if (method === 'ping') return reply({});
    if (method === 'tools/list') return reply({ tools });
    if (method === 'tools/call') {
      const name = String(params && params.name || '').replace(/^invoice_/, '');
      try {
        const data = await callTool(name, (params && params.arguments) || {}, ctx);
        return reply({ content: [{ type: 'text', text: JSON.stringify({ ok: true, ...data }, null, 2) }] });
      } catch (e) {
        return reply({ isError: true, content: [{ type: 'text', text: JSON.stringify({ ok: false, error: e.message }) }] });
      }
    }
    if (method && method.startsWith('notifications/')) return undefined;
    return error(-32601, `Method not found: ${method}`);
  }

  return new Promise((resolve) => {
    let buffer = '';
    let chain = Promise.resolve();
    input.setEncoding('utf8');
    input.on('data', (chunk) => {
      buffer += chunk;
      let i;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, i).trim();
        buffer = buffer.slice(i + 1);
        if (!line) continue;
        let msg;
        try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
        chain = chain.then(() => handle(msg));
      }
    });
    input.on('end', () => chain.then(resolve));
  });
}

module.exports = { serve };
