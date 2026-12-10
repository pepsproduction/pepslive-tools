import { createReadStream } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { handleChatRequest } from '../src/chat/router.mjs';
import { createSqliteD1Adapter } from './lib/sqlite-d1-adapter.mjs';

// Isolated local preview: in-memory SQLite and an in-process fake Telegram adapter.
// It never reads .dev.vars, wrangler secrets, or production Telegram configuration.
const repositoryRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const database = new DatabaseSync(':memory:');
const migrationsDirectory = resolve(repositoryRoot, 'chat-migrations');
for (const migration of (await readdir(migrationsDirectory)).filter((name) => /^\d+.*\.sql$/.test(name)).sort()) {
  database.exec(await readFile(resolve(migrationsDirectory, migration), 'utf8'));
}
const db = createSqliteD1Adapter(database);
const now = Math.floor(Date.now() / 1000);
await db.prepare("UPDATE settings SET value = 'available', updated_at = ?1 WHERE key = 'availability'").bind(now).run();

const previewKey = crypto.randomUUID();
const webhookSecret = crypto.randomUUID().replaceAll('-', '_');
let threadId = 800;
let telegramMessageId = 1200;
let updateId = 9000;
const env = {
  CHAT_DB: db,
  CHAT_ENABLED: 'true',
  CHAT_TEST_MODE: 'true',
  TELEGRAM_SUPPORT_CHAT_ID: '-100000000001',
  TELEGRAM_ALLOWED_USER_IDS: '41',
  TELEGRAM_WEBHOOK_SECRET: webhookSecret,
  __CHAT_TEST_TELEGRAM: async (method) => {
    if (method === 'createForumTopic') return { ok: true, result: { message_thread_id: ++threadId } };
    if (method === 'sendMessage') return { ok: true, result: { message_id: ++telegramMessageId } };
    return { ok: true, result: true };
  }
};

const contentTypes = {
  '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.json': 'application/json; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.xml': 'application/xml; charset=utf-8'
};

const sendJson = (response, status, value) => {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer'
  });
  response.end(JSON.stringify(value));
};

const readBody = async (request) => {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request) {
    bytes += chunk.length;
    if (bytes > 8192) throw new Error('request_too_large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
};

const serveStatic = (request, response, pathname) => {
  const relativePath = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
  const topLevelAllowed = new Set([
    'index.html', '404.html', 'start.html', 'dock-ui.html', 'equipment.html', 'support.html', 'follow.html',
    'dashboard.html', 'admin.html', 'data.json', 'site-content.json', 'favicon.ico', 'robots.txt', 'sitemap.xml'
  ]);
  if (!relativePath.startsWith('assets/') && !topLevelAllowed.has(relativePath)) {
    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    response.end('Not found');
    return;
  }
  const filePath = resolve(repositoryRoot, relativePath);
  if (!filePath.startsWith(`${repositoryRoot}${sep}`)) {
    response.writeHead(404);
    response.end();
    return;
  }
  response.writeHead(200, {
    'content-type': contentTypes[extname(filePath).toLowerCase()] || 'application/octet-stream',
    'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer'
  });
  if (request.method === 'HEAD') response.end();
  else createReadStream(filePath).on('error', () => response.destroy()).pipe(response);
};

const server = createServer(async (incoming, outgoing) => {
  const url = new URL(incoming.url || '/', `http://${incoming.headers.host || '127.0.0.1'}`);
  try {
    if (url.pathname.startsWith('/api/chat/')) {
      const chunks = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      const init = { method: incoming.method, headers: incoming.headers };
      if (!['GET', 'HEAD'].includes(incoming.method) && body.length) init.body = body;
      const request = new Request(url, init);
      const response = await handleChatRequest(request, env);
      if (!response) return sendJson(outgoing, 404, { error: 'not_found' });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
      return;
    }

    if (url.pathname === '/__preview/reply' && incoming.method === 'POST') {
      const expectedOrigin = `http://${incoming.headers.host}`;
      if (incoming.headers.origin !== expectedOrigin || incoming.headers['x-peps-chat-preview-key'] !== previewKey) {
        return sendJson(outgoing, 403, { error: 'preview_only' });
      }
      const payload = await readBody(incoming);
      const reference = typeof payload.reference === 'string' ? payload.reference.trim().toUpperCase() : '';
      const messageText = typeof payload.text === 'string' ? payload.text.trim() : '';
      if (!/^[A-F0-9]{6}$/.test(reference) || !messageText || messageText.length > 2000) {
        return sendJson(outgoing, 400, { error: 'invalid_preview_reply' });
      }
      const conversation = await db.prepare('SELECT telegram_thread_id FROM conversations WHERE display_ref = ?1 AND topic_state = \'ready\'')
        .bind(reference).first();
      if (!conversation) return sendJson(outgoing, 404, { error: 'preview_conversation_not_found' });
      const webhook = new Request(`http://${incoming.headers.host}/api/chat/telegram/webhook`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': webhookSecret },
        body: JSON.stringify({ update_id: ++updateId, message: {
          message_id: ++telegramMessageId, message_thread_id: conversation.telegram_thread_id,
          chat: { id: env.TELEGRAM_SUPPORT_CHAT_ID, type: 'supergroup' },
          from: { id: 41, is_bot: false }, text: messageText
        } })
      });
      const result = await handleChatRequest(webhook, env);
      return sendJson(outgoing, result.status, await result.json());
    }

    if (!['GET', 'HEAD'].includes(incoming.method)) {
      outgoing.writeHead(405, { allow: 'GET, HEAD' });
      outgoing.end();
      return;
    }
    serveStatic(incoming, outgoing, url.pathname);
  } catch (error) {
    sendJson(outgoing, error.message === 'request_too_large' ? 413 : 400, { error: error.message === 'request_too_large' ? error.message : 'invalid_request' });
  }
});

const port = Number(process.env.PEPS_CHAT_PREVIEW_PORT || 4187);
server.listen(port, '127.0.0.1', () => {
  console.log(`Local chat preview: http://localhost:${port}/`);
  console.log('Telegram is mocked in memory; no production credentials or external messages are used.');
  console.log(`Preview-only reply key: ${previewKey}`);
  console.log('To inject a mock team reply, POST {reference,text} to /__preview/reply with Origin and x-peps-chat-preview-key headers.');
});

const shutdown = () => server.close(() => {
  database.close();
  process.exit(0);
});
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
