const SESSION_COOKIE = '__Host-peps_chat';
const SESSION_AGE_SECONDS = 60 * 60 * 24 * 180;
const RECOVERY_AGE_SECONDS = SESSION_AGE_SECONDS;
const MAX_BODY_BYTES = 8192;
const MAX_MESSAGE_LENGTH = 2000;
const TOPIC_CHECK_INTERVAL_SECONDS = 30;
const textEncoder = new TextEncoder();

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    ...headers
  }
});

const randomToken = (bytes = 32) => {
  const value = new Uint8Array(bytes);
  crypto.getRandomValues(value);
  return [...value].map((part) => part.toString(16).padStart(2, '0')).join('');
};

const digest = async (value) => {
  const hash = await crypto.subtle.digest('SHA-256', textEncoder.encode(value));
  return [...new Uint8Array(hash)].map((part) => part.toString(16).padStart(2, '0')).join('');
};

const nowSeconds = () => Math.floor(Date.now() / 1000);
const isChatTestMode = (env) => env.CHAT_TEST_MODE === 'true' && typeof env.__CHAT_TEST_TELEGRAM === 'function';

const cookieToken = (request) => {
  const cookies = request.headers.get('cookie') || '';
  for (const entry of cookies.split(';')) {
    const [name, ...value] = entry.trim().split('=');
    if (name === SESSION_COOKIE) return value.join('=');
  }
  return '';
};

const cookieHeader = (token) => `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_AGE_SECONDS}; Secure; HttpOnly; SameSite=Lax`;

const refreshCookie = (response, request, session) => {
  if (!session?.refreshCookie) return response;
  const headers = new Headers(response.headers);
  headers.set('set-cookie', cookieHeader(cookieToken(request)));
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

const parseJson = async (request) => {
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_BODY_BYTES) return { error: 'request_too_large', status: 413 };
  try {
    const raw = await request.text();
    if (textEncoder.encode(raw).byteLength > MAX_BODY_BYTES) return { error: 'request_too_large', status: 413 };
    return { value: JSON.parse(raw || '{}') };
  } catch {
    return { error: 'invalid_json', status: 400 };
  }
};

const chatEnabled = (env) => env.CHAT_ENABLED === 'true'
  && Boolean(env.CHAT_DB)
  && (isChatTestMode(env) || (env.CHAT_TEST_MODE !== 'true' && Boolean(
    env.TELEGRAM_BOT_TOKEN
      && env.TELEGRAM_SUPPORT_CHAT_ID
      && env.TELEGRAM_WEBHOOK_SECRET
      && env.TELEGRAM_ALLOWED_USER_IDS
      && env.CHAT_RATE_LIMIT_SALT
      && env.TURNSTILE_SECRET_KEY
      && env.TURNSTILE_SITE_KEY
  )));

const availability = async (db) => (await db.prepare("SELECT value FROM settings WHERE key = 'availability'").first())?.value || 'away';

const getSession = async (request, env) => {
  const token = cookieToken(request);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const tokenHash = await digest(token);
  const now = nowSeconds();
  const row = await env.CHAT_DB.prepare(`
    SELECT id, expires_at, challenge_passed_until FROM sessions
    WHERE token_hash = ?1 AND revoked_at IS NULL AND expires_at > ?2
  `).bind(tokenHash, now).first();
  if (row && Number(row.expires_at) < now + SESSION_AGE_SECONDS * (2 / 3)) {
    row.expires_at = now + SESSION_AGE_SECONDS;
    row.refreshCookie = true;
    await env.CHAT_DB.prepare('UPDATE sessions SET expires_at = ?2 WHERE id = ?1').bind(row.id, row.expires_at).run();
  }
  return row || null;
};

const createSession = async (env, challengePassedUntil = 0) => {
  const token = randomToken();
  const id = crypto.randomUUID();
  const now = nowSeconds();
  await env.CHAT_DB.prepare(`
    INSERT INTO sessions (id, token_hash, created_at, expires_at, challenge_passed_until) VALUES (?1, ?2, ?3, ?4, ?5)
  `).bind(id, await digest(token), now, now + SESSION_AGE_SECONDS, challengePassedUntil).run();
  return { id, token };
};

const enforceSameOrigin = (request) => {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  try {
    const requestUrl = new URL(request.url);
    const originUrl = new URL(origin);
    if (originUrl.origin === requestUrl.origin) return true;
    const productionHosts = new Set(['pepsproduction.com', 'www.pepsproduction.com']);
    return originUrl.protocol === 'https:' && requestUrl.protocol === 'https:'
      && productionHosts.has(originUrl.hostname) && productionHosts.has(requestUrl.hostname);
  } catch {
    return false;
  }
};

const enforceTurnstile = async (request, env, token) => {
  if (isChatTestMode(env)) return true;
  if (!env.TURNSTILE_SECRET_KEY || typeof token !== 'string' || !token || token.length > 2048) return false;
  try {
    const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY, response: token });
    const address = request.headers.get('cf-connecting-ip');
    if (address) body.set('remoteip', address);
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', body, signal: AbortSignal.timeout(4000)
    });
    return response.ok && (await response.json()).success === true;
  } catch {
    return false;
  }
};

