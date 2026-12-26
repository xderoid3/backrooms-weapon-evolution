/**
 * 后室：枪械进化 —— 云端玩家状态服务器（Cloudflare Worker + KV）
 * 免费额度：10 万次请求/天，无需信用卡，不是内网穿透。
 *
 * 部署后得到的地址形如：https://bwe-bans.<你的子域>.workers.dev
 * 接口：
 *   GET  /health                     → { ok:true, service, t }
 *   GET  /bans                       → { updated, players:{ id:{status,t} } }
 *   POST /admin/status  (X-Dev-Key)  → body { id, status }  status: normal|review|anomaly|banned
 *
 * 需要在 Worker 里配置两个东西：
 *   KV 命名空间绑定 变量名 = BANS
 *   环境变量(Secret) DEV_KEY = 你自己定的开发者密钥
 */
export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'content-type,x-dev-key',
      'Access-Control-Max-Age': '86400',
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const json = (o, s = 200) =>
      new Response(JSON.stringify(o), {
        status: s,
        headers: {
          ...cors,
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
        },
      });

    const KV_KEY = 'bans';
    const read = async () => {
      const d = await env.BANS.get(KV_KEY, 'json');
      if (!d || typeof d !== 'object') return { updated: 0, players: {} };
      if (!d.players || typeof d.players !== 'object') d.players = {};
      return d;
    };

    const path = new URL(req.url).pathname.replace(/\/+$/, '');
    const OK_STATUS = ['normal', 'review', 'anomaly', 'banned'];

    if (path === '' || path === '/health') {
      return json({ ok: true, service: 'bwe-bans', t: Date.now() });
    }

    if (path === '/bans' || path === '/list') {
      return json(await read());
    }

    if (path === '/admin/status' && req.method === 'POST') {
      const key = req.headers.get('x-dev-key') || '';
      if (!env.DEV_KEY || key !== env.DEV_KEY) return json({ ok: false, error: '密钥不对' }, 401);
      let body = null;
      try { body = await req.json(); } catch (e) { return json({ ok: false, error: 'JSON 解析失败' }, 400); }
      const id = String((body && body.id) || '').trim();
      const status = String((body && body.status) || '');
      if (!/^[A-Za-z0-9_-]{3,24}$/.test(id)) return json({ ok: false, error: '玩家ID格式不对' }, 400);
      if (!OK_STATUS.includes(status)) return json({ ok: false, error: '状态不合法' }, 400);

      const data = await read();
      if (status === 'normal') delete data.players[id];
      else data.players[id] = { status, t: Date.now() };
      data.updated = Date.now();
      await env.BANS.put(KV_KEY, JSON.stringify(data));
      return json({ ok: true, updated: data.updated, players: data.players });
    }

    return json({ ok: false, error: 'not found' }, 404);
  },
};