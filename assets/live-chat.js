(() => {
  const form = document.querySelector('[data-inquiry-form]');
  const root = form?.querySelector('[data-chat-view]');
  const messages = root?.querySelector('[data-chat-messages]');
  const configStatus = form?.querySelector('[data-inquiry-status]');
  const startButton = form?.querySelector('[data-chat-start]');
  const composer = root?.querySelector('[data-chat-composer]');
  if (!form || !root || !messages || !configStatus || !startButton || !composer) return;

  const fields = {
    name: form.querySelector('[name="customerName"]'),
    jobType: form.querySelector('[name="jobType"]'),
    date: form.querySelector('[name="date"]'),
    firstMessage: form.querySelector('[name="notes"]'),
    message: root.querySelector('[data-chat-message]')
  };
  const api = '/api/chat';
  const messageById = new Map();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const newMessages = root.querySelector('[data-chat-unread-banner]');
  const soundButton = root.querySelector('[data-chat-sound]');
  const unreadBadge = form.querySelector('[data-chat-unread]');
  const minimized = form.querySelector('[data-chat-minimized]');
  const saveLinkButton = root.querySelector('[data-chat-save-link]');
  const saveLinkLabel = root.querySelector('[data-chat-save-label]');
  const revokeLinkButton = root.querySelector('[data-chat-revoke-link]');
  const sendButton = root.querySelector('[data-chat-send]');
  const delivery = root.querySelector('[data-chat-delivery]');
  const chatTitle = root.querySelector('[data-chat-title]');
  const chatBadge = form.querySelector('[data-chat-badge]');
  const chatRef = root.querySelector('[data-chat-ref]');
  const teamState = root.querySelector('[data-chat-team-state]');
  const challengeBox = form.querySelector('[data-chat-challenge]');
  const historyButton = root.querySelector('[data-chat-load-older]');
  const newConversationButton = root.querySelector('[data-chat-new]');
  let config = null;
  let session = null;
  let conversation = null;
  let cursor = 0;
  let oldestCursor = 0;
  let polling = false;
  let pollTimer = 0;
  let paused = false;
  let unseenCount = 0;
  let turnstileWidget = null;
  let turnstileToken = '';
  let sending = false;
  let notificationEnabled = false;
  let notificationAudio = null;
  let newChatConfirmTimer = 0;
  const baseDocumentTitle = document.title;

  try { notificationEnabled = localStorage.getItem('peps-chat-sound-enabled') === 'true'; } catch { /* Sound can still be enabled for this tab. */ }

  const resetTurnstileChallenge = () => {
    turnstileToken = '';
    if (turnstileWidget === null || !window.turnstile?.reset) return;
    try { window.turnstile.reset(turnstileWidget); } catch { /* The form remains usable if Turnstile is unavailable. */ }
  };

  const updateSoundButton = () => {
    if (!soundButton) return;
    soundButton.setAttribute('aria-pressed', String(notificationEnabled));
    soundButton.setAttribute('aria-label', `${notificationEnabled ? 'ปิด' : 'เปิด'}เสียงแจ้งเตือน`);
    soundButton.title = `${notificationEnabled ? 'ปิด' : 'เปิด'}เสียงแจ้งเตือน`;
    soundButton.dataset.enabled = String(notificationEnabled);
    soundButton.textContent = notificationEnabled ? '♫' : '♪';
  };

  const unlockNotificationAudio = async () => {
    if (!notificationEnabled) return false;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return false;
    try {
      notificationAudio ||= new AudioContextClass();
      if (notificationAudio.state === 'suspended') await notificationAudio.resume();
      return notificationAudio.state === 'running';
    } catch {
      return false;
    }
  };

  const playNotificationSound = async () => {
    if (!(await unlockNotificationAudio())) return;
    const startAt = notificationAudio.currentTime;
    for (const [frequency, offset] of [[784, 0], [988, 0.13]]) {
      const oscillator = notificationAudio.createOscillator();
      const gain = notificationAudio.createGain();
      const toneStart = startAt + offset;
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(frequency, toneStart);
      gain.gain.setValueAtTime(0.0001, toneStart);
      gain.gain.exponentialRampToValueAtTime(0.055, toneStart + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, toneStart + 0.15);
      oscillator.connect(gain);
      gain.connect(notificationAudio.destination);
      oscillator.start(toneStart);
      oscillator.stop(toneStart + 0.16);
    }
  };

  updateSoundButton();
  soundButton?.addEventListener('click', async () => {
    notificationEnabled = !notificationEnabled;
    try { localStorage.setItem('peps-chat-sound-enabled', String(notificationEnabled)); } catch { /* Keep the choice for this tab. */ }
    updateSoundButton();
    if (notificationEnabled && !(await unlockNotificationAudio())) {
      soundButton.title = 'เสียงแจ้งเตือนจะเริ่มเมื่อเบราว์เซอร์อนุญาตเสียง';
    }
  });
  const unlockOnInteraction = () => { void unlockNotificationAudio(); };
  document.addEventListener('pointerdown', unlockOnInteraction, { once: true });
  document.addEventListener('keydown', unlockOnInteraction, { once: true });

  const setStatus = (message, state = '') => {
    configStatus.textContent = message;
    configStatus.dataset.state = state;
  };

  const setDelivery = (message, state = '') => {
    delivery.textContent = message;
    delivery.dataset.state = state;
  };

  const setChatBadge = (label, state = '') => {
    if (!chatBadge) return;
    const dot = chatBadge.querySelector('i') || document.createElement('i');
    chatBadge.replaceChildren(dot, document.createTextNode(` ${label}`));
    chatBadge.dataset.state = state;
  };

  const clearUnread = () => {
    unseenCount = 0;
    if (newMessages) newMessages.hidden = true;
    if (unreadBadge) unreadBadge.hidden = true;
    if (document.title !== baseDocumentTitle) document.title = baseDocumentTitle;
  };

  const resetNewChatConfirm = () => {
    window.clearTimeout(newChatConfirmTimer);
    if (!newConversationButton) return;
    newConversationButton.dataset.confirming = 'false';
    newConversationButton.textContent = 'เริ่มเรื่องใหม่';
  };

  const resetForDeletedTopic = () => {
    window.clearTimeout(pollTimer);
    conversation = null;
    cursor = 0;
    oldestCursor = 0;
    messageById.clear();
    messages.replaceChildren();
    newMessages.hidden = true;
    unreadBadge.hidden = true;
    unseenCount = 0;
    paused = false;
    root.hidden = true;
    minimized.hidden = true;
    form.dataset.chatActive = 'false';
    resetTurnstileChallenge();
    fields.name.value = '';
    fields.jobType.value = '';
    fields.date.value = '';
    fields.firstMessage.value = '';
    fields.message.value = '';
    historyButton.hidden = true;
    historyButton.disabled = false;
    newConversationButton.hidden = true;
    saveLinkButton.disabled = false;
    saveLinkLabel.textContent = 'บันทึกลิงก์กลับมาคุยต่อ';
    saveLinkButton.dataset.saved = 'false';
    revokeLinkButton.hidden = true;
    setDelivery('');
    setStatus('ทีมลบห้องแชตเดิมแล้ว กรอกข้อมูลเพื่อเริ่มคุยใหม่ได้เลย', 'success');
  };

  const handleDeletedConversation = (error) => {
    if (error?.status !== 410 && error?.message !== 'conversation_deleted') return false;
    resetForDeletedTopic();
    return true;
  };

  const request = async (path, options = {}) => {
    const response = await fetch(`${api}${path}`, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
      headers: { ...(options.body ? { 'content-type': 'application/json' } : {}), ...options.headers }
    });
    let data = {};
    try { data = await response.json(); } catch { /* The caller receives a generic error below. */ }
    if (!response.ok) {
      const error = new Error(data.error || 'request_failed');
      error.status = response.status;
      throw error;
    }
    return data;
  };

  const post = (path, payload) => request(path, { method: 'POST', body: JSON.stringify(payload) });
  const makeId = () => {
    if (typeof window.crypto?.randomUUID === 'function') return window.crypto.randomUUID();
    const bytes = new Uint8Array(16);
    if (window.crypto?.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  };

  const thaiDate = (seconds) => {
    if (!Number.isFinite(Number(seconds))) return '';
    return new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })
      .format(new Date(Number(seconds) * 1000));
  };

  const deliveryLabel = (state) => ({
    queued: 'บันทึกแล้ว กำลังส่งให้ทีม',
    sending: 'กำลังส่งให้ทีม',
    sent: 'ส่งให้ทีมแล้ว',
    failed: 'ส่งไม่สำเร็จ ลองส่งอีกครั้งได้',
    uncertain: 'กำลังตรวจสอบสถานะการส่ง'
  })[state] || '';

  const createMessageNode = (message) => {
    const article = document.createElement('article');
    article.className = 'peps-chat-message';
    article.dataset.sender = message.sender;
    article.dataset.messageId = String(message.id);
    const body = document.createElement('div');
    body.className = 'peps-chat-message-body';
    body.textContent = message.text;
    const meta = document.createElement('div');
    meta.className = 'peps-chat-message-meta';
    const name = document.createElement('span');
    name.textContent = message.sender === 'team' ? 'PepsProduction' : message.sender === 'system' ? 'สถานะ' : 'คุณ';
    const time = document.createElement('time');
    time.textContent = thaiDate(message.created_at);
    time.dateTime = new Date(Number(message.created_at) * 1000).toISOString();
    meta.append(name, time);
    if (message.sender === 'customer') {
      const state = document.createElement('span');
      state.dataset.deliveryState = 'true';
      state.textContent = deliveryLabel(message.delivery_state);
      meta.append(state);
    }
    article.append(body, meta);
    return article;
  };

  const atBottom = () => messages.scrollHeight - messages.scrollTop - messages.clientHeight < 72;

  const addMessages = (items, { prepend = false, notifyTeam = false } = {}) => {
    const wasAtBottom = atBottom();
    const oldHeight = messages.scrollHeight;
    const fragment = document.createDocumentFragment();
    const added = [];
    for (const item of items) {
      const existing = messageById.get(Number(item.id));
      if (existing) {
        const state = existing.querySelector('[data-delivery-state]');
        if (state) state.textContent = deliveryLabel(item.delivery_state);
        continue;
      }
      const node = createMessageNode(item);
      messageById.set(Number(item.id), node);
      fragment.append(node);
      added.push({ item, node });
      cursor = Math.max(cursor, Number(item.id) || 0);
      oldestCursor = oldestCursor ? Math.min(oldestCursor, Number(item.id) || oldestCursor) : Number(item.id) || 0;
    }
    if (prepend) messages.prepend(fragment);
    else messages.append(fragment);
    if (prepend) messages.scrollTop += messages.scrollHeight - oldHeight;
    else if (wasAtBottom && !paused) messages.scrollTop = messages.scrollHeight;
      else if (added.length && !prepend) {
      unseenCount += added.length;
      newMessages.hidden = false;
      newMessages.querySelector('button').textContent = `มีข้อความใหม่ ${unseenCount} รายการ — ไปท้ายแชต`;
      unreadBadge.hidden = false;
      unreadBadge.textContent = String(unseenCount);
    }
    updateDeliveryState();
    if (notifyTeam && !prepend && added.some(({ item }) => item.sender === 'team')) {
      void playNotificationSound();
      if (document.hidden || paused) {
        const badgeCount = Math.max(1, unseenCount);
        document.title = `(${badgeCount}) ทีมตอบกลับแล้ว · ${baseDocumentTitle}`;
      }
    }
  };

  const updateDeliveryState = (pendingStatuses = []) => {
    for (const pending of pendingStatuses) {
      const node = messageById.get(Number(pending.id));
      const state = node?.querySelector('[data-delivery-state]');
      if (state) state.textContent = deliveryLabel(pending.delivery_state);
    }
  };

  const updateConversation = (value, availability) => {
    conversation = value;
    chatTitle.textContent = 'คุยกับทีม PepsProduction';
    chatRef.textContent = `${value.display_name || fields.name.value || 'ลูกค้า'} · #${value.display_ref || ''}`;
    const isAvailable = availability === 'available';
    teamState.textContent = isAvailable ? 'ทีมพร้อมตอบ' : 'ฝากข้อความไว้ได้';
    teamState.dataset.available = String(isAvailable);
    setChatBadge(isAvailable ? 'TEAM ONLINE' : 'LEAVE A MESSAGE', isAvailable ? 'available' : 'away');
    const closed = value.state === 'closed';
    if (newConversationButton) newConversationButton.hidden = false;
    fields.message.disabled = closed;
    sendButton.disabled = closed;
    setDelivery(closed ? 'เคสนี้ปิดแล้ว คุณยังอ่านย้อนหลังได้ หรือเริ่มเรื่องใหม่ได้' :
      value.topic_state === 'pending' ? 'เชื่อมต่อทีมอยู่ ข้อความแรกถูกบันทึกแล้ว' :
        value.topic_state === 'uncertain' ? 'ทีมได้รับคำขอแล้ว กำลังตรวจสอบการเชื่อมต่อ Telegram' :
          value.topic_state === 'failed' ? 'ส่งให้ทีมไม่สำเร็จ ใช้ LINE ติดต่อทีมได้เลย' : 'ข้อความจะส่งให้ทีมผ่าน Telegram',
    value.topic_state === 'uncertain' || value.topic_state === 'failed' ? 'error' : '');
  };

  const fetchMessages = async ({ older = false, notifyTeam = false } = {}) => {
    if (!conversation) return;
    const params = new URLSearchParams();
    if (older && oldestCursor) params.set('before', String(oldestCursor));
    else params.set('after', String(older ? 0 : cursor));
    let data;
    try {
      data = await request(`/conversations/${conversation.id}/messages?${params}`);
    } catch (error) {
      if (handleDeletedConversation(error)) return false;
      throw error;
    }
    const items = data.messages || [];
    if (older) addMessages(items, { prepend: true });
    else addMessages(items, { notifyTeam });
    updateDeliveryState(data.pendingStatuses || []);
    updateConversation(data.conversation, data.availability);
    historyButton.hidden = !data.hasMore || !oldestCursor;
    return true;
  };

  const showConversation = async (value) => {
    conversation = value;
    cursor = 0;
    oldestCursor = 0;
    messageById.clear();
    messages.replaceChildren();
    newMessages.hidden = true;
    unreadBadge.hidden = true;
    unseenCount = 0;
    paused = false;
    form.dataset.chatActive = 'true';
    root.hidden = false;
    minimized.hidden = true;
    if (!await fetchMessages()) return;
    if (!conversation) return;
    root.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'nearest' });
    schedulePoll(1000);
  };

  const intakePayload = () => {
    const summaryLines = window.PepsBookingBrief?.getSummaryLines?.() || [];
    const baseNote = fields.firstMessage.value.trim();
    const composed = summaryLines.length
      ? `${summaryLines.join('\n')}\n\n${baseNote}`
      : baseNote;
    return {
      name: fields.name.value.trim(),
      jobType: fields.jobType.value,
      eventDate: fields.date.value,
      message: composed.slice(0, 2000),
      clientRequestId: makeId(),
      turnstileToken
    };
  };

  const getChallengeToken = async () => {
    if (!config.turnstileSiteKey) return '';
    if (turnstileToken) return turnstileToken;
    await new Promise((resolve) => window.setTimeout(resolve, 250));
    return turnstileToken;
  };

  const startChat = async () => {
    if (!fields.name.value.trim()) {
      fields.name.focus();
      setStatus('กรุณาใส่ชื่อที่ให้ทีมเรียกก่อนเริ่มแชต', 'error');
      return;
    }
    if (!fields.firstMessage.value.trim()) {
      fields.firstMessage.focus();
      setStatus('พิมพ์ข้อความแรกก่อนเริ่มแชต', 'error');
      return;
    }
    if (!fields.firstMessage.reportValidity()) return;
    startButton.disabled = true;
    const oldLabel = startButton.textContent;
    startButton.textContent = 'กำลังเริ่มแชต...';
    try {
      const token = await getChallengeToken();
      if (config.turnstileSiteKey && !token) throw new Error('challenge_required');
      if (!session?.authenticated) session = await post('/session', { turnstileToken: token });
      const data = await post('/conversations', { ...intakePayload(), turnstileToken: token });
      window.PepsAnalytics?.track('conversion', 'chat_started', fields.jobType.value || 'เริ่มแชตกับทีม');
      fields.firstMessage.value = '';
      await showConversation(data.conversation);
    } catch (error) {
      if (error.message === 'challenge_required') resetTurnstileChallenge();
      const message = error.message === 'challenge_required'
        ? 'กรุณายืนยัน Cloudflare Turnstile ก่อนเริ่มแชต'
        : error.message === 'rate_limited'
          ? 'เริ่มแชตหลายครั้งเกินไป รอสักครู่แล้วลองใหม่'
          : 'เริ่มแชตไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง หรือใช้ LINE ได้เลย';
      setStatus(message, 'error');
    } finally {
      startButton.disabled = false;
      startButton.textContent = oldLabel;
    }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    if (sending || !conversation || conversation.state === 'closed') return;
    const text = fields.message.value.trim();
    if (!text || text.length > 2000) return;
    sending = true;
    sendButton.disabled = true;
    const clientMessageId = makeId();
    const tempId = `pending-${clientMessageId}`;
    const optimistic = { id: tempId, sender: 'customer', text, delivery_state: 'sending', created_at: Date.now() / 1000 };
    const node = createMessageNode(optimistic);
    node.dataset.messageId = tempId;
    messages.append(node);
    fields.message.value = '';
    messages.scrollTop = messages.scrollHeight;
    const sendAttempt = async (retryButton = null) => {
      if (!conversation || conversation.state === 'closed') return;
      if (retryButton) {
        if (sending) return;
        sending = true;
        sendButton.disabled = true;
        retryButton.disabled = true;
      }
      try {
        await post(`/conversations/${conversation.id}/messages`, { text, clientMessageId });
        window.PepsAnalytics?.track('conversion', 'chat_message_sent', 'ส่งข้อความในแชต');
        messageById.delete(tempId);
        node.remove();
        retryButton?.remove();
        if (await fetchMessages()) setDelivery('บันทึกข้อความแล้ว กำลังส่งให้ทีม', '');
      } catch (error) {
        if (handleDeletedConversation(error)) {
          messageById.delete(tempId);
          node.remove();
          retryButton?.remove();
          return;
        }
        node.dataset.sendFailed = 'true';
        const state = node.querySelector('[data-delivery-state]');
        if (state) state.textContent = 'ส่งไม่สำเร็จ';
        if (retryButton) {
          retryButton.disabled = false;
        } else {
          const retry = document.createElement('button');
          retry.type = 'button';
          retry.className = 'peps-chat-retry';
          retry.textContent = 'ลองส่งอีกครั้ง';
          retry.addEventListener('click', () => sendAttempt(retry));
          node.append(retry);
        }
        setDelivery(error.status === 409 ? 'เคสนี้ปิดแล้ว' : 'ส่งข้อความไม่สำเร็จ ลองส่งอีกครั้ง', 'error');
      } finally {
        sending = false;
        sendButton.disabled = conversation?.state === 'closed';
      }
    };
    await sendAttempt();
  };

  const schedulePoll = (delay) => {
    window.clearTimeout(pollTimer);
    if (!conversation || document.visibilityState !== 'visible') return;
    pollTimer = window.setTimeout(async () => {
      if (polling || document.visibilityState !== 'visible') return schedulePoll(15000);
      polling = true;
      try {
        if (await fetchMessages({ notifyTeam: true })) schedulePoll(paused ? 15000 : 2000);
      } catch {
        setDelivery('กำลังเชื่อมต่อใหม่…', 'error');
        schedulePoll(8000);
      } finally {
        polling = false;
      }
    }, delay);
  };

  const loadSession = async () => {
    session = await request('/session');
    const latest = (session.conversations || []).find((item) => item.state === 'open') || session.conversations?.[0];
    if (latest) await showConversation(latest);
  };

  const recoverFromFragment = async () => {
    const match = location.hash.match(/^#chat-recover=([a-f0-9]{64})$/i);
    if (!match) return false;
    const token = match[1];
    history.replaceState(history.state, '', `${location.pathname}${location.search}`);
    setStatus('กำลังกู้คืนบทสนทนา…');
    try {
      const data = await post('/recover', { token });
      session = { authenticated: true, conversations: [] };
      const list = await request('/session');
      session = list;
      const recovered = (list.conversations || []).find((item) => item.id === data.conversationId);
      if (recovered) await showConversation(recovered);
      return true;
    } catch (error) {
      if (!handleDeletedConversation(error)) setStatus('ลิงก์กลับมาคุยต่อไม่ถูกต้องหรือหมดอายุแล้ว', 'error');
      return true;
    }
  };

  const loadTurnstile = async (siteKey) => {
    if (!challengeBox || !siteKey) return;
    challengeBox.hidden = false;
    if (!document.querySelector('script[data-chat-turnstile]')) {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.dataset.chatTurnstile = 'true';
      document.head.append(script);
    }
    for (let attempt = 0; attempt < 40 && !window.turnstile; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 250));
    }
    if (!window.turnstile || turnstileWidget !== null) return;
    turnstileWidget = window.turnstile.render(challengeBox, {
      sitekey: siteKey,
      callback: (token) => { turnstileToken = token; },
      'expired-callback': () => { turnstileToken = ''; },
      'error-callback': () => { turnstileToken = ''; }
    });
  };

  const copyText = async (value) => {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.append(textarea);
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    if (!copied) throw new Error('clipboard_unavailable');
  };

  startButton.addEventListener('click', startChat);
  composer.addEventListener('submit', sendMessage);
  fields.message.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      composer.requestSubmit();
    }
  });
  root.querySelector('[data-chat-minimize]').addEventListener('click', () => {
    paused = true;
    root.hidden = true;
    minimized.hidden = false;
    schedulePoll(15000);
  });
  historyButton.addEventListener('click', async () => {
    if (!oldestCursor) return;
    historyButton.disabled = true;
    try {
      await fetchMessages({ older: true });
    } catch {
      setDelivery('โหลดข้อความก่อนหน้าไม่สำเร็จ ลองอีกครั้ง', 'error');
    } finally {
      historyButton.disabled = false;
    }
  });
  form.querySelector('[data-chat-open]').addEventListener('click', () => {
    paused = false;
    root.hidden = false;
    minimized.hidden = true;
    messages.scrollTop = messages.scrollHeight;
    clearUnread();
    schedulePoll(0);
    fields.message.focus();
  });
  messages.addEventListener('scroll', () => {
    if (unseenCount > 0 && atBottom()) clearUnread();
  }, { passive: true });
  newMessages?.querySelector('button')?.addEventListener('click', () => {
    messages.scrollTop = messages.scrollHeight;
    clearUnread();
  });
  newConversationButton?.addEventListener('click', () => {
    if (!conversation) return;
    if (conversation.state !== 'closed' && newConversationButton.dataset.confirming !== 'true') {
      newConversationButton.dataset.confirming = 'true';
      newConversationButton.textContent = 'คลิกอีกครั้งเพื่อเริ่มเรื่องใหม่';
      window.clearTimeout(newChatConfirmTimer);
      newChatConfirmTimer = window.setTimeout(resetNewChatConfirm, 4500);
      return;
    }
    resetNewChatConfirm();
    window.clearTimeout(pollTimer);
    conversation = null;
    root.hidden = true;
    minimized.hidden = true;
    form.dataset.chatActive = 'false';
    clearUnread();
    resetTurnstileChallenge();
    fields.firstMessage.value = '';
    fields.firstMessage.focus();
    setStatus('กรอกข้อความเพื่อเริ่มบทสนทนาใหม่ได้เลย');
  });
  saveLinkButton.addEventListener('click', async () => {
    if (!conversation) return;
    saveLinkButton.disabled = true;
    try {
      const data = await post(`/conversations/${conversation.id}/recovery`, {});
      await copyText(data.recoveryUrl);
      saveLinkLabel.textContent = 'คัดลอกลิงก์แล้ว';
      saveLinkButton.dataset.saved = 'true';
      revokeLinkButton.hidden = false;
      setDelivery('ลิงก์นี้เปิดแชตได้ ควรเก็บไว้ส่วนตัว', '');
    } catch (error) {
      if (handleDeletedConversation(error)) return;
      setDelivery('สร้างหรือคัดลอกลิงก์ไม่สำเร็จ ลองอีกครั้ง', 'error');
    } finally {
      saveLinkButton.disabled = false;
    }
  });
  revokeLinkButton?.addEventListener('click', async () => {
    if (!conversation) return;
    try {
      await request(`/conversations/${conversation.id}/recovery`, { method: 'DELETE' });
      revokeLinkButton.hidden = true;
      saveLinkLabel.textContent = 'บันทึกลิงก์กลับมาคุยต่อ';
      saveLinkButton.dataset.saved = 'false';
      setDelivery('เพิกถอนลิงก์กู้คืนแล้ว', '');
    } catch (error) {
      if (handleDeletedConversation(error)) return;
      setDelivery('เพิกถอนลิงก์ไม่สำเร็จ ลองอีกครั้ง', 'error');
    }
  });
  window.addEventListener('pagehide', () => window.clearTimeout(pollTimer));
  window.addEventListener('pageshow', () => { if (conversation) schedulePoll(0); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && conversation) {
      if (!paused && atBottom()) clearUnread();
      schedulePoll(0);
    } else window.clearTimeout(pollTimer);
  });

  (async () => {
    try {
      config = await request('/config');
      if (!config.enabled) {
        setStatus('แชตออนไลน์กำลังเตรียมระบบ ใช้ LINE หรือคัดลอกข้อความได้ทันที');
        setChatBadge('LINE / COPY', 'away');
        startButton.title = 'ระบบแชตยังไม่เปิดใช้งาน';
        return;
      }
      startButton.disabled = false;
      setChatBadge(config.availability === 'available' ? 'TEAM ONLINE' : 'LEAVE A MESSAGE', config.availability === 'available' ? 'available' : 'away');
      if (config.turnstileSiteKey) await loadTurnstile(config.turnstileSiteKey);
      if (await recoverFromFragment()) return;
      await loadSession();
      if (!conversation) setStatus(config.availability === 'available' ? 'ทีมพร้อมรับแชต' : 'ทีมอาจตอบช้า ฝากข้อความไว้ได้');
    } catch {
      setChatBadge('OFFLINE', 'away');
      setStatus('เชื่อมต่อแชตไม่ได้ในขณะนี้ ใช้ LINE หรือคัดลอกข้อความได้เลย');
    }
  })();
})();
