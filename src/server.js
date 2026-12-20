import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SessionStore,
  handleAlexaRequest,
  handleGenericUtterance,
  handleGoogleRequest,
} from './webhook.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const MAX_BODY_BYTES = 64 * 1024;

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

const PUBLIC_FILES = new Set([
  '/index.html',
  '/styles.css',
  '/src/app.js',
  '/src/audio.js',
  '/src/constants.js',
  '/src/dialog.js',
  '/src/parser.js',
  '/skill/alexa-interaction-model.json',
  '/skill/google-actions-schema.json',
  '/docs/voice-ready.png',
]);

async function serveStatic(reqPath, rootDir, res) {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath;
  if (!PUBLIC_FILES.has(cleanPath)) {
    sendJson(res, 404, { error: 'Not found' });
    return;
  }
  const resolved = path.resolve(rootDir, `.${cleanPath}`);
  if (!resolved.startsWith(`${rootDir}${path.sep}`)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  try {
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) {
      sendJson(res, 404, { error: 'Not found' });
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = await fs.readFile(resolved);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': data.length,
    });
    res.end(data);
  } catch {
    sendJson(res, 404, { error: 'Not found' });
  }
}

export function createAppServer(options = {}) {
  const rootDir = path.resolve(options.rootDir ?? DEFAULT_ROOT);
  const now = typeof options.now === 'function' ? options.now : () => Date.now();
  const sessionStore = new SessionStore();

  return http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url ?? '/', 'http://127.0.0.1');
    } catch {
      sendJson(res, 400, { error: 'Invalid request target' });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/health') {
      sendJson(res, 200, { status: 'ok', service: 'egg-timer-voice' });
      return;
    }

    if (req.method === 'POST' && url.pathname.startsWith('/webhook/')) {
      try {
        const body = await readJsonBody(req);
        if (url.pathname === '/webhook/alexa') {
          sendJson(
            res,
            200,
            handleAlexaRequest(body, { store: sessionStore, now }),
          );
          return;
        }
        if (url.pathname === '/webhook/google') {
          sendJson(
            res,
            200,
            handleGoogleRequest(body, { store: sessionStore, now }),
          );
          return;
        }
        if (url.pathname === '/webhook/utterance') {
          sendJson(
            res,
            200,
            handleGenericUtterance(body, { store: sessionStore, now }),
          );
          return;
        }
        sendJson(res, 404, { error: 'Unknown webhook route' });
      } catch (err) {
        sendJson(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === 'GET') {
      await serveStatic(url.pathname, rootDir, res);
      return;
    }

    sendJson(res, 405, { error: 'Method not allowed' });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const server = createAppServer();
  server.listen(port, host, () => {
    process.stdout.write(
      `egg, exactly. voice assistant listening on http://${host}:${port}\n`,
    );
  });
}