const rateLimit = async (db, request, env, scope, limit, windowSeconds, sessionId = '') => {
  const address = request.headers.get('cf-connecting-ip') || 'unknown';
  const salt = env.CHAT_RATE_LIMIT_SALT || env.TELEGRAM_WEBHOOK_SECRET || 'peps-chat-rate-limit';
  const rawKey = scope === 'message' ? `${scope}:${sessionId}` : `${scope}:${address}`;
  const key = await digest(`${salt}:${rawKey}`);
  const now = nowSeconds();
  const windowStart = Math.floor(now / windowSeconds) * windowSeconds;
  const row = await db.prepare(`
    INSERT INTO rate_limits (bucket_key, window_start, hit_count) VALUES (?1, ?2, 1)
    ON CONFLICT(bucket_key, window_start) DO UPDATE SET hit_count = hit_count + 1
    RETURNING hit_count
  `).bind(key, windowStart).first();
  return Number(row?.hit_count) <= limit;
};

const hasAccess = async (db, sessionId, conversationId) => Boolean(await db.prepare(`
  SELECT 1 AS allowed FROM session_conversations
  WHERE session_id = ?1 AND conversation_id = ?2
`).bind(sessionId, conversationId).first());

const listConversations = async (db, sessionId) => {
  const result = await db.prepare(`
    SELECT c.id, c.display_ref, c.display_name, c.state, c.topic_state, c.created_at, c.updated_at, c.closed_at,
      (SELECT text FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message,
      (SELECT id FROM messages m WHERE m.conversation_id = c.id ORDER BY m.id DESC LIMIT 1) AS last_message_id
    FROM conversations c
    JOIN session_conversations sc ON sc.conversation_id = c.id
    WHERE sc.session_id = ?1 AND c.topic_deleted_at IS NULL
      AND c.id = (SELECT latest.id FROM conversations latest
        JOIN session_conversations latest_link ON latest_link.conversation_id = latest.id
        WHERE latest_link.session_id = ?1
        ORDER BY latest.updated_at DESC, latest.created_at DESC, latest.id DESC LIMIT 1)
    ORDER BY c.updated_at DESC LIMIT 1
  `).bind(sessionId).all();
  return result.results || [];
};

const createConversation = async (request, env, session, payload) => {
  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  const message = typeof payload.message === 'string' ? payload.message.trim() : '';
  const jobType = typeof payload.jobType === 'string' ? payload.jobType.trim().slice(0, 100) : '';
  const eventDate = typeof payload.eventDate === 'string' ? payload.eventDate : '';
  const requestId = typeof payload.clientRequestId === 'string' ? payload.clientRequestId : '';
  if (name.length < 1 || name.length > 60 || /[\u0000-\u001f\u007f]/.test(name)) return json({ error: 'invalid_name' }, 400);
  if (message.length < 1 || message.length > MAX_MESSAGE_LENGTH) return json({ error: 'invalid_message' }, 400);
  if (jobType.length > 100 || /[\u0000-\u001f\u007f]/.test(jobType)) return json({ error: 'invalid_job_type' }, 400);
  if (eventDate && !validDate(eventDate)) return json({ error: 'invalid_event_date' }, 400);
  if (!/^[a-f0-9-]{36}$/i.test(requestId)) return json({ error: 'invalid_request_id' }, 400);

  const db = env.CHAT_DB;
  const existing = await db.prepare(`
    SELECT c.id, c.display_ref, c.display_name, c.state, c.topic_state FROM conversations c
    JOIN session_conversations sc ON sc.conversation_id = c.id
    WHERE c.intake_request_id = ?1 AND sc.session_id = ?2
  `).bind(requestId, session.id).first();
  if (existing) return json({ conversation: existing, duplicate: true }, 200);

  const challengePassed = Number(session.challenge_passed_until) > nowSeconds()
    || await enforceTurnstile(request, env, payload.turnstileToken);
  if (!challengePassed) return json({ error: 'challenge_required' }, 403);
  if (!await rateLimit(db, request, env, 'intake', 5, 3600)) return json({ error: 'rate_limited' }, 429, { 'retry-after': '3600' });

  const id = crypto.randomUUID();
  const displayRef = randomToken(3).toUpperCase();
  const now = nowSeconds();
  const clientMessageId = requestId;
  await db.batch([
    db.prepare(`INSERT INTO conversations (id, intake_request_id, display_ref, display_name, job_type, event_date, created_at, updated_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)`).bind(id, requestId, displayRef, name, jobType, eventDate, now),
    db.prepare('INSERT INTO session_conversations (session_id, conversation_id, created_at) VALUES (?1, ?2, ?3)').bind(session.id, id, now),
    db.prepare(`INSERT INTO messages (conversation_id, sender, text, client_message_id, delivery_state, created_at)
      VALUES (?1, 'customer', ?2, ?3, 'queued', ?4)`).bind(id, message, clientMessageId, now),
    db.prepare(`INSERT INTO outbox (conversation_id, operation, state, next_attempt_at, created_at)
      VALUES (?1, 'ensure_topic', 'pending', ?2, ?2)`).bind(id, now),
    db.prepare(`INSERT INTO outbox (conversation_id, message_id, operation, state, next_attempt_at, created_at)
      SELECT ?1, id, 'send_customer_message', 'pending', ?2, ?2 FROM messages
      WHERE conversation_id = ?1 AND client_message_id = ?3`).bind(id, now, clientMessageId),
    db.prepare('UPDATE sessions SET challenge_passed_until = 0 WHERE id = ?1').bind(session.id)
  ]);
  await dispatchOutbox(env, 3);
  const conversation = await db.prepare('SELECT id, display_ref, display_name, state, topic_state FROM conversations WHERE id = ?1').bind(id).first();
  return json({ conversation, accepted: true }, 201);
};

const validDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
};

const formatThaiDate = (key) => {
  if (!validDate(key)) return '';
  const [year, month, day] = key.split('-').map(Number);
  return new Intl.DateTimeFormat('th-TH', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok'
  }).format(new Date(Date.UTC(year, month - 1, day, 5)));
};

const addCustomerMessage = async (request, env, session, conversationId, payload) => {
  if (!await hasAccess(env.CHAT_DB, session.id, conversationId)) return json({ error: 'conversation_not_found' }, 404);
  const message = typeof payload.text === 'string' ? payload.text.trim() : '';
  const clientMessageId = typeof payload.clientMessageId === 'string' ? payload.clientMessageId : '';
  if (message.length < 1 || message.length > MAX_MESSAGE_LENGTH) return json({ error: 'invalid_message' }, 400);
  if (!/^[a-f0-9-]{36}$/i.test(clientMessageId)) return json({ error: 'invalid_message_id' }, 400);
  const conversation = await env.CHAT_DB.prepare('SELECT state, topic_deleted_at FROM conversations WHERE id = ?1').bind(conversationId).first();
  if (!conversation || conversation.topic_deleted_at) return json({ error: 'conversation_deleted' }, 410);
  if (conversation.state !== 'open') return json({ error: 'conversation_closed' }, 409);
  if (!await rateLimit(env.CHAT_DB, request, env, 'message', 20, 60, session.id)) return json({ error: 'rate_limited' }, 429, { 'retry-after': '60' });
  const now = nowSeconds();
  await env.CHAT_DB.batch([
    env.CHAT_DB.prepare(`INSERT OR IGNORE INTO messages (conversation_id, sender, text, client_message_id, delivery_state, created_at)
      VALUES (?1, 'customer', ?2, ?3, 'queued', ?4)`).bind(conversationId, message, clientMessageId, now),
    env.CHAT_DB.prepare(`INSERT INTO outbox (conversation_id, message_id, operation, state, next_attempt_at, created_at)
      SELECT ?1, id, 'send_customer_message', 'pending', ?2, ?2 FROM messages
      WHERE conversation_id = ?1 AND client_message_id = ?3
        AND NOT EXISTS (SELECT 1 FROM outbox WHERE message_id = messages.id AND state IN ('pending','processing','sent','uncertain'))`).bind(conversationId, now, clientMessageId),
    env.CHAT_DB.prepare('UPDATE conversations SET updated_at = ?2 WHERE id = ?1').bind(conversationId, now)
  ]);
  await dispatchOutbox(env, 3);
  const row = await env.CHAT_DB.prepare(`SELECT id, sender, text, delivery_state, created_at FROM messages
    WHERE conversation_id = ?1 AND client_message_id = ?2`).bind(conversationId, clientMessageId).first();
  return json({ message: row });
};

const messagesResponse = async (env, session, conversationId, url) => {
  if (!await hasAccess(env.CHAT_DB, session.id, conversationId)) return json({ error: 'conversation_not_found' }, 404);
  const after = Number(url.searchParams.get('after') || 0);
  const before = Number(url.searchParams.get('before') || 0);
  if ((!Number.isSafeInteger(after) || after < 0) || (!Number.isSafeInteger(before) || before < 0) || (after && before)) return json({ error: 'invalid_cursor' }, 400);
  if (!await checkConversationTopic(env, conversationId)) return json({ error: 'conversation_deleted' }, 410);
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') || 50) || 50));
  let rows;
  let hasMore = false;
  if (before) {
    const result = await env.CHAT_DB.prepare(`SELECT id, sender, text, delivery_state, created_at FROM messages
      WHERE conversation_id = ?1 AND id < ?2 ORDER BY id DESC LIMIT ?3`).bind(conversationId, before, limit + 1).all();
    rows = result.results || [];
    hasMore = rows.length > limit;
    rows = rows.slice(0, limit).reverse();
  } else {
    const result = await env.CHAT_DB.prepare(`SELECT id, sender, text, delivery_state, created_at FROM messages
      WHERE conversation_id = ?1 AND id > ?2 ORDER BY id ASC LIMIT ?3`).bind(conversationId, after, limit + 1).all();
    rows = result.results || [];
    hasMore = rows.length > limit;
    rows = rows.slice(0, limit);
  }
  const pendingResult = await env.CHAT_DB.prepare(`SELECT id, delivery_state FROM messages
    WHERE conversation_id = ?1 AND sender = 'customer' AND delivery_state IN ('queued','sending','uncertain') ORDER BY id DESC LIMIT 50`).bind(conversationId).all();
  const conversation = await env.CHAT_DB.prepare('SELECT id, display_ref, display_name, state, topic_state, updated_at, closed_at, topic_deleted_at FROM conversations WHERE id = ?1').bind(conversationId).first();
  if (!conversation || conversation.topic_deleted_at) return json({ error: 'conversation_deleted' }, 410);
  return json({ messages: rows, pendingStatuses: pendingResult.results || [], hasMore, conversation, availability: await availability(env.CHAT_DB) });
};

