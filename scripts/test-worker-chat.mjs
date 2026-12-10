import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { dispatchOutbox, handleChatRequest } from '../src/chat/router.mjs';
import { createSqliteD1Adapter } from './lib/sqlite-d1-adapter.mjs';

const database = new DatabaseSync(':memory:');
const migrationDirectory = new URL('../chat-migrations/', import.meta.url);
for (const migration of (await readdir(migrationDirectory)).filter((name) => /^\d+.*\.sql$/.test(name)).sort()) {
  database.exec(await readFile(new URL(migration, migrationDirectory), 'utf8'));
}
const testDb = createSqliteD1Adapter(database);

let nextThreadId = 900;
let nextTelegramMessageId = 1000;
let failNextTelegramSend = false;
let telegramTopicDeleted = false;
const sentToTelegram = [];
const env = {
  CHAT_DB: testDb,
  CHAT_ENABLED: 'true',
  CHAT_TEST_MODE: 'true',
  TELEGRAM_SUPPORT_CHAT_ID: '-100456',
  TELEGRAM_ALLOWED_USER_IDS: '41,42',
  TELEGRAM_WEBHOOK_SECRET: 'test-webhook-secret',
  __CHAT_TEST_TELEGRAM: async (method, body) => {
    if (method === 'createForumTopic') return { ok: true, result: { message_thread_id: ++nextThreadId } };
    if (method === 'editForumTopic' && telegramTopicDeleted) {
      return { ok: false, error_code: 400, description: 'Bad Request: Topic not found' };
    }
    if (method === 'sendMessage') {
      if (failNextTelegramSend) {
        failNextTelegramSend = false;
        return { ok: false, error_code: 429, description: 'Too Many Requests', parameters: { retry_after: 1 } };
      }
      sentToTelegram.push(body);
      return { ok: true, result: { message_id: ++nextTelegramMessageId } };
    }
    return { ok: true, result: true };
  }
};

