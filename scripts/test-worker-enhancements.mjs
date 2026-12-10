import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/worker.mjs';
import { dispatchOutbox, handleChatRequest } from '../src/chat/router.mjs';
import { createSqliteD1Adapter } from './lib/sqlite-d1-adapter.mjs';

const originalFetch = globalThis.fetch;
const originalCaches = globalThis.caches;
const cache = new Map();

globalThis.caches = {
  default: {
    async match(request) { return cache.get(request.url)?.clone() || null; },
    async put(request, response) {
      const url = typeof request === 'string' ? request : request.url;
      cache.set(url, response.clone());
    }
  }
};

const apiJson = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json' }
});

let fetchCount = 0;
globalThis.fetch = async (input) => {
  fetchCount += 1;
  const url = new URL(input);
  if (url.hostname === 'www.googleapis.com' && url.pathname.endsWith('/channels')) {
    return apiJson({ items: [{ id: 'UC_TEST_LIVE_CHANNEL' }] });
  }
  if (url.hostname === 'www.googleapis.com' && url.pathname.endsWith('/search')) {
    assert.equal(url.searchParams.get('eventType'), 'live');
    return apiJson({ items: [{ id: { videoId: 'liveStream1' } }] });
  }
  if (url.hostname === 'www.googleapis.com' && url.pathname.endsWith('/videos')) {
    return apiJson({ items: [
      {
        id: 'liveStream1',
        snippet: {
          title: 'LIVE ถ่ายทอดสดฟุตบอลชิงแชมป์',
          liveBroadcastContent: 'live',
          thumbnails: { high: { url: 'https://i.ytimg.com/vi/liveStream1/hqdefault.jpg' } }
        },
        liveStreamingDetails: { actualStartTime: '2026-12-10T08:00:00Z' }
      },
      {
        id: 'endedVideo1',
        snippet: { title: 'จบแล้ว', liveBroadcastContent: 'none', thumbnails: {} },
        liveStreamingDetails: { actualStartTime: '2026-12-10T05:00:00Z', actualEndTime: '2026-12-10T07:00:00Z' }
      }
    ] });
  }
  if (url.hostname === 'api.github.com' && url.pathname === '/repos/pepsproduction/pepslive-dock/releases') {
    return apiJson([
      {
        tag_name: 'dock-v2.5.6',
        name: 'PepsLive Dock V2 v2.5.6',
        draft: false,
        prerelease: false,
        published_at: '2026-12-10T01:00:00Z',
        html_url: 'https://github.com/pepsproduction/pepslive-dock/releases/tag/dock-v2.5.6',
        body: 'Dock standalone release',
        assets: [
          {
            name: 'PepsLive-Dock-V2-Setup-2.5.6.exe',
            size: 50 * 1024 * 1024,
            browser_download_url: 'https://github.com/pepsproduction/pepslive-dock/releases/download/dock-v2.5.6/PepsLive-Dock-V2-Setup-2.5.6.exe'
          }
        ]
      },
      {
        tag_name: 'v2.8.0',
        name: 'PepsTool Launcher v2.8.0',
        draft: false,
        prerelease: false,
        published_at: '2026-12-09T10:00:00Z',
        html_url: 'https://github.com/pepsproduction/pepslive-dock/releases/tag/v2.8.0',
        body: '- รองรับ Scoreboard รุ่นใหม่\n- ปรับปรุงความเสถียร OBS WebSocket',
        assets: [
          {
            name: 'PepsLiveTool-Setup-2.8.0.exe',
            size: 192 * 1024 * 1024,
            browser_download_url: 'https://github.com/pepsproduction/pepslive-dock/releases/download/v2.8.0/PepsLiveTool-Setup-2.8.0.exe'
          }
        ]
      }
    ]);
  }
  throw new Error(`Unexpected fetch URL: ${url.href}`);
};