const createRecoveryLink = async (request, env, session, conversationId) => {
  if (!await hasAccess(env.CHAT_DB, session.id, conversationId)) return json({ error: 'conversation_not_found' }, 404);
  if (!await checkConversationTopic(env, conversationId)) return json({ error: 'conversation_deleted' }, 410);
  const token = randomToken();
  const now = nowSeconds();
  const hash = await digest(token);
  await env.CHAT_DB.batch([
    env.CHAT_DB.prepare('UPDATE recovery_tokens SET revoked_at = ?2 WHERE conversation_id = ?1 AND revoked_at IS NULL').bind(conversationId, now),
    env.CHAT_DB.prepare('INSERT INTO recovery_tokens (token_hash, conversation_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)').bind(hash, conversationId, now, now + RECOVERY_AGE_SECONDS)
  ]);
  const canonicalOrigin = isChatTestMode(env) ? new URL(request.url).origin : (env.CHAT_CANONICAL_ORIGIN || 'https://pepsproduction.com');
  let recoveryUrl;
  try {
    recoveryUrl = new URL('/', canonicalOrigin);
    if (recoveryUrl.protocol !== 'https:') throw new Error('https_required');
  } catch {
    return json({ error: 'recovery_unavailable' }, 503);
  }
  recoveryUrl.hash = `chat-recover=${token}`;
  return json({ recoveryUrl: recoveryUrl.toString(), expiresAt: now + RECOVERY_AGE_SECONDS });
};

const recoverConversation = async (env, token) => {
  if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token)) return json({ error: 'recovery_invalid' }, 404);
  const now = nowSeconds();
  const row = await env.CHAT_DB.prepare(`SELECT r.conversation_id, r.revoked_at, c.topic_deleted_at FROM recovery_tokens r
    JOIN conversations c ON c.id = r.conversation_id
    WHERE r.token_hash = ?1 AND r.expires_at > ?2`)
    .bind(await digest(token), now).first();
  if (!row) return json({ error: 'recovery_invalid' }, 404);
  if (row.topic_deleted_at) return json({ error: 'conversation_deleted' }, 410);
  if (row.revoked_at) return json({ error: 'recovery_invalid' }, 404);
  if (!await checkConversationTopic(env, row.conversation_id)) return json({ error: 'conversation_deleted' }, 410);
  const session = await createSession(env);
  await env.CHAT_DB.prepare(`INSERT OR IGNORE INTO session_conversations (session_id, conversation_id, created_at)
    VALUES (?1, ?2, ?3)`).bind(session.id, row.conversation_id, now).run();
  return json({ conversationId: row.conversation_id }, 200, { 'set-cookie': cookieHeader(session.token) });
};

const telegramRequest = async (env, method, payload) => {
  if (isChatTestMode(env)) {
    return env.__CHAT_TEST_TELEGRAM(method, payload);
  }
  if (!env.TELEGRAM_BOT_TOKEN) return { ok: false, error_code: 503, description: 'telegram_not_configured' };
  const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
    signal: AbortSignal.timeout(7000)
  });
  try { return await response.json(); } catch { return { ok: false, error_code: response.status, description: 'telegram_invalid_response' }; }
};

const isDeletedTelegramTopicError = (result) => {
  const detail = `${result?.description || ''} ${result?.error_code || ''}`.toLowerCase().replaceAll('_', ' ');
  return /topic (?:id )?(?:not found|invalid|deleted)|message thread(?: id)? (?:not found|invalid|deleted)|thread not found/.test(detail);
};

const isUnchangedTelegramTopic = (result) => /topic_not_modified|topic not modified/i.test(result?.description || '');

const markTopicDeleted = async (db, conversationId, errorCode = 'telegram_topic_deleted') => {
  const now = nowSeconds();
  await db.batch([
    db.prepare(`UPDATE conversations SET topic_deleted_at = COALESCE(topic_deleted_at, ?2), telegram_checked_at = ?2,
      state = 'closed', closed_at = COALESCE(closed_at, ?2), updated_at = ?2 WHERE id = ?1`).bind(conversationId, now),
    db.prepare('UPDATE recovery_tokens SET revoked_at = ?2 WHERE conversation_id = ?1 AND revoked_at IS NULL').bind(conversationId, now),
    db.prepare(`UPDATE outbox SET state = 'failed', last_error_code = ?2, lease_until = NULL
      WHERE conversation_id = ?1 AND state IN ('pending', 'processing', 'uncertain')`).bind(conversationId, errorCode),
    db.prepare(`UPDATE messages SET delivery_state = 'failed' WHERE id IN
      (SELECT message_id FROM outbox WHERE conversation_id = ?1 AND operation = 'send_customer_message' AND state = 'failed')
      AND delivery_state IN ('queued', 'sending', 'uncertain')`).bind(conversationId)
  ]);
};

