/**
 * AI Context Builder v4.0
 * চালানোর নিয়ম:
 *   node index.js
 *   http://localhost:3737 খোলো (Chrome বা Edge)
 */
'use strict';
const http  = require('http');
const https = require('https');
const fs    = require('fs');
const path  = require('path');

const PORT = 3737;
const ROOT = path.resolve(__dirname, '../../');
const SELF = __dirname;

// ── .contextignore support ────────────────────────────────
const DEFAULT_IGNORE = [
  'node_modules','.next','.git','dist','build','.cache',
  'coverage','.turbo','.vercel','__pycache__','.nuxt','.svelte-kit',
  '.idea','.vscode','*.log','*.lock',
];

function loadIgnorePatterns() {
  const patterns = [...DEFAULT_IGNORE];
  try {
    const lines = fs.readFileSync(path.join(ROOT, '.contextignore'), 'utf8')
      .split('\n').map(l => l.trim()).filter(l => l && !l.startsWith('#'));
    patterns.push(...lines);
  } catch {}
  return new Set(patterns);
}

let IGNORE = loadIgnorePatterns();

// Re-watch .contextignore
try {
  fs.watch(path.join(ROOT, '.contextignore'), () => {
    IGNORE = loadIgnorePatterns();
    broadcast({ type: 'tree', tree: buildTree(ROOT) });
  });
} catch {}

// Watch .context-builder.json for project settings
let PROJECT_SETTINGS = {};
function loadProjectSettings() {
  try {
    PROJECT_SETTINGS = JSON.parse(
      fs.readFileSync(path.join(ROOT, '.context-builder.json'), 'utf8')
    );
  } catch { PROJECT_SETTINGS = {}; }
}
loadProjectSettings();
try {
  fs.watch(path.join(ROOT, '.context-builder.json'), () => {
    loadProjectSettings();
    broadcast({ type: 'settings', settings: PROJECT_SETTINGS });
  });
} catch {}

const CLIENTS     = new Set();
const MAX_PREVIEW = 512 * 1024;
const BINARY_EXT  = new Set([
  'png','jpg','jpeg','gif','webp','svg','ico',
  'woff','woff2','ttf','eot','otf','mp4','mp3',
  'wav','zip','tar','gz','pdf','exe','bin','dll','so',
]);

// ── Tree builder ──────────────────────────────────────────
function matchesIgnore(name) {
  for (const pat of IGNORE) {
    if (pat.includes('*')) {
      const re = new RegExp('^' + pat.replace(/\./g,'\\.').replace(/\*/g,'.*') + '$');
      if (re.test(name)) return true;
    } else if (pat === name) return true;
  }
  return false;
}

function buildTree(dir, depth) {
  depth = depth || 0;
  if (depth > 8) return null;
  const name = path.basename(dir) || '.';
  const rel  = path.relative(ROOT, dir) || '.';
  const node = { name, type: 'dir', path: rel, children: [] };
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
  catch { return node; }
  entries.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  for (const ent of entries) {
    if (ent.name.startsWith('.') || matchesIgnore(ent.name)) continue;
    const full = path.join(dir, ent.name);
    const r    = path.relative(ROOT, full);
    if (ent.isDirectory()) {
      const sub = buildTree(full, depth + 1);
      if (sub) node.children.push(sub);
    } else {
      let size = 0;
      try { size = fs.statSync(full).size; } catch {}
      node.children.push({ name: ent.name, type: 'file', path: r, size });
    }
  }
  return node;
}

// ── SSE broadcast ─────────────────────────────────────────
function broadcast(obj) {
  const msg = 'data: ' + JSON.stringify(obj) + '\n\n';
  CLIENTS.forEach(res => { try { res.write(msg); } catch {} });
}

// ── Dynamic directory watching ────────────────────────────
let debounceTimer;
const watchedDirs = new Set();

