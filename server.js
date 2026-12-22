const http = require('http');
const { URL } = require('url');

const PORT = process.env.PORT || 10000;
const ALLOW = ['embed.vidrift.net','vidrift.net','vidfast.vc','saltmeadow.link','hakunayamata.com','okcdn.ru','ok.ru'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

function allowed(h){ h=String(h||'').toLowerCase(); return ALLOW.some(a=> h===a || h.endsWith('.'+a)); }

http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname === '/' || u.pathname === '/health') { res.writeHead(200,{'content-type':'application/json'}); return res.end('{"ok":true}'); }
  if (u.pathname !== '/p') { res.writeHead(404); return res.end('not found'); }
  const target = u.searchParams.get('u');
  if (!target) { res.writeHead(400); return res.end('missing u'); }
  let t;
  try { t = new URL(target); } catch(e){ res.writeHead(400); return res.end('bad u'); }
  if (t.protocol !== 'https:' || !allowed(t.hostname)) { res.writeHead(403); return res.end('host not allowed: '+t.hostname); }
  const ref = u.searchParams.get('ref') || 'https://embed.vidrift.net/';
  let origin = 'https://embed.vidrift.net';
  try { origin = new URL(ref).origin; } catch(e){}
  try {
    const isDoc = !/\.(m3u8|mpd|m4s|ts|mp4|key|png|jpg)(\?|$)/i.test(t.pathname) && !/\/api\//.test(t.pathname);
    const hdrs = {
      'User-Agent': UA,
      'Accept': isDoc ? 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8' : '*/*',
      'Accept-Language': 'ar-EG,ar;q=0.9,en-US;q=0.8,en;q=0.7',
      'Accept-Encoding': 'gzip, deflate, br',
      'sec-ch-ua': '"Chromium";v="131", "Not_A Brand";v="24", "Google Chrome";v="131"',
      'sec-ch-ua-mobile': '?0',
      'sec-ch-ua-platform': '"Windows"',
      'Upgrade-Insecure-Requests': '1',
      'Sec-Fetch-Dest': isDoc ? 'document' : 'empty',
      'Sec-Fetch-Mode': isDoc ? 'navigate' : 'cors',
      'Sec-Fetch-Site': 'none',
      'Sec-Fetch-User': isDoc ? '?1' : undefined,
      'Referer': ref,
      'Origin': origin
    };
    for (const k of Object.keys(hdrs)) if (hdrs[k] === undefined) delete hdrs[k];
    const r = await fetch(t.toString(), { headers: hdrs, redirect:'follow' });
    const ct = r.headers.get('content-type') || 'application/octet-stream';
    const buf = Buffer.from(await r.arrayBuffer());
    const isPlaylist = /mpegurl|vnd\.apple/i.test(ct) || buf.slice(0,7).toString() === '#EXTM3U';
    res.writeHead(r.status, { 'content-type': isPlaylist ? 'application/vnd.apple.mpegurl' : ct, 'access-control-allow-origin':'*', 'cache-control': r.ok ? 'public, max-age=60' : 'no-store' });
    if (isPlaylist) {
      const host = req.headers['x-forwarded-host'] || req.headers.host || ('localhost:' + PORT);
      const proto = (req.headers['x-forwarded-proto'] || 'https');
      const self = (process.env.PROXY_SELF || (proto + '://' + host)) + '/p?u=';
      const isPl = (u) => /\.m3u8|\.mpd(\?|$)/i.test(u);
      let s = buf.toString('utf8');
      s = s.replace(/URI="([^"]+)"/g, (m,p)=>{
        try { const a = new URL(p,t).toString(); return 'URI="' + (isPl(a) ? self + encodeURIComponent(a) : a) + '"'; } catch(e){ return m; }
      });
      s = s.split('\n').map(line=>{
        const x = line.trim();
        if (!x || x.startsWith('#')) return line;
        try { const a = new URL(x,t).toString(); return isPl(a) ? self + encodeURIComponent(a) : a; } catch(e){ return line; }
      }).join('\n');
      return res.end(s);
    }
    res.end(buf);
  } catch(e) {
    res.writeHead(502, {'content-type':'application/json','access-control-allow-origin':'*'});
    res.end(JSON.stringify({ error:'upstream failed', detail:String(e && e.message || e) }));
  }
}).listen(PORT, () => console.log('listening on '+PORT));