const checkConversationTopic = async (env, conversationId) => {
  const db = env.CHAT_DB;
  const now = nowSeconds();
  const topic = await db.prepare(`UPDATE conversations SET telegram_checked_at = ?2
    WHERE id = ?1 AND topic_deleted_at IS NULL AND topic_state = 'ready'
      AND telegram_chat_id IS NOT NULL AND telegram_thread_id IS NOT NULL
      AND telegram_checked_at <= ?3
    RETURNING telegram_chat_id, telegram_thread_id`).bind(conversationId, now, now - TOPIC_CHECK_INTERVAL_SECONDS).first();
  if (!topic) {
    const state = await db.prepare('SELECT topic_deleted_at FROM conversations WHERE id = ?1').bind(conversationId).first();
    return Boolean(state && !state.topic_deleted_at);
  }
  let result;
  try {
    result = await telegramRequest(env, 'editForumTopic', {
      chat_id: topic.telegram_chat_id,
      message_thread_id: Number(topic.telegram_thread_id)
    });
  } catch {
    return true;
  }
  if (result?.ok || isUnchangedTelegramTopic(result)) return true;
  if (isDeletedTelegramTopicError(result)) {
    await markTopicDeleted(db, conversationId, String(result.error_code || 'telegram_topic_deleted'));
    return false;
  }
  return true;
};

const markOutboxFailure = async (db, item, code, retryAfter = 0, uncertain = false, permanent = false) => {
  const attempts = Number(item.attempts) || 1;
  if (uncertain || permanent || attempts >= 8) {
    await db.prepare("UPDATE outbox SET state = ?2, last_error_code = ?3, lease_until = NULL WHERE id = ?1")
      .bind(item.id, uncertain ? 'uncertain' : 'failed', code).run();
    if (item.message_id) await db.prepare('UPDATE messages SET delivery_state = ?2 WHERE id = ?1')
      .bind(item.message_id, uncertain ? 'uncertain' : 'failed').run();
    if (item.operation === 'ensure_topic') await db.prepare('UPDATE conversations SET topic_state = ?2 WHERE id = ?1')
      .bind(item.conversation_id, uncertain ? 'uncertain' : 'failed').run();
    if (item.operation === 'ensure_topic' && !uncertain) {
      await db.prepare("UPDATE outbox SET state = 'failed', last_error_code = ?2, lease_until = NULL WHERE conversation_id = ?1 AND operation = 'send_customer_message' AND state = 'pending'")
        .bind(item.conversation_id, code).run();
      await db.prepare("UPDATE messages SET delivery_state = 'failed' WHERE id IN (SELECT message_id FROM outbox WHERE conversation_id = ?1 AND operation = 'send_customer_message' AND state = 'failed')")
        .bind(item.conversation_id).run();
    }
    return;
  }
  const backoff = retryAfter > 0 ? retryAfter : Math.min(300, 2 ** Math.min(attempts, 8));
  await db.prepare("UPDATE outbox SET state = 'pending', next_attempt_at = ?2, last_error_code = ?3, lease_until = NULL WHERE id = ?1")
    .bind(item.id, nowSeconds() + backoff, code).run();
  if (item.message_id) await db.prepare("UPDATE messages SET delivery_state = 'queued' WHERE id = ?1").bind(item.message_id).run();
};