function watchDir(dir, depth) {
  depth = depth || 0;
  if (depth > 6 || watchedDirs.has(dir)) return;
  watchedDirs.add(dir);
  try {
    fs.watch(dir, { persistent: false }, (evt, filename) => {
      if (!filename) return;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        // Watch newly created subdirs
        try {
          const full = path.join(dir, filename);
          if (fs.existsSync(full) && fs.statSync(full).isDirectory())
            watchDir(full, depth + 1);
        } catch {}
        broadcast({ type: 'tree',   tree: buildTree(ROOT) });
        broadcast({ type: 'change', event: evt, file: filename });
      }, 350);
    });
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory() && !matchesIgnore(e.name) && !e.name.startsWith('.'))
        watchDir(path.join(dir, e.name), depth + 1);
    }
  } catch {}
}
watchDir(ROOT);

// ── Saved config (templates, history, env vars, etc.) ─────
const CONFIG_PATH = path.join(SELF, '.cb-config.json');
function loadConfig()      { try { return JSON.parse(fs.readFileSync(CONFIG_PATH,'utf8')); } catch { return {}; } }
function saveConfig(data)  { try { fs.writeFileSync(CONFIG_PATH, JSON.stringify(data,null,2)); } catch {} }

// ── HTTP server ───────────────────────────────────────────
const server = http.createServer((req, res) => {
  const urlObj   = new URL(req.url, 'http://localhost');
  const pathname = urlObj.pathname;

  res.setHeader('Access-Control-Allow-Origin',  '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }

  // ── SSE ──────────────────────────────────────────────────
  if (pathname === '/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection':   'keep-alive',
    });
    res.write('data: ' + JSON.stringify({ type: 'tree', tree: buildTree(ROOT) }) + '\n\n');
    CLIENTS.add(res);
    req.on('close', () => CLIENTS.delete(res));
    return;
  }

  // ── Project info ─────────────────────────────────────────
  if (pathname === '/api/info') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      root: ROOT,
      name: path.basename(ROOT),
      settings: PROJECT_SETTINGS,
    }));
    return;
  }

  // ── File content ─────────────────────────────────────────
  if (pathname === '/api/file') {
    const filePath = urlObj.searchParams.get('path') || '';
    if (!filePath) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'path required' }));
      return;
    }
    const abs = path.resolve(ROOT, filePath);
    const rel = path.relative(ROOT, abs);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Forbidden' }));
      return;
    }
    const ext = path.extname(filePath).slice(1).toLowerCase();
    if (BINARY_EXT.has(ext)) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ binary: true, path: filePath, ext }));
      return;
    }
    try {
      const stat = fs.statSync(abs);
      if (stat.size > MAX_PREVIEW) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ tooLarge: true, size: stat.size }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        content: fs.readFileSync(abs, 'utf8'),
        path: filePath,
        size: stat.size,
        ext,
      }));
    } catch (e) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: e.message }));
    }
    return;
  }

  // ── Config GET ───────────────────────────────────────────
  if (pathname === '/api/config' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(loadConfig()));
    return;
  }

  // ── Config POST (save) ───────────────────────────────────
  if (pathname === '/api/config' && req.method === 'POST') {
    let body = '';
    req.on('data', d => body += d);
    req.on('end', () => {
      try {
        saveConfig(JSON.parse(body));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  // ── Postman API Proxy ────────────────────────────────────
  // ── Postman API Proxy ────────────────────────────────────
  if (pathname === '/api/postman' && req.method === 'POST') {
    const jsonOk = () => !res.headersSent;
    const send = (obj) => {
      if (res.headersSent) return;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };

    let body = '';
    req.on('data', d => body += d);
    req.on('end', () => {
      let apiKey, endpoint;
      try {
        const p = JSON.parse(body);
        apiKey   = (p.apiKey   || '').trim();
        endpoint = (p.endpoint || '').trim();
      } catch (e) {
        return send({ error: 'Bad JSON body: ' + e.message });
      }

      if (!apiKey)   return send({ error: 'apiKey is required' });
      if (!endpoint) return send({ error: 'endpoint is required' });

      function doReq(targetUrl, hops) {
        let parsed;
        try { parsed = new URL(targetUrl); } catch(e) { return send({ error: 'Bad URL: ' + e.message }); }

        const opts = {
          hostname: parsed.hostname,
          port:     443,
          path:     parsed.pathname + (parsed.search || ''),
          method:   'GET',
          headers: {
            'X-Api-Key':  apiKey,
            'Accept':     'application/json',
            'User-Agent': 'AI-Context-Builder/4.1',
          },
          timeout: 20000,
        };

        const pr = https.request(opts, pRes => {
          // follow redirects
          if ([301,302,303,307,308].includes(pRes.statusCode) && pRes.headers.location && hops > 0) {
            pRes.resume();
            const next = pRes.headers.location.startsWith('http')
              ? pRes.headers.location
              : 'https://' + parsed.hostname + pRes.headers.location;
            return doReq(next, hops - 1);
          }

          const chunks = [];
          pRes.on('data', c => chunks.push(c));
          pRes.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            let bodyParsed;
            try   { bodyParsed = JSON.parse(raw); }
            catch { bodyParsed = { _raw: raw.slice(0, 300) }; }
            send({ status: pRes.statusCode, body: bodyParsed });
          });
          pRes.on('error', e => send({ error: 'Response error: ' + e.message }));
        });

        pr.on('error',   e  => send({ error: 'Network error: ' + e.message }));
        pr.on('timeout', () => { pr.destroy(); send({ error: 'Request timed out' }); });
        pr.end();
      }

      doReq('https://api.getpostman.com' + endpoint, 3);
    });
    return;
  }

  // ── GitHub API Proxy ─────────────────────────────────────
  if (pathname === '/api/github' && req.method === 'POST') {
    const sendG = (obj) => {
      if (res.headersSent) return;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    let body = '';
    req.on('data', d => body += d);
    req.on('end', () => {
      let token, endpoint;
      try {
        const p = JSON.parse(body);
        token    = (p.token    || '').trim();
        endpoint = (p.endpoint || '').trim();
      } catch(e) { return sendG({ error: 'Bad JSON: ' + e.message }); }
      if (!endpoint) return sendG({ error: 'endpoint required' });

      const opts = {
        hostname: 'api.github.com',
        port: 443,
        path: endpoint,
        method: 'GET',
        headers: {
          'Accept':               'application/vnd.github+json',
          'User-Agent':           'AI-Context-Builder/4.1',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(token ? { 'Authorization': 'Bearer ' + token } : {}),
        },
        timeout: 20000,
      };

      const pr = https.request(opts, pRes => {
        const chunks = [];
        pRes.on('data', c => chunks.push(c));
        pRes.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let parsed;
          try { parsed = JSON.parse(raw); } catch { parsed = { _raw: raw.slice(0, 400) }; }
          sendG({
            status: pRes.statusCode,
            body:   parsed,
            rateLimit: {
              remaining: pRes.headers['x-ratelimit-remaining'],
              limit:     pRes.headers['x-ratelimit-limit'],
              reset:     pRes.headers['x-ratelimit-reset'],
            },
          });
        });
        pRes.on('error', e => sendG({ error: 'Response error: ' + e.message }));
      });
      pr.on('error',   e  => sendG({ error: 'Network error: ' + e.message }));
      pr.on('timeout', () => { pr.destroy(); sendG({ error: 'Timeout (20s)' }); });
      pr.end();
    });
    return;
  }

  // ── GitHub Raw File Proxy (download_url fetch) ───────────
  if (pathname === '/api/github-raw' && req.method === 'POST') {
    const sendR = (obj) => {
      if (res.headersSent) return;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    };
    let body = '';
    req.on('data', d => body += d);
    req.on('end', () => {
      let token, url;
      try {
        const p = JSON.parse(body);
        token = (p.token || '').trim();
        url   = (p.url   || '').trim();
      } catch(e) { return sendR({ error: 'Bad JSON: ' + e.message }); }
      if (!url) return sendR({ error: 'url required' });

      let parsed;
      try { parsed = new URL(url); } catch(e) { return sendR({ error: 'Bad URL' }); }

      const opts = {
        hostname: parsed.hostname,
        port: 443,
        path: parsed.pathname + (parsed.search || ''),
        method: 'GET',
        headers: {
          'User-Agent': 'AI-Context-Builder/4.1',
          ...(token ? { 'Authorization': 'Bearer ' + token } : {}),
        },
        timeout: 30000,
      };

      const pr = https.request(opts, pRes => {
        const chunks = [];
        pRes.on('data', c => chunks.push(c));
        pRes.on('end', () => {
          if (pRes.statusCode >= 400) {
            return sendR({ error: 'HTTP ' + pRes.statusCode });
          }
          const content = Buffer.concat(chunks).toString('utf8');
          sendR({ ok: true, content });
        });
        pRes.on('error', e => sendR({ error: e.message }));
      });
      pr.on('error',   e  => sendR({ error: 'Network: ' + e.message }));
      pr.on('timeout', () => { pr.destroy(); sendR({ error: 'Timeout' }); });
      pr.end();
    });
    return;
  }

  // ── API Proxy (Response Tester) ──────────────────────────
  if (pathname === '/api/proxy' && req.method === 'POST') {
    let body = '';
    req.on('data', d => body += d);
    req.on('end', () => {
      try {
        const { url: targetUrl, method, headers, body: reqBody } = JSON.parse(body);
        const parsed  = new URL(targetUrl);
        const isHttps = parsed.protocol === 'https:';
        const mod     = isHttps ? https : http;
        const bodyBuf = reqBody ? Buffer.from(reqBody, 'utf8') : null;
        const hdrsOut = Object.assign({}, headers || {});
        if (bodyBuf) {
          // ensure Content-Length is set correctly
          hdrsOut['Content-Length'] = bodyBuf.length;
          if (!Object.keys(hdrsOut).some(k => k.toLowerCase() === 'content-type'))
            hdrsOut['Content-Type'] = 'application/json';
        }
        const opts    = {
          hostname: parsed.hostname,
          port:     parsed.port || (isHttps ? 443 : 80),
          path:     parsed.pathname + (parsed.search || ''),
          method:   (method || 'GET').toUpperCase(),
          headers:  hdrsOut,
          timeout:  15000,
        };
        const t0 = Date.now();
        const sendResp = (obj) => {
          if (res.headersSent) return;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(obj));
        };
        const pr = mod.request(opts, pRes => {
          const chunks = [];
          pRes.on('data', d => chunks.push(d));
          pRes.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf8');
            sendResp({ status: pRes.statusCode, headers: pRes.headers, body: raw, time: Date.now() - t0 });
          });
          pRes.on('error', e => sendResp({ error: e.message }));
        });
        pr.on('error',   e  => sendResp({ error: 'Network: ' + e.message }));
        pr.on('timeout', () => { pr.destroy(); sendResp({ error: 'Timeout (15s)' }); });
        if (bodyBuf) pr.write(bodyBuf);
        pr.end();
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }

  // ── Serve static assets (styles.css, ui.js) ──────────────
  const STATIC = { '/styles.css': 'text/css', '/ui.js': 'application/javascript' };
  if (STATIC[pathname]) {
    try {
      res.writeHead(200, { 'Content-Type': STATIC[pathname] + '; charset=utf-8' });
      res.end(fs.readFileSync(path.join(SELF, pathname.slice(1))));
    } catch {
      res.writeHead(404); res.end('Not found');
    }
    return;
  }

  // ── Serve ui.html ────────────────────────────────────────
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  try   { res.end(fs.readFileSync(path.join(SELF, 'ui.html'))); }
  catch { res.end('<h1>ui.html not found</h1>'); }
});

server.listen(PORT, () => {
  console.log('\n╔══════════════════════════════════════════════╗');
  console.log('║   ⚡  AI Context Builder  v4.1              ║');
  console.log('╠══════════════════════════════════════════════╣');
  console.log('║   URL  : http://localhost:' + PORT + '             ║');
  console.log('║   Root : ' + path.basename(ROOT).substring(0, 34).padEnd(34) + ' ║');
  console.log('╠══════════════════════════════════════════════╣');
  console.log('║   📁  Live watch + .contextignore: চালু     ║');
  console.log('║   🎙  Voice: Web Speech API (Chrome/Edge)   ║');
  console.log('║   🔧  Config API: /api/config               ║');
  console.log('║   🔗  Proxy API:  /api/proxy                ║');
  console.log('╚══════════════════════════════════════════════╝\n');
});

// ── Graceful shutdown ─────────────────────────────────────
function shutdown(sig) {
  console.log('\n[' + sig + '] Shutting down gracefully...');
  CLIENTS.forEach(res => { try { res.end(); } catch {} });
  server.close(() => { console.log('Server closed.'); process.exit(0); });
  setTimeout(() => process.exit(1), 3000);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT',  () => shutdown('SIGINT'));
