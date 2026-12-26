import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RoomManager } from './src/rooms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
};

function sendJson(res, statusCode, data) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 64 * 1024) {
        reject(Object.assign(new Error('Request body too large'), { status: 413 }));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

export function createAppServer(roomManager = new RoomManager()) {
  const pruneInterval = setInterval(() => roomManager.pruneExpiredRooms(), 10 * 60 * 1000);
  pruneInterval.unref();

  return http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const pathname = reqUrl.pathname;

    // API Routes
    if (pathname.startsWith('/api/')) {
      try {
        // POST /api/rooms
        if (req.method === 'POST' && pathname === '/api/rooms') {
          const body = await readJsonBody(req);
          const created = roomManager.createRoom({ hostName: body.hostName });
          return sendJson(res, 201, created);
        }

        // Match /api/rooms/:code or /api/rooms/:code/:action
        const match = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]+)(?:\/([a-z-]+))?$/);
        if (!match) {
          return sendJson(res, 404, { error: 'API endpoint not found' });
        }

        const code = match[1].toUpperCase();
        const action = match[2] || '';

        if (req.method === 'GET' && action === '') {
          const room = roomManager.getRoom(code);
          if (!room) return sendJson(res, 404, { error: 'Room not found.' });
          return sendJson(res, 200, { room: roomManager.serializeRoom(room) });
        }

        if (req.method === 'GET' && action === 'events') {
          const playerId = reqUrl.searchParams.get('playerId') || '';
          const room = roomManager.getRoom(code);
          if (!room) return sendJson(res, 404, { error: 'Room not found.' });

          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
          });

          roomManager.attachClient(code, playerId, res);
          res.write(
            `event: snapshot\ndata: ${JSON.stringify({ room: roomManager.serializeRoom(room) })}\n\n`
          );

          const heartbeat = setInterval(() => {
            try {
              res.write(': ping\n\n');
            } catch {
              clearInterval(heartbeat);
            }
          }, 20000);

          req.on('close', () => {
            clearInterval(heartbeat);
            roomManager.detachClient(code, playerId, res);
          });
          return;
        }

        if (req.method === 'POST') {
          const body = await readJsonBody(req);

          if (action === 'join') {
            const joined = roomManager.joinRoom(code, body);
            return sendJson(res, 200, joined);
          }
          if (action === 'seat') {
            const room = roomManager.updateSeat(code, body.playerId, body);
            return sendJson(res, 200, { room });
          }
          if (action === 'options') {
            const room = roomManager.updateOptions(code, body.playerId, body);
            return sendJson(res, 200, { room });
          }
          if (action === 'start') {
            const room = roomManager.startMatch(code, body.playerId);
            return sendJson(res, 200, { room });
          }
          if (action === 'lobby') {
            const room = roomManager.returnToLobby(code, body.playerId);
            return sendJson(res, 200, { room });
          }
          if (action === 'leave') {
            roomManager.leaveRoom(code, body.playerId);
            return sendJson(res, 200, { ok: true });
          }
          if (action === 'roll') {
            const out = roomManager.handleRoll(code, body.playerId);
            return sendJson(res, 200, out);
          }
          if (action === 'move') {
            const out = roomManager.handleMove(code, body.playerId, body.tokenIndex);
            return sendJson(res, 200, out);
          }
        }

        return sendJson(res, 405, { error: 'Method not allowed' });
      } catch (err) {
        return sendJson(res, err.status || 500, { error: err.message || 'Server error' });
      }
    }

    // Static file serving
    let relPath = decodeURIComponent(pathname);
    if (relPath === '/') relPath = '/index.html';

    const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
    const fullPath = path.join(__dirname, safePath);

    if (!fullPath.startsWith(__dirname)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    fs.readFile(fullPath, (err, data) => {
      if (err) {
        res.writeHead(err.code === 'ENOENT' ? 404 : 500);
        res.end(err.code === 'ENOENT' ? 'Not Found' : 'Server Error');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Content-Length': data.length,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
      });
      res.end(data);
    });
  });
}

function getLanUrls(port) {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const ifaces of Object.values(nets)) {
    for (const iface of ifaces || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  return urls;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const server = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`Ludo Nahihai listening at http://127.0.0.1:${PORT}`);
    const lan = getLanUrls(PORT);
    for (const u of lan) {
      console.log(`LAN URL for friends: ${u}`);
    }
  });
}