const deliverOutboxItem = async (env, item) => {
  const db = env.CHAT_DB;
  const conversation = await db.prepare('SELECT * FROM conversations WHERE id = ?1').bind(item.conversation_id).first();
  if (!conversation) {
    await db.prepare("UPDATE outbox SET state = 'failed', last_error_code = 'conversation_missing', lease_until = NULL WHERE id = ?1").bind(item.id).run();
    return;
  }
  if (conversation.topic_deleted_at) {
    await db.prepare("UPDATE outbox SET state = 'failed', last_error_code = 'telegram_topic_deleted', lease_until = NULL WHERE id = ?1")
      .bind(item.id).run();
    return;
  }
  if (item.operation === 'ensure_topic') {
    if (conversation.topic_state === 'ready' && conversation.telegram_thread_id) {
      await db.prepare("UPDATE outbox SET state = 'sent', lease_until = NULL WHERE id = ?1").bind(item.id).run();
      return;
    }
    const result = await telegramRequest(env, 'createForumTopic', {
      chat_id: env.TELEGRAM_SUPPORT_CHAT_ID,
      name: `${conversation.display_name} · #${conversation.display_ref}`.slice(0, 120)
    });
    if (result.ok && Number.isInteger(result.result?.message_thread_id)) {
      await db.batch([
        db.prepare("UPDATE conversations SET topic_state = 'ready', telegram_chat_id = ?2, telegram_thread_id = ?3, updated_at = ?4 WHERE id = ?1")
          .bind(conversation.id, String(env.TELEGRAM_SUPPORT_CHAT_ID), result.result.message_thread_id, nowSeconds()),
        db.prepare("UPDATE outbox SET state = 'sent', lease_until = NULL, last_error_code = NULL WHERE id = ?1").bind(item.id)
      ]);
      return;
    }
    const code = String(result.error_code || 'telegram_topic_failed');
    const retry = Number(result.parameters?.retry_after) || 0;
    const uncertain = !result.error_code || result.error_code >= 500;
    const permanent = Number(result.error_code) >= 400 && Number(result.error_code) < 500 && retry === 0;
    await markOutboxFailure(db, item, code, retry, uncertain, permanent);
    return;
  }

  const message = await db.prepare('SELECT id, text, sender, client_message_id FROM messages WHERE id = ?1').bind(item.message_id).first();
  if (!message) {
    await db.prepare("UPDATE outbox SET state = 'failed', last_error_code = 'message_missing', lease_until = NULL WHERE id = ?1").bind(item.id).run();
    return;
  }
  if (!conversation.telegram_thread_id || conversation.topic_state !== 'ready') {
    if (conversation.topic_state === 'uncertain') {
      await markOutboxFailure(db, item, 'topic_not_ready', 0, true);
      return;
    }
    if (conversation.topic_state === 'failed') {
      await markOutboxFailure(db, item, 'topic_not_ready', 0, false);
      return;
    }
    await markOutboxFailure(db, item, 'topic_not_ready', 5, false);
    return;
  }
  await db.prepare("UPDATE messages SET delivery_state = 'sending' WHERE id = ?1").bind(message.id).run();
  const headerLines = [`${conversation.display_name} · #${conversation.display_ref}`];
  const isOpeningBrief = Boolean(message.client_message_id && message.client_message_id === conversation.intake_request_id);
  if (isOpeningBrief) {
    if (conversation.job_type) headerLines.push(`ประเภทงาน: ${conversation.job_type}`);
    if (conversation.event_date) {
      const formatted = formatThaiDate(conversation.event_date);
      headerLines.push(`วันที่ต้องการ: ${formatted ? `${formatted} (${conversation.event_date})` : conversation.event_date}`);
    }
    if (headerLines.length > 1) headerLines.push('──────────');
  }
  const prefix = `${headerLines.join('\n')}\n`;
  const result = await telegramRequest(env, 'sendMessage', {
    chat_id: conversation.telegram_chat_id,
    message_thread_id: conversation.telegram_thread_id,
    text: `${prefix}${message.text}`.slice(0, 4096)
  });
  if (result.ok && Number.isInteger(result.result?.message_id)) {
    await db.batch([
      db.prepare("UPDATE messages SET delivery_state = 'sent', telegram_message_id = ?2 WHERE id = ?1").bind(message.id, result.result.message_id),
      db.prepare("UPDATE outbox SET state = 'sent', lease_until = NULL, last_error_code = NULL WHERE id = ?1").bind(item.id)
    ]);
    return;
  }
  const code = String(result.error_code || 'telegram_send_failed');
  const retry = Number(result.parameters?.retry_after) || 0;
  const uncertain = !result.error_code || result.error_code >= 500;
    const permanent = Number(result.error_code) >= 400 && Number(result.error_code) < 500 && retry === 0;
    await markOutboxFailure(db, item, code, retry, uncertain, permanent);
    if (isDeletedTelegramTopicError(result)) await markTopicDeleted(db, conversation.id, code);
};

export const dispatchOutbox = async (env, limit = 20) => {
  const db = env.CHAT_DB;
  if (!db) return;
  for (let count = 0; count < limit; count += 1) {
    const now = nowSeconds();
    const item = await db.prepare(`UPDATE outbox SET state = 'processing', attempts = attempts + 1, lease_until = ?2
      WHERE id = (SELECT id FROM outbox
        WHERE ((state = 'pending' AND next_attempt_at <= ?1) OR (state = 'processing' AND lease_until < ?1))
          AND (operation <> 'send_customer_message' OR conversation_id IN
            (SELECT id FROM conversations WHERE topic_state = 'ready'))
        ORDER BY id LIMIT 1)
      RETURNING *`).bind(now, now + 30).first();
    if (!item) return;
    try {
      await deliverOutboxItem(env, item);
    } catch {
      await markOutboxFailure(db, item, 'telegram_request_error', 0, true);
    }
  }
};

const authorizedTeam = (env, userId) => (env.TELEGRAM_ALLOWED_USER_IDS || '').split(',').map((item) => item.trim()).filter(Boolean).includes(String(userId));

