/**
 * 后室：枪械进化 —— 云端玩家状态服务器（Node.js 通用版）
 * 任何能跑 Node 的地方都能用（本机、Render、Railway、Fly、自己的服务器…）
 * 接口与 worker.js / deno.ts 完全一致。
 *
 * 启动：  DEV_KEY=你的密钥 node server/local-server.js
 * 默认端口 8787，可用 PORT 覆盖。数据存同目录 bans.json。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 8787;
const DEV_KEY = process.env.DEV_KEY || '';
const DATA = path.join(__dirname, 'bans.json');
const OK_STATUS = ['normal', 'review', 'anomaly', 'banned'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'content-type,x-dev-key',
  'Access-Control-Max-Age': '86400',
};

function read() {
  try {
    const d = JSON.parse(fs.readFileSync(DATA, 'utf8'));
    if (!d.players || typeof d.players !== 'object') d.players = {};
    return d;
  } catch (e) {
    return { updated: 0, players: {} };
  }
}

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); res.end(); return; }
  const pathname = (req.url || '/').split('?')[0].replace(/\/+$/, '');

  if (pathname === '' || pathname === '/health') return send(res, 200, { ok: true, service: 'bwe-bans', t: Date.now() });
  if (pathname === '/bans' || pathname === '/list') return send(res, 200, read());

  if (pathname === '/admin/status' && req.method === 'POST') {
    if (!DEV_KEY || req.headers['x-dev-key'] !== DEV_KEY) return send(res, 401, { ok: false, error: '密钥不对' });
    let raw = '';
    req.on('data', c => { raw += c; if (raw.length > 1e6) req.destroy(); });
    req.on('end', () => {
      let body;
      try { body = JSON.parse(raw || '{}'); } catch (e) { return send(res, 400, { ok: false, error: 'JSON 解析失败' }); }
      const id = String(body.id || '').trim();
      const status = String(body.status || '');
      if (!/^[A-Za-z0-9_-]{3,24}$/.test(id)) return send(res, 400, { ok: false, error: '玩家ID格式不对' });
      if (!OK_STATUS.includes(status)) return send(res, 400, { ok: false, error: '状态不合法' });
      const d = read();
      if (status === 'normal') delete d.players[id];
      else d.players[id] = { status, t: Date.now() };
      d.updated = Date.now();
      fs.writeFileSync(DATA, JSON.stringify(d, null, 2) + '\n');
      send(res, 200, { ok: true, updated: d.updated, players: d.players });
    });
    return;
  }

  send(res, 404, { ok: false, error: 'not found' });
}).listen(PORT, () => console.log('bwe-bans server on http://127.0.0.1:' + PORT));