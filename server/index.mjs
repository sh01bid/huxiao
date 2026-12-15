import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DATA_FILE = process.env.DATA_FILE
  ? path.resolve(process.env.DATA_FILE)
  : path.join(ROOT_DIR, 'data', 'state.json');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_PIN = (process.env.ADMIN_PIN || '').trim();
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB safety limit

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

let cachedState = null;
let loadedFromDisk = false;

async function ensureStateLoaded() {
  if (loadedFromDisk) return cachedState;
  loadedFromDisk = true;
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf-8');
    cachedState = JSON.parse(raw);
  } catch {
    cachedState = null;
  }
  return cachedState;
}

async function persistState(nextState) {
  cachedState = nextState;
  const dir = path.dirname(DATA_FILE);
  await fs.mkdir(dir, { recursive: true });
  const tmpFile = `${DATA_FILE}.tmp.${Date.now()}`;
  await fs.writeFile(tmpFile, JSON.stringify(nextState, null, 2), 'utf-8');
  await fs.rename(tmpFile, DATA_FILE);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf-8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

async function serveStatic(req, res, pathname) {
  let relPath = pathname === '/' ? '/index.html' : pathname;
  try {
    relPath = decodeURIComponent(relPath);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  let filePath = path.join(DIST_DIR, safePath);

  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const content = await fs.readFile(filePath);
    const cacheHeader =
      ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable';
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': cacheHeader,
    });
    res.end(content);
  } catch {
    // SPA fallback to index.html
    try {
      const indexHtml = await fs.readFile(path.join(DIST_DIR, 'index.html'));
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(indexHtml);
    } catch {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Frontend dist/ not built yet. Run "npm run build" first.');
    }
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;

  // API Routes
  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      requiresPin: Boolean(ADMIN_PIN),
      serverTime: new Date().toISOString(),
    });
  }

  if (pathname === '/api/state' && req.method === 'GET') {
    const state = await ensureStateLoaded();
    return sendJson(res, 200, { state });
  }

  if (pathname === '/api/state' && req.method === 'PUT') {
    if (ADMIN_PIN) {
      const provided = String(req.headers['x-admin-pin'] || '').trim();
      if (provided !== ADMIN_PIN) {
        return sendJson(res, 401, { error: '家委管理口令不正确，无法写入云端排班' });
      }
    }
    try {
      const body = await readJsonBody(req);
      if (!body?.state || !Array.isArray(body.state.rounds)) {
        return sendJson(res, 400, { error: '排班数据格式无效' });
      }
      if (Array.isArray(body.state.students)) {
        body.state.students = body.state.students.map((s) => {
          if (!s || typeof s !== 'object') return s;
          const { name: _removedName, ...rest } = s;
          return rest;
        });
      }
      await persistState(body.state);
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      const code = err?.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
      return sendJson(res, code, { error: '请求体解析失败' });
    }
  }

  if (pathname === '/api/requests' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const reqItem = body?.request;
      if (!reqItem || typeof reqItem.fromStudentId !== 'number') {
        return sendJson(res, 400, { error: '调换申请格式无效' });
      }
      const state = await ensureStateLoaded();
      if (!state) {
        return sendJson(res, 409, { error: '家委尚未初始化云端排班数据' });
      }
      const next = {
        ...state,
        swapRequests: [
          { ...reqItem, status: 'pending', createdAt: new Date().toISOString() },
          ...(Array.isArray(state.swapRequests) ? state.swapRequests : []),
        ].slice(0, 100),
      };
      await persistState(next);
      return sendJson(res, 200, { ok: true });
    } catch {
      return sendJson(res, 400, { error: '提交调换申请失败' });
    }
  }

  if (pathname.startsWith('/api/')) {
    return sendJson(res, 404, { error: 'Not Found' });
  }

  return serveStatic(req, res, pathname);
});

server.listen(PORT, HOST, () => {
  console.log(
    `[school-guard-scheduler] running at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`
  );
  console.log(`[school-guard-scheduler] data file: ${DATA_FILE}`);
  console.log(
    `[school-guard-scheduler] admin PIN protection: ${ADMIN_PIN ? 'ENABLED' : 'OFF'}`
  );
});