const handleTelegramUpdate = async (env, payload) => {
  const db = env.CHAT_DB;
  const updateId = Number(payload?.update_id);
  if (!Number.isSafeInteger(updateId) || updateId < 0) return;
  const inserted = await db.prepare("INSERT OR IGNORE INTO telegram_updates (update_id, processing_state, received_at) VALUES (?1, 'received', ?2)")
    .bind(updateId, nowSeconds()).run();
  if (Number(inserted.meta?.changes) === 0) {
    const prior = await db.prepare('SELECT processing_state FROM telegram_updates WHERE update_id = ?1').bind(updateId).first();
    if (!prior || prior.processing_state !== 'received') return;
  }
  if (payload.edited_message) {
    await db.prepare("UPDATE telegram_updates SET processing_state = 'ignored' WHERE update_id = ?1").bind(updateId).run();
    return;
  }
  const message = payload.message;
  if (!message || String(message.chat?.id) !== String(env.TELEGRAM_SUPPORT_CHAT_ID)) {
    await db.prepare("UPDATE telegram_updates SET processing_state = 'ignored' WHERE update_id = ?1").bind(updateId).run();
    return;
  }
  const text = typeof message.text === 'string' ? message.text.trim() : '';
  const command = text.split(/\s+/, 1)[0].replace(/@[^@]+$/, '').toLowerCase();
  if ((command === '/available' || command === '/away') && authorizedTeam(env, message.from?.id) && !message.sender_chat) {
    await db.batch([
      db.prepare("INSERT INTO settings (key, value, updated_at) VALUES ('availability', ?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
        .bind(command === '/available' ? 'available' : 'away', nowSeconds()),
      db.prepare("UPDATE telegram_updates SET processing_state = 'processed' WHERE update_id = ?1").bind(updateId)
    ]);
    return;
  }
  const threadId = Number(message.message_thread_id || 0);
  const conversation = threadId ? await db.prepare(`SELECT * FROM conversations
    WHERE telegram_chat_id = ?1 AND telegram_thread_id = ?2`).bind(String(message.chat.id), threadId).first() : null;
  if (!conversation) {
    await db.prepare("UPDATE telegram_updates SET processing_state = 'ignored' WHERE update_id = ?1").bind(updateId).run();
    return;
  }
  if (!authorizedTeam(env, message.from?.id) || message.sender_chat) {
    await db.prepare("UPDATE telegram_updates SET processing_state = 'ignored' WHERE update_id = ?1").bind(updateId).run();
    return;
  }
  if (message.forum_topic_closed || command === '/close') {
    if (command === '/close' && !message.forum_topic_closed) {
      const closeResult = await telegramRequest(env, 'closeForumTopic', {
        chat_id: conversation.telegram_chat_id,
        message_thread_id: conversation.telegram_thread_id
      });
      if (!closeResult.ok && !/already|not modified/i.test(closeResult.description || '')) throw new Error('telegram_close_topic_failed');
    }
    await db.batch([
      db.prepare("INSERT INTO messages (conversation_id, sender, text, delivery_state, created_at) SELECT ?1, 'system', 'ทีมปิดบทสนทนานี้แล้ว', 'sent', ?2 WHERE EXISTS (SELECT 1 FROM conversations WHERE id = ?1 AND state = 'open')").bind(conversation.id, nowSeconds()),
      db.prepare("UPDATE conversations SET state = 'closed', closed_at = ?2, updated_at = ?2 WHERE id = ?1").bind(conversation.id, nowSeconds()),
      db.prepare("UPDATE telegram_updates SET processing_state = 'processed' WHERE update_id = ?1").bind(updateId)
    ]);
    return;
  }
  if (message.forum_topic_reopened || command === '/reopen') {
    if (command === '/reopen' && !message.forum_topic_reopened) {
      const reopenResult = await telegramRequest(env, 'reopenForumTopic', {
        chat_id: conversation.telegram_chat_id,
        message_thread_id: conversation.telegram_thread_id
      });
      if (!reopenResult.ok && !/already|not modified/i.test(reopenResult.description || '')) throw new Error('telegram_reopen_topic_failed');
    }
    await db.batch([
      db.prepare("INSERT INTO messages (conversation_id, sender, text, delivery_state, created_at) SELECT ?1, 'system', 'ทีมเปิดบทสนทนานี้อีกครั้งแล้ว', 'sent', ?2 WHERE EXISTS (SELECT 1 FROM conversations WHERE id = ?1 AND state = 'closed')").bind(conversation.id, nowSeconds()),
      db.prepare("UPDATE conversations SET state = 'open', closed_at = NULL, updated_at = ?2 WHERE id = ?1").bind(conversation.id, nowSeconds()),
      db.prepare("UPDATE telegram_updates SET processing_state = 'processed' WHERE update_id = ?1").bind(updateId)
    ]);
    return;
  }
  if (command.startsWith('/')) {
    await db.prepare("UPDATE telegram_updates SET processing_state = 'ignored' WHERE update_id = ?1").bind(updateId).run();
    return;
  }
  if (!message.from || !text) {
    await db.prepare("UPDATE telegram_updates SET processing_state = 'ignored' WHERE update_id = ?1").bind(updateId).run();
    return;
  }
  const now = nowSeconds();
  await db.batch([
    db.prepare("INSERT INTO messages (conversation_id, sender, text, telegram_message_id, delivery_state, created_at) VALUES (?1, 'team', ?2, ?3, 'sent', ?4)")
      .bind(conversation.id, text.slice(0, MAX_MESSAGE_LENGTH), Number(message.message_id) || null, now),
    db.prepare('UPDATE conversations SET updated_at = ?2 WHERE id = ?1').bind(conversation.id, now),
    db.prepare("UPDATE telegram_updates SET processing_state = 'processed' WHERE update_id = ?1").bind(updateId)
  ]);
};

const webhookResponse = async (request, env) => {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { allow: 'POST' });
  const supplied = request.headers.get('x-telegram-bot-api-secret-token') || '';
  if (!env.TELEGRAM_WEBHOOK_SECRET || supplied !== env.TELEGRAM_WEBHOOK_SECRET) return json({ error: 'webhook_unauthorized' }, 403);
  const parsed = await parseJson(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  try {
    await handleTelegramUpdate(env, parsed.value);
    return json({ ok: true });
  } catch {
    return json({ error: 'webhook_processing_failed' }, 503);
  }
};

const sessionResponse = async (request, env) => {
  if (request.method === 'GET') {
    const session = await getSession(request, env);
    if (!session) return json({ authenticated: false, conversations: [] });
    return refreshCookie(json({ authenticated: true, conversations: await listConversations(env.CHAT_DB, session.id) }), request, session);
  }
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { allow: 'GET, POST' });
  if (!enforceSameOrigin(request)) return json({ error: 'origin_not_allowed' }, 403);
  const parsed = await parseJson(request);
  if (parsed.error) return json({ error: parsed.error }, parsed.status);
  if (!await enforceTurnstile(request, env, parsed.value.turnstileToken)) return json({ error: 'challenge_required' }, 403);
  if (!await rateLimit(env.CHAT_DB, request, env, 'session', 10, 3600)) return json({ error: 'rate_limited' }, 429, { 'retry-after': '3600' });
  const session = await createSession(env, nowSeconds() + 300);
  return json({ authenticated: true, conversations: [] }, 201, { 'set-cookie': cookieHeader(session.token) });
};