const origin = 'https://pepsproduction.test';
const call = async (path, { method = 'GET', cookie = '', body, headers = {} } = {}) => {
  const requestHeaders = new Headers(headers);
  if (cookie) requestHeaders.set('cookie', cookie);
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !requestHeaders.has('origin')) requestHeaders.set('origin', origin);
  if (body !== undefined) {
    requestHeaders.set('content-type', 'application/json');
  }
  const request = new Request(`${origin}/api/chat${path}`, {
    method,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const response = await handleChatRequest(request, env);
  assert.ok(response, `chat route handles ${path}`);
  return { response, data: await response.json() };
};

const config = await call('/config');
assert.equal(config.data.enabled, true);

const setAvailable = await call('/telegram/webhook', {
  method: 'POST',
  headers: { 'x-telegram-bot-api-secret-token': 'test-webhook-secret' },
  body: { update_id: 4999, message: {
    message_id: 699, chat: { id: -100456, type: 'supergroup' },
    from: { id: 41, is_bot: false }, text: '/available'
  } }
});
assert.equal(setAvailable.response.status, 200, 'team availability commands can come from the private root group');

const firstSession = await call('/session', { method: 'POST', body: {} });
assert.equal(firstSession.response.status, 201);
const cookieA = firstSession.response.headers.get('set-cookie').split(';', 1)[0];
const secondSession = await call('/session', { method: 'POST', body: {} });
const cookieB = secondSession.response.headers.get('set-cookie').split(';', 1)[0];
assert.notEqual(cookieA, cookieB, 'each browser receives its own opaque session cookie');

const start = (cookie, requestId, message = 'สวัสดีครับ') => call('/conversations', {
  method: 'POST', cookie,
  body: { name: 'คุณเอก', jobType: 'งานถ่ายทอดสด', eventDate: '2026-11-12', message, clientRequestId: requestId }
});
const [conversationA, conversationB] = await Promise.all([
  start(cookieA, crypto.randomUUID()),
  start(cookieB, crypto.randomUUID(), 'มีอีกคนชื่อเหมือนกัน')
]);
assert.equal(conversationA.response.status, 201);
assert.equal(conversationB.response.status, 201);
assert.notEqual(conversationA.data.conversation.id, conversationB.data.conversation.id);

const crossRead = await call(`/conversations/${conversationA.data.conversation.id}/messages`, { cookie: cookieB });
assert.equal(crossRead.response.status, 404, 'a second session cannot read a conversation with the same display name');
const originAttack = await call('/session', { method: 'POST', headers: { origin: 'https://attacker.invalid' }, body: {} });
assert.equal(originAttack.response.status, 403, 'session mutations reject foreign origins');

await dispatchOutbox(env, 10);
assert.equal(sentToTelegram.length, 2, 'the initial message from each customer reaches a separate test Telegram topic');
const readyConversation = await testDb.prepare('SELECT * FROM conversations WHERE id = ?1').bind(conversationA.data.conversation.id).first();
assert.equal(readyConversation.topic_state, 'ready');
assert.notEqual(readyConversation.telegram_thread_id, (await testDb.prepare('SELECT telegram_thread_id FROM conversations WHERE id = ?1').bind(conversationB.data.conversation.id).first()).telegram_thread_id);

const customerMessageId = crypto.randomUUID();
const send = await call(`/conversations/${readyConversation.id}/messages`, {
  method: 'POST', cookie: cookieA, body: { text: 'ขอสอบถามรายละเอียดเพิ่มครับ', clientMessageId: customerMessageId }
});
assert.equal(send.response.status, 200);
const duplicateSend = await call(`/conversations/${readyConversation.id}/messages`, {
  method: 'POST', cookie: cookieA, body: { text: 'ข้อความซ้ำ', clientMessageId: customerMessageId }
});
assert.equal(duplicateSend.data.message.text, 'ขอสอบถามรายละเอียดเพิ่มครับ', 'retry with the same client ID returns the original message');
await dispatchOutbox(env, 10);
assert.equal(sentToTelegram.length, 3, 'the duplicate request does not create a second Telegram send');

const topicId = readyConversation.telegram_thread_id;
const webhook = async (update) => call('/telegram/webhook', {
  method: 'POST',
  headers: { 'x-telegram-bot-api-secret-token': 'test-webhook-secret' },
  body: update
});
const teamUpdate = { update_id: 5001, message: {
  message_id: 701,
  message_thread_id: topicId,
  chat: { id: -100456, type: 'supergroup' },
  from: { id: 41, is_bot: false },
  text: 'ทีมได้รับข้อความแล้วครับ'
} };
assert.equal((await webhook(teamUpdate)).response.status, 200);
await webhook(teamUpdate);
const afterTeamReply = await call(`/conversations/${readyConversation.id}/messages?after=0`, { cookie: cookieA });
assert.equal(afterTeamReply.data.messages.filter((item) => item.sender === 'team').length, 1, 'Telegram webhook retries are deduplicated');

const unauthorizedReply = await webhook({ update_id: 5002, message: {
  message_id: 702, message_thread_id: topicId, chat: { id: -100456 },
  from: { id: 999, is_bot: false }, text: 'ไม่ควรหลุดถึงลูกค้า'
} });
assert.equal(unauthorizedReply.response.status, 200);
const afterUnauthorized = await call(`/conversations/${readyConversation.id}/messages?after=0`, { cookie: cookieA });
assert.equal(afterUnauthorized.data.messages.some((item) => item.text === 'ไม่ควรหลุดถึงลูกค้า'), false);

const recovery = await call(`/conversations/${readyConversation.id}/recovery`, { method: 'POST', cookie: cookieA, body: {} });
assert.equal(recovery.response.status, 200);
const recoveryToken = new URL(recovery.data.recoveryUrl).hash.slice('#chat-recover='.length);
const recovered = await call('/recover', { method: 'POST', body: { token: recoveryToken } });
assert.equal(recovered.response.status, 200);
const recoveredCookie = recovered.response.headers.get('set-cookie').split(';', 1)[0];
const recoveredHistory = await call(`/conversations/${readyConversation.id}/messages`, { cookie: recoveredCookie });
assert.equal(recoveredHistory.response.status, 200);
assert.equal(recoveredHistory.data.messages.some((item) => item.text === 'ทีมได้รับข้อความแล้วครับ'), true);
const revoked = await call(`/conversations/${readyConversation.id}/recovery`, { method: 'DELETE', cookie: cookieA });
assert.equal(revoked.data.revoked, true, `expected recovery revocation, got ${revoked.response.status}: ${JSON.stringify(revoked.data)}`);
const revokedLink = await call('/recover', { method: 'POST', body: { token: recoveryToken } });
assert.equal(revokedLink.response.status, 404, 'a revoked recovery link cannot restore access');
const expiringRecovery = await call(`/conversations/${readyConversation.id}/recovery`, { method: 'POST', cookie: cookieA, body: {} });
assert.equal(expiringRecovery.response.status, 200);
const expiredToken = new URL(expiringRecovery.data.recoveryUrl).hash.slice('#chat-recover='.length);
await testDb.prepare('UPDATE recovery_tokens SET expires_at = unixepoch() - 1 WHERE conversation_id = ?1 AND revoked_at IS NULL').bind(readyConversation.id).run();
const expiredLink = await call('/recover', { method: 'POST', body: { token: expiredToken } });
assert.equal(expiredLink.response.status, 404, 'an expired recovery link cannot restore access');

const close = await webhook({ update_id: 5003, message: {
  message_id: 703, message_thread_id: topicId, chat: { id: -100456 },
  from: { id: 41, is_bot: false }, text: '/close'
} });
assert.equal(close.response.status, 200);
const closedSend = await call(`/conversations/${readyConversation.id}/messages`, {
  method: 'POST', cookie: cookieA, body: { text: 'หลังปิด', clientMessageId: crypto.randomUUID() }
});
assert.equal(closedSend.response.status, 409, 'closed conversations remain readable but cannot receive new customer messages');

const reopen = await webhook({ update_id: 5004, message: {
  message_id: 704, message_thread_id: topicId, chat: { id: -100456 },
  from: { id: 41, is_bot: false }, forum_topic_reopened: true
} });
assert.equal(reopen.response.status, 200);
const afterReopen = await call(`/conversations/${readyConversation.id}/messages?after=0`, { cookie: cookieA });
assert.equal(afterReopen.data.conversation.state, 'open', 'reopening a Telegram Topic restores the web conversation');
assert.equal(afterReopen.data.messages.some((item) => item.text === 'ทีมเปิดบทสนทนานี้อีกครั้งแล้ว'), true);
const reopenedSend = await call(`/conversations/${readyConversation.id}/messages`, {
  method: 'POST', cookie: cookieA, body: { text: 'หลังเปิดอีกครั้ง', clientMessageId: crypto.randomUUID() }
});
assert.equal(reopenedSend.response.status, 200, 'the customer can send again after the Telegram Topic reopens');

failNextTelegramSend = true;
const retryableSend = await call(`/conversations/${readyConversation.id}/messages`, {
  method: 'POST', cookie: cookieA, body: { text: 'ทดสอบ retry outbox', clientMessageId: crypto.randomUUID() }
});
assert.equal(retryableSend.response.status, 200);
const retryMessageId = retryableSend.data.message.id;
const queuedAfterTelegramFailure = await testDb.prepare('SELECT delivery_state FROM messages WHERE id = ?1').bind(retryMessageId).first();
assert.equal(queuedAfterTelegramFailure.delivery_state, 'queued', 'transient Telegram failure keeps the customer message queued');
await testDb.prepare('UPDATE outbox SET next_attempt_at = unixepoch() WHERE message_id = ?1').bind(retryMessageId).run();
await dispatchOutbox(env, 10);
const deliveredAfterRetry = await testDb.prepare(`SELECT m.delivery_state, o.state FROM messages m
  JOIN outbox o ON o.message_id = m.id WHERE m.id = ?1`).bind(retryMessageId).first();
assert.equal(deliveredAfterRetry.delivery_state, 'sent', 'the outbox retry delivers after Telegram recovers');
assert.equal(deliveredAfterRetry.state, 'sent');

const loadClients = await Promise.all(Array.from({ length: 10 }, async (_, index) => {
  const ip = `198.51.100.${index + 1}`;
  const session = await call('/session', { method: 'POST', headers: { 'cf-connecting-ip': ip }, body: {} });
  assert.equal(session.response.status, 201, `load client ${index + 1} receives its own session`);
  return { cookie: session.response.headers.get('set-cookie').split(';', 1)[0], ip };
}));
const loadConversations = await Promise.all(loadClients.map(({ cookie, ip }, index) => call('/conversations', {
  method: 'POST', cookie, headers: { 'cf-connecting-ip': ip },
  body: {
    name: 'คุณลูกค้าทดสอบชื่อซ้ำ', jobType: 'ทดสอบแชตพร้อมกัน', eventDate: '2026-11-12',
    message: `ข้อความทดสอบพร้อมกัน #${index + 1}`, clientRequestId: crypto.randomUUID()
  }
})));
assert.ok(loadConversations.every(({ response }) => response.status === 201), 'all ten concurrent same-name clients create conversations');
const loadConversationIds = loadConversations.map(({ data }) => data.conversation.id);
assert.equal(new Set(loadConversationIds).size, 10, 'concurrent clients receive ten distinct conversations');
const loadCrossReads = await Promise.all(loadClients.flatMap(({ cookie }, clientIndex) =>
  loadConversationIds.filter((_, conversationIndex) => conversationIndex !== clientIndex).map((id) =>
    call(`/conversations/${id}/messages`, { cookie })
  )
));
assert.ok(loadCrossReads.every(({ response }) => response.status === 404), 'none of the ten clients can read another same-name conversation');
await dispatchOutbox(env, 100);
const loadTopics = await Promise.all(loadConversationIds.map((id) => testDb.prepare(
  'SELECT telegram_thread_id FROM conversations WHERE id = ?1'
).bind(id).first()));
assert.equal(new Set(loadTopics.map(({ telegram_thread_id }) => telegram_thread_id)).size, 10, 'all concurrent conversations map to distinct mock Telegram Topics');

const deletedSession = await call('/session', { method: 'POST', body: {} });
const deletedCookie = deletedSession.response.headers.get('set-cookie').split(';', 1)[0];
const deletedStart = await call('/conversations', {
  method: 'POST', cookie: deletedCookie,
  body: {
    name: 'QA deleted topic', jobType: 'ลบทดสอบ', eventDate: '2026-11-12',
    message: 'synthetic topic deletion regression', clientRequestId: crypto.randomUUID()
  }
});
assert.equal(deletedStart.response.status, 201);
await dispatchOutbox(env, 10);
const deletedConversation = await testDb.prepare('SELECT * FROM conversations WHERE id = ?1')
  .bind(deletedStart.data.conversation.id).first();
assert.equal(deletedConversation.topic_state, 'ready');
const deletedRecovery = await call(`/conversations/${deletedConversation.id}/recovery`, {
  method: 'POST', cookie: deletedCookie, body: {}
});
assert.equal(deletedRecovery.response.status, 200);
const deletedRecoveryToken = new URL(deletedRecovery.data.recoveryUrl).hash.slice('#chat-recover='.length);
telegramTopicDeleted = true;
await testDb.prepare('UPDATE conversations SET telegram_checked_at = 0 WHERE id = ?1').bind(deletedConversation.id).run();
const deletedPoll = await call(`/conversations/${deletedConversation.id}/messages`, { cookie: deletedCookie });
assert.equal(deletedPoll.response.status, 410, 'a deleted Telegram Topic removes the web room on its next status probe');
const deletedState = await testDb.prepare('SELECT topic_deleted_at, state FROM conversations WHERE id = ?1')
  .bind(deletedConversation.id).first();
assert.ok(deletedState.topic_deleted_at, 'deleted Topics are marked in D1');
assert.equal(deletedState.state, 'closed');
const deletedSessionState = await call('/session', { cookie: deletedCookie });
assert.equal(deletedSessionState.data.conversations.length, 0, 'the deleted room is not restored from the browser session');
const revokedDeletedRecovery = await call('/recover', { method: 'POST', body: { token: deletedRecoveryToken } });
assert.equal(revokedDeletedRecovery.response.status, 410, 'a deleted Topic recovery link cannot restore the room');

console.log('Worker chat API tests passed: ten-client concurrent isolation and same-name topics, origin protection, idempotent delivery, webhook filtering, recovery/revoke/expiry, close/reopen, deleted-topic reset, and transient outbox retry behavior.');
