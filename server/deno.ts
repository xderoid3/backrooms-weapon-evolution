/**
 * 后室：枪械进化 —— 云端玩家状态服务器（Deno Deploy 版，含 Deno KV）
 * 免费、无需信用卡、不是内网穿透。部署后地址形如 https://bwe-bans.deno.dev
 *
 * 接口与 Cloudflare 版完全一致：
 *   GET  /health
 *   GET  /bans
 *   POST /admin/status   (header: x-dev-key)
 *
 * 环境变量：DEV_KEY（在 Deno Deploy 项目设置里填，自己定）
 */
const OK_STATUS = ['normal', 'review', 'anomaly', 'banned'];
const kv = await Deno.openKv();

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'content-type,x-dev-key',
  'Access-Control-Max-Age': '86400',
};

const json = (o: unknown, s = 200) =>
  new Response(JSON.stringify(o), {
    status: s,
    headers: { ...cors, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

async function read() {
  const r = await kv.get<{ updated: number; players: Record<string, any> }>(['bans']);
  const d = r.value || { updated: 0, players: {} };
  if (!d.players || typeof d.players !== 'object') d.players = {};
  return d;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const path = new URL(req.url).pathname.replace(/\/+$/, '');

  if (path === '' || path === '/health') return json({ ok: true, service: 'bwe-bans', t: Date.now() });
  if (path === '/bans' || path === '/list') return json(await read());

  if (path === '/admin/status' && req.method === 'POST') {
    const devKey = Deno.env.get('DEV_KEY') || '';
    if (!devKey || req.headers.get('x-dev-key') !== devKey) return json({ ok: false, error: '密钥不对' }, 401);
    let body: any = null;
    try { body = await req.json(); } catch { return json({ ok: false, error: 'JSON 解析失败' }, 400); }
    const id = String(body?.id || '').trim();
    const status = String(body?.status || '');
    if (!/^[A-Za-z0-9_-]{3,24}$/.test(id)) return json({ ok: false, error: '玩家ID格式不对' }, 400);
    if (!OK_STATUS.includes(status)) return json({ ok: false, error: '状态不合法' }, 400);
    const d = await read();
    if (status === 'normal') delete d.players[id];
    else d.players[id] = { status, t: Date.now() };
    d.updated = Date.now();
    await kv.set(['bans'], d);
    return json({ ok: true, updated: d.updated, players: d.players });
  }

  return json({ ok: false, error: 'not found' }, 404);
});