const recoveryRoute = async (request, env, session, conversationId) => {
  if (request.method === 'POST' && conversationId && new URL(request.url).pathname.endsWith('/recovery')) {
    return createRecoveryLink(request, env, session, conversationId);
  }
  if (request.method === 'DELETE' && conversationId && new URL(request.url).pathname.endsWith('/recovery')) {
    if (!await hasAccess(env.CHAT_DB, session.id, conversationId)) return json({ error: 'conversation_not_found' }, 404);
    await env.CHAT_DB.prepare('UPDATE recovery_tokens SET revoked_at = ?2 WHERE conversation_id = ?1 AND revoked_at IS NULL')
      .bind(conversationId, nowSeconds()).run();
    return json({ revoked: true });
  }
  return null;
};

export const handleChatRequest = async (request, env, context = {}) => {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/chat/')) return null;
  if (url.pathname === '/api/chat/telegram/webhook') return webhookResponse(request, env);
  if (url.pathname === '/api/chat/config' && request.method === 'GET') {
    return json({ enabled: chatEnabled(env), availability: env.CHAT_DB ? await availability(env.CHAT_DB) : 'away', turnstileSiteKey: env.TURNSTILE_SITE_KEY || '' });
  }
  if (!chatEnabled(env)) return json({ error: 'chat_unavailable' }, 503);
  if (url.pathname === '/api/chat/recover' && request.method === 'POST') {
    if (!enforceSameOrigin(request)) return json({ error: 'origin_not_allowed' }, 403);
    const parsed = await parseJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    return recoverConversation(env, parsed.value.token);
  }
  if (url.pathname === '/api/chat/session') return sessionResponse(request, env);
  const messageMatch = url.pathname.match(/^\/api\/chat\/conversations\/([a-f0-9-]{36})\/messages$/i);
  const recoveryMatch = url.pathname.match(/^\/api\/chat\/conversations\/([a-f0-9-]{36})\/recovery$/i);
  const conversationId = messageMatch?.[1] || recoveryMatch?.[1] || '';
  const session = await getSession(request, env);
  if (!session) return json({ error: 'session_required' }, 401);
  if (url.pathname === '/api/chat/conversations' && request.method === 'POST') {
    if (!enforceSameOrigin(request)) return json({ error: 'origin_not_allowed' }, 403);
    const parsed = await parseJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    return refreshCookie(await createConversation(request, env, session, parsed.value), request, session);
  }
  if (messageMatch && request.method === 'GET') return refreshCookie(await messagesResponse(env, session, conversationId, url), request, session);
  if (messageMatch && request.method === 'POST') {
    if (!enforceSameOrigin(request)) return json({ error: 'origin_not_allowed' }, 403);
    const parsed = await parseJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    return refreshCookie(await addCustomerMessage(request, env, session, conversationId, parsed.value), request, session);
  }
  if (recoveryMatch) {
    if (!enforceSameOrigin(request)) return json({ error: 'origin_not_allowed' }, 403);
    const response = await recoveryRoute(request, env, session, conversationId);
    if (response) return refreshCookie(response, request, session);
  }
  return refreshCookie(json({ error: 'not_found' }, 404), request, session);
};

export const scheduledChatTasks = (env, context) => {
  if (!env.CHAT_DB || env.CHAT_ENABLED !== 'true' || env.CHAT_TEST_MODE === 'true') return;
  context.waitUntil(dispatchOutbox(env, 20));
};

export const cleanupChatEphemeralData = async (env) => {
  if (!env.CHAT_DB) return;
  const now = nowSeconds();
  await env.CHAT_DB.batch([
    env.CHAT_DB.prepare('DELETE FROM sessions WHERE expires_at <= ?1 OR revoked_at IS NOT NULL').bind(now),
    env.CHAT_DB.prepare('DELETE FROM recovery_tokens WHERE expires_at <= ?1 OR revoked_at IS NOT NULL').bind(now),
    env.CHAT_DB.prepare('DELETE FROM rate_limits WHERE window_start < ?1').bind(now - 2 * 24 * 60 * 60),
    env.CHAT_DB.prepare("DELETE FROM telegram_updates WHERE received_at < ?1 AND processing_state <> 'received'").bind(now - 30 * 24 * 60 * 60)
  ]);
};