try {
  // 1. YouTube Live Now route
  const pending = [];
  const ctx = { waitUntil(p) { pending.push(p); } };
  const liveRes = await worker.fetch(new Request('https://pepsproduction.com/api/youtube-live'), { YOUTUBE_API_KEY: 'test-key' }, ctx);
  assert.equal(liveRes.status, 200);
  const livePayload = await liveRes.json();
  assert.equal(livePayload.connected, true);
  assert.equal(livePayload.streams.length, 1);
  assert.equal(livePayload.streams[0].videoId, 'liveStream1');
  assert.equal(livePayload.streams[0].isLive, true);
  await Promise.all(pending);

  const countBeforeCache = fetchCount;
  const cachedLive = await worker.fetch(new Request('https://pepsproduction.com/api/youtube-live'), { YOUTUBE_API_KEY: 'test-key' }, { waitUntil() {} });
  assert.equal(cachedLive.status, 200);
  assert.equal(fetchCount, countBeforeCache, '/api/youtube-live reuses cached response');

  // 2. GitHub Launcher Release route
  const relRes = await worker.fetch(new Request('https://pepsproduction.com/api/launcher-release'), {}, ctx);
  assert.equal(relRes.status, 200);
  const relPayload = await relRes.json();
  assert.equal(relPayload.connected, true);
  assert.equal(relPayload.version, '2.8.0');
  assert.equal(relPayload.size, 'ประมาณ 192 MiB');
  assert.match(relPayload.notes, /Scoreboard/);
  assert.equal(relPayload.downloadUrl, 'https://github.com/pepsproduction/pepslive-dock/releases/download/v2.8.0/PepsLiveTool-Setup-2.8.0.exe');
  await Promise.all(pending);

  // 3. New Conversion / Tools / Experience analytics rules
  const analyticsDb = {
    prepare(sql) { return { sql, bind(...params) { return { sql, params }; } }; },
    async batch() { return [{ meta: { changes: 1 } }]; }
  };
  for (const sample of [
    { eventType: 'click', category: 'conversion', itemId: 'chat_started', itemLabel: 'เริ่มแชต' },
    { eventType: 'click', category: 'tools', itemId: 'tools_dock', itemLabel: 'Dock UI' },
    { eventType: 'click', category: 'experience', itemId: 'director_replay', itemLabel: 'Replay' },
    { eventType: 'section_view', category: 'section', itemId: 'section_services', itemLabel: 'บริการ' }
  ]) {
    const res = await worker.fetch(new Request('https://pepsproduction.com/api/analytics/collect', {
      method: 'POST',
      headers: { origin: 'https://pepsproduction.com', 'content-type': 'application/json' },
      body: JSON.stringify({ ...sample, visitorId: 'a'.repeat(24), page: '/' })
    }), { ANALYTICS_DB: analyticsDb }, { waitUntil() {} });
    assert.equal(res.status, 202, `analytics accepts ${sample.category}:${sample.itemId}`);
  }

  // 4. Chat Telegram opening brief metadata + /reopen calling reopenForumTopic
  const database = new DatabaseSync(':memory:');
  const migrationDirectory = new URL('../chat-migrations/', import.meta.url);
  for (const migration of (await readdir(migrationDirectory)).filter((name) => /^\d+.*\.sql$/.test(name)).sort()) {
    database.exec(await readFile(new URL(migration, migrationDirectory), 'utf8'));
  }
  const chatDb = createSqliteD1Adapter(database);
  const telegramCalls = [];
  const chatEnv = {
    CHAT_DB: chatDb,
    CHAT_ENABLED: 'true',
    CHAT_TEST_MODE: 'true',
    TELEGRAM_SUPPORT_CHAT_ID: '-100999',
    TELEGRAM_ALLOWED_USER_IDS: '77',
    TELEGRAM_WEBHOOK_SECRET: 'secret-enh',
    __CHAT_TEST_TELEGRAM: async (method, body) => {
      telegramCalls.push({ method, body });
      if (method === 'createForumTopic') return { ok: true, result: { message_thread_id: 501 } };
      if (method === 'sendMessage') return { ok: true, result: { message_id: telegramCalls.length + 10 } };
      return { ok: true, result: true };
    }
  };
  const origin = 'https://pepsproduction.com';
  const sessionRes = await handleChatRequest(new Request(`${origin}/api/chat/session`, {
    method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: '{}'
  }), chatEnv);
  const cookie = sessionRes.headers.get('set-cookie').split(';', 1)[0];
  const convRes = await handleChatRequest(new Request(`${origin}/api/chat/conversations`, {
    method: 'POST',
    headers: { origin, cookie, 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'คุณแบงค์',
      jobType: 'ถ่ายทอดสดกีฬา',
      eventDate: '2026-12-20',
      message: 'สอบถามคิวฟุตบอล 2 สนามครับ',
      clientRequestId: crypto.randomUUID()
    })
  }), chatEnv);
  assert.equal(convRes.status, 201);
  const convData = await convRes.json();
  await dispatchOutbox(chatEnv, 5);
  const firstSend = telegramCalls.find((call) => call.method === 'sendMessage');
  assert.ok(firstSend, 'opening message sent to Telegram');
  assert.match(firstSend.body.text, /ประเภทงาน: ถ่ายทอดสดกีฬา/);
  assert.match(firstSend.body.text, /วันที่ต้องการ: .*2026-12-20/);
  assert.match(firstSend.body.text, /สอบถามคิวฟุตบอล 2 สนามครับ/);

  // Follow-up message should NOT repeat jobType/eventDate header
  await handleChatRequest(new Request(`${origin}/api/chat/conversations/${convData.conversation.id}/messages`, {
    method: 'POST',
    headers: { origin, cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ text: 'ข้อความเพิ่มเติมครับ', clientMessageId: crypto.randomUUID() })
  }), chatEnv);
  await dispatchOutbox(chatEnv, 5);
  const sends = telegramCalls.filter((call) => call.method === 'sendMessage');
  assert.equal(sends.length, 2);
  assert.equal(sends[1].body.text.includes('ประเภทงาน:'), false, 'follow-up messages keep compact header');

  // /reopen command calls reopenForumTopic
  await handleChatRequest(new Request(`${origin}/api/chat/telegram/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'secret-enh' },
    body: JSON.stringify({
      update_id: 901,
      message: { message_id: 100, message_thread_id: 501, chat: { id: -100999 }, from: { id: 77 }, text: '/close' }
    })
  }), chatEnv);
  await handleChatRequest(new Request(`${origin}/api/chat/telegram/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': 'secret-enh' },
    body: JSON.stringify({
      update_id: 902,
      message: { message_id: 101, message_thread_id: 501, chat: { id: -100999 }, from: { id: 77 }, text: '/reopen' }
    })
  }), chatEnv);
  assert.ok(telegramCalls.some((call) => call.method === 'reopenForumTopic'), '/reopen triggers reopenForumTopic');

  console.log('Worker enhancement checks passed: youtube-live, launcher-release, conversion analytics, Telegram brief metadata, and /reopen.');
} finally {
  globalThis.fetch = originalFetch;
  if (originalCaches === undefined) delete globalThis.caches;
  else globalThis.caches = originalCaches;
}
