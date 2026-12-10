(() => {
  const menuButton = document.querySelector('.menu-toggle');
  const menu = document.querySelector('#site-nav');
  const year = new Date().getFullYear();

  document.querySelectorAll('[data-year]').forEach((node) => {
    node.textContent = String(year);
  });
  const scheduleYear = document.querySelector('[data-schedule-year]');
  if (scheduleYear) scheduleYear.textContent = String(year);

  if (menuButton && menu) {
    const closeMenu = () => {
      menuButton.setAttribute('aria-expanded', 'false');
      menuButton.setAttribute('aria-label', 'เปิดเมนู');
      menu.classList.remove('is-open');
      document.body.classList.remove('menu-open');
    };

    menuButton.addEventListener('click', () => {
      const isOpen = menuButton.getAttribute('aria-expanded') === 'true';
      menuButton.setAttribute('aria-expanded', String(!isOpen));
      menuButton.setAttribute('aria-label', isOpen ? 'เปิดเมนู' : 'ปิดเมนู');
      menu.classList.toggle('is-open', !isOpen);
      document.body.classList.toggle('menu-open', !isOpen && window.matchMedia('(max-width: 850px)').matches);
    });

    menu.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeMenu));
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeMenu();
    });
    window.addEventListener('resize', () => {
      if (!window.matchMedia('(max-width: 850px)').matches) closeMenu();
    });
  }

  const safeHttpsUrl = (value) => {
    try {
      const url = new URL(value, window.location.href);
      return url.protocol === 'https:' ? url.href : '';
    } catch {
      return '';
    }
  };

  const text = (tag, value, className) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.textContent = value || '';
    return node;
  };

  /* Accessible Modal (Video Lightbox + Launcher Changelog) */
  const modalRoot = document.querySelector('[data-media-modal]');
  const modalKicker = modalRoot?.querySelector('[data-media-modal-kicker]');
  const modalTitle = modalRoot?.querySelector('[data-media-modal-title]');
  const modalBody = modalRoot?.querySelector('[data-media-modal-body]');
  const modalFoot = modalRoot?.querySelector('[data-media-modal-foot]');
  let modalReturnFocus = null;

  const closeModal = () => {
    if (!modalRoot || modalRoot.hidden) return;
    modalRoot.hidden = true;
    document.body.classList.remove('modal-open');
    modalBody?.replaceChildren();
    modalFoot?.replaceChildren();
    if (modalReturnFocus instanceof HTMLElement) modalReturnFocus.focus();
    modalReturnFocus = null;
  };

  if (modalRoot) {
    modalRoot.querySelectorAll('[data-media-modal-close]').forEach((el) => {
      el.addEventListener('click', closeModal);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !modalRoot.hidden) closeModal();
    });
  }

  const openModal = ({ kicker, title, bodyNodes, footNodes }) => {
    if (!modalRoot || !modalBody || !modalFoot || !modalTitle || !modalKicker) return;
    modalReturnFocus = document.activeElement;
    modalKicker.textContent = kicker || 'PEPSPRODUCTION';
    modalTitle.textContent = title || '';
    modalBody.replaceChildren(...(bodyNodes || []));
    modalFoot.replaceChildren(...(footNodes || []));
    modalRoot.hidden = false;
    document.body.classList.add('modal-open');
    modalRoot.querySelector('.media-modal-close')?.focus();
  };

  const youtubeId = (record) => {
    if (/^[a-zA-Z0-9_-]{11}$/.test(record?.videoId || '')) return record.videoId;
    if (/^[a-zA-Z0-9_-]{11}$/.test(record?.youtubeId || '')) return record.youtubeId;
    const safeUrl = safeHttpsUrl(record?.url);
    if (!safeUrl) return '';
    try {
      const url = new URL(safeUrl);
      if (url.hostname === 'youtu.be') return url.pathname.slice(1).split('/')[0] || '';
      if (url.hostname === 'youtube.com' || url.hostname === 'www.youtube.com' || url.hostname === 'm.youtube.com') {
        return url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]{11})/)?.[1] || '';
      }
    } catch { /* Ignore malformed URLs. */ }
    return '';
  };

  const openVideoModal = ({ title, videoId, url, kicker = 'VIDEO PREVIEW', trackId = 'portfolio_modal_open' }) => {
    if (!videoId) return;
    const playerWrap = document.createElement('div');
    playerWrap.className = 'media-modal-video';
    const frame = document.createElement('iframe');
    frame.title = title || 'วิดีโอจาก PepsProduction';
    frame.src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    frame.allowFullscreen = true;
    playerWrap.append(frame);

    const foot = [text('span', 'รับชมผ่าน YouTube No-Cookie Embed', 'portfolio-footer-note')];
    const safeUrl = safeHttpsUrl(url || `https://www.youtube.com/watch?v=${videoId}`);
    if (safeUrl) {
      const link = text('a', 'เปิดบน YouTube ↗', 'text-link');
      link.href = safeUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      foot.push(link);
    }
    window.PepsAnalytics?.track('conversion', trackId, title || videoId);
    openModal({ kicker, title, bodyNodes: [playerWrap], footNodes: foot });
  };

  /* Launcher Release State & Auto-Sync */
  const launcherState = {
    version: '2.7.2',
    size: 'ประมาณ 183 MiB',
    downloadUrl: 'https://github.com/pepsproduction/pepslive-dock/releases/download/v2.7.2/PepsLiveTool-Setup-2.7.2.exe',
    releaseUrl: 'https://github.com/pepsproduction/pepslive-dock/releases',
    publishedAt: '',
    notes: ''
  };

  const applyLauncherState = () => {
    const safeDownload = safeHttpsUrl(launcherState.downloadUrl);
    if (safeDownload) {
      document.querySelectorAll('[data-launcher-download]').forEach((link) => { link.href = safeDownload; });
    }
    if (launcherState.version) {
      document.querySelectorAll('[data-launcher-version]').forEach((node) => { node.textContent = launcherState.version; });
    }
    if (launcherState.size) {
      document.querySelectorAll('[data-launcher-size]').forEach((node) => { node.textContent = launcherState.size; });
    }
  };

  const openChangelogModal = () => {
    const wrap = document.createElement('div');
    wrap.className = 'media-modal-changelog';
    const meta = document.createElement('div');
    meta.className = 'media-modal-changelog-meta';
    meta.append(text('span', `เวอร์ชัน ${launcherState.version}`));
    if (launcherState.size) meta.append(text('span', `· ขนาดไฟล์ ${launcherState.size}`));
    if (launcherState.publishedAt) {
      const published = new Date(launcherState.publishedAt);
      if (!Number.isNaN(published.getTime())) {
        meta.append(text('span', `· เผยแพร่ ${new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeZone: 'Asia/Bangkok' }).format(published)}`));
      }
    }
    wrap.append(meta);
    const notesBox = document.createElement('pre');
    notesBox.textContent = launcherState.notes
      || 'ศูนย์รวมโปรแกรม PepsLive สำหรับงานถ่ายทอดสดกีฬาและ OBS Studio ติดตั้งและอัปเดตเครื่องมือทั้งหมดได้จากจุดเดียว รองรับ Windows 10/11';
    wrap.append(notesBox);

    const foot = [];
    const safeRelease = safeHttpsUrl(launcherState.releaseUrl);
    if (safeRelease) {
      const ghLink = text('a', 'ดูหน้า GitHub Release ↗', 'text-link');
      ghLink.href = safeRelease;
      ghLink.target = '_blank';
      ghLink.rel = 'noopener noreferrer';
      foot.push(ghLink);
    }
    const safeDownload = safeHttpsUrl(launcherState.downloadUrl);
    if (safeDownload) {
      const dl = text('a', `ดาวน์โหลด v${launcherState.version} ↓`, 'button button-download');
      dl.href = safeDownload;
      dl.target = '_blank';
      dl.rel = 'noopener noreferrer';
      foot.push(dl);
    }
    window.PepsAnalytics?.track('conversion', 'launcher_changelog', `PepsTool Launcher v${launcherState.version}`);
    openModal({
      kicker: 'PEPSTOOL LAUNCHER · RELEASE NOTES',
      title: `PepsTool Launcher v${launcherState.version}`,
      bodyNodes: [wrap],
      footNodes: foot
    });
  };

  document.querySelectorAll('[data-launcher-changelog-open]').forEach((button) => {
    button.addEventListener('click', openChangelogModal);
  });

  const loadLauncherRelease = async () => {
    try {
      const response = await fetch('/api/launcher-release', { cache: 'no-cache' });
      if (!response.ok) return;
      const release = await response.json();
      if (release?.connected !== true) return;
      if (release.version) launcherState.version = release.version;
      if (release.size) launcherState.size = release.size;
      if (release.downloadUrl) launcherState.downloadUrl = release.downloadUrl;
      if (release.releaseUrl) launcherState.releaseUrl = release.releaseUrl;
      if (release.publishedAt) launcherState.publishedAt = release.publishedAt;
      if (release.notes) launcherState.notes = release.notes;
      applyLauncherState();
    } catch { /* Keep site-content.json fallback seamlessly. */ }
  };

  /* Visitor Counter */
  const visitorCountNode = document.querySelector('[data-visitor-number]');
  const loadVisitorCount = async () => {
    if (!visitorCountNode) return;
    const countCacheKey = 'pepslive-counter-last-pepslive-tools';
    const fallbackCount = 1309;
    const formatVisitorCount = (value) => new Intl.NumberFormat('th-TH').format(Math.max(fallbackCount, value));
    const createId = () => window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    let lastKnown = fallbackCount;
    let visitorKey = '';
    try {
      const cached = Number(window.localStorage.getItem(countCacheKey));
      if (Number.isSafeInteger(cached) && cached > lastKnown) lastKnown = cached;
      visitorKey = window.localStorage.getItem('pepslive-visitor-id') || '';
      if (!visitorKey) {
        visitorKey = createId();
        window.localStorage.setItem('pepslive-visitor-id', visitorKey);
      }
    } catch {
      try {
        visitorKey = window.sessionStorage.getItem('pepslive-visitor-session-id') || '';
        if (!visitorKey) {
          visitorKey = createId();
          window.sessionStorage.setItem('pepslive-visitor-session-id', visitorKey);
        }
      } catch {
        visitorKey = createId();
      }
    }

    visitorCountNode.textContent = formatVisitorCount(lastKnown);
    if (navigator.doNotTrack === '1' || !visitorKey) return;

    const visitKey = `${visitorKey}:${new Date().toISOString().slice(0, 10)}`;
    try {
      const response = await fetch('/api/visitor', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ visitorKey, visitKey, page: location.pathname || '/' }),
        cache: 'no-store',
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) throw new Error('visitor_counter_unavailable');
      const payload = await response.json();
      const count = Number(payload.count);
      if (payload.ok !== true || !Number.isSafeInteger(count) || count < 0) throw new Error('visitor_count_invalid');
      lastKnown = Math.max(lastKnown, count);
      visitorCountNode.textContent = formatVisitorCount(lastKnown);
      try { window.localStorage.setItem(countCacheKey, String(lastKnown)); } catch { /* Ignore storage quota errors. */ }
    } catch {
      // Keep the last verified count if the upstream analytics sheet is temporarily unavailable.
    }
  };

  /* Date Helpers */
  const formatDate = (value) => {
    if (!value) return '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T05:00:00Z`) : new Date(value);
    return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat('th-TH', {
      day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok'
    }).format(date);
  };

  const formatDateTime = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('th-TH', {
      day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok'
    }).format(date) + ' น.';
  };

  const dateKeyInBangkok = (value) => {
    if (!value) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-CA', {
      year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Bangkok'
    }).formatToParts(date);
    const part = Object.fromEntries(parts.map(({ type, value: item }) => [type, item]));
    return `${part.year}-${part.month}-${part.day}`;
  };

  const dateFromKey = (key) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key || '');
    return match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null;
  };

  const shiftDateKey = (key, days) => {
    const date = dateFromKey(key);
    if (!date) return '';
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };

  const todayKeyInBangkok = () => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  };

  const eventStartKey = (record) => dateKeyInBangkok(record.start || record.date);

  const eventEndKey = (record) => {
    const start = eventStartKey(record);
    const rawEnd = record.end || record.endDate || record.start || record.date;
    const end = dateKeyInBangkok(rawEnd);
    if (!start || !end) return start;
    if (record.allDay && /^\d{4}-\d{2}-\d{2}$/.test(rawEnd)) return shiftDateKey(end, -1);
    const endDate = new Date(rawEnd);
    if (!Number.isNaN(endDate.getTime()) && end > start) {
      const endTime = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
      }).formatToParts(endDate).map(({ type, value }) => [type, value]));
      if (endTime.hour === '00' && endTime.minute === '00' && endTime.second === '00') return shiftDateKey(end, -1);
    }
    return end;
  };

  const monthLabel = (key) => {
    const date = dateFromKey(`${key.slice(0, 7)}-01`);
    return date ? new Intl.DateTimeFormat('th-TH', { month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok' }).format(date) : '';
  };

  const formatScheduleRange = (record) => {
    const startKey = eventStartKey(record);
    const endKey = eventEndKey(record);
    const start = dateFromKey(startKey);
    const end = dateFromKey(endKey);
    if (!start || !end) return '';

    const withYear = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' });
    let label;
    if (startKey === endKey) label = withYear.format(start);
    else if (start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear()) {
      const monthAndYear = new Intl.DateTimeFormat('th-TH', { month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' }).format(start);
      label = `${start.getUTCDate()}–${end.getUTCDate()} ${monthAndYear}`;
    } else label = `${withYear.format(start)} – ${withYear.format(end)}`;

    if (!record.allDay && startKey === endKey) {
      const startTime = new Date(record.start);
      const endTime = new Date(record.end);
      if (!Number.isNaN(startTime.getTime()) && !Number.isNaN(endTime.getTime())) {
        const time = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' });
        label += ` · ${time.format(startTime)}–${time.format(endTime)} น.`;
      }
    }
    return label;
  };

  const makeAction = (label, href) => {
    const safeUrl = safeHttpsUrl(href);
    if (!safeUrl || !label) return null;
    const link = text('a', `${label} ↗`);
    link.href = safeUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  };

  /* Portfolio with Smart Category Filters & Lightbox Preview */
  const portfolioState = { items: [], filter: 'all' };

  const classifyPortfolioItem = (record) => {
    const haystack = `${record.title || ''} ${record.category || ''} ${record.description || ''}`;
    if (/วอลเลย์บอล|volleyball/i.test(haystack)) return 'วอลเลย์บอล';
    if (/ฟุตซอล|futsal/i.test(haystack)) return 'ฟุตซอล';
    if (/บาสเกตบอล|basketball/i.test(haystack)) return 'บาสเกตบอล';
    if (/ฟุตบอล|football|soccer|\bu1[0-9]\b|cup|vip 50/i.test(haystack)) return 'ฟุตบอล';
    if (/ประเพณี|อีเวนต์|event|วิ่ง|ปั่น|วัฒนธรรม|แซนโฎนตา/i.test(haystack)) return 'งานประเพณี / อีเวนต์';
    return 'งานอื่น ๆ';
  };

  const renderPortfolioCards = () => {
    const container = document.querySelector('[data-collection="portfolio"]');
    if (!container || !portfolioState.items.length) return;
    const visibleItems = portfolioState.filter === 'all'
      ? portfolioState.items
      : portfolioState.items.filter((item) => item._filterGroup === portfolioState.filter);
    container.replaceChildren();

    visibleItems.slice(0, 8).forEach((record, index) => {
      const card = document.createElement('article');
      card.className = 'portfolio-card';
      const id = youtubeId(record);

      if (record.image) {
        const imageUrl = safeHttpsUrl(record.image) || (record.image.startsWith('assets/') ? record.image : '');
        if (imageUrl) {
          if (id) {
            const thumbButton = document.createElement('button');
            thumbButton.type = 'button';
            thumbButton.className = 'portfolio-thumb-btn';
            thumbButton.setAttribute('aria-label', `ดูตัวอย่างคลิป ${record.title || ''}`);
            const image = document.createElement('img');
            image.src = imageUrl;
            image.alt = record.imageAlt || record.title || 'ภาพผลงาน';
            image.loading = 'lazy';
            image.decoding = 'async';
            thumbButton.append(image, text('span', '▶ ดูตัวอย่าง', 'portfolio-play-pill'));
            thumbButton.addEventListener('click', () => openVideoModal({
              title: record.title,
              videoId: id,
              url: record.url,
              kicker: `${record._filterGroup} · ${record.duration || 'LIVE REPLAY'}`
            }));
            card.append(thumbButton);
          } else {
            const image = document.createElement('img');
            image.src = imageUrl;
            image.alt = record.imageAlt || record.title || 'ภาพผลงาน';
            image.loading = 'lazy';
            image.decoding = 'async';
            card.append(image);
          }
        }
      }

      const copy = document.createElement('div');
      copy.className = 'portfolio-card-copy';
      copy.append(text('small', `${String(index + 1).padStart(2, '0')} / ${record._filterGroup}${record.duration ? ` · ${record.duration}` : ''}`));
      copy.append(text('h3', record.title));
      if (record.description) copy.append(text('p', record.description));

      const actions = document.createElement('div');
      actions.className = 'portfolio-card-actions';
      if (id) {
        const previewBtn = text('button', 'ดูคลิปที่นี่ ▶', 'portfolio-preview-btn');
        previewBtn.type = 'button';
        previewBtn.addEventListener('click', () => openVideoModal({
          title: record.title,
          videoId: id,
          url: record.url,
          kicker: `${record._filterGroup} · ${record.duration || 'LIVE REPLAY'}`
        }));
        actions.append(previewBtn);
      }
      const ytAction = makeAction('YouTube', record.url);
      if (ytAction) actions.append(ytAction);
      if (actions.childElementCount) copy.append(actions);

      card.append(copy);
      container.append(card);
    });
  };

  const renderPortfolioFilters = () => {
    const bar = document.querySelector('[data-portfolio-filters]');
    if (!bar) return;
    const counts = new Map();
    portfolioState.items.forEach((item) => {
      counts.set(item._filterGroup, (counts.get(item._filterGroup) || 0) + 1);
    });
    if (counts.size < 2) {
      bar.hidden = true;
      return;
    }
    const groups = [['all', `ทั้งหมด (${portfolioState.items.length})`], ...[...counts.entries()].map(([name, count]) => [name, `${name} (${count})`])];
    bar.replaceChildren(...groups.map(([key, label]) => {
      const btn = text('button', label, 'portfolio-filter-btn');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(portfolioState.filter === key));
      btn.addEventListener('click', () => {
        portfolioState.filter = key;
        renderPortfolioFilters();
        renderPortfolioCards();
      });
      return btn;
    }));
    bar.hidden = false;
  };

  const renderPortfolio = (records) => {
    if (!records.length) return;
    portfolioState.items = records.slice(0, 8).map((item) => ({
      ...item,
      _filterGroup: classifyPortfolioItem(item)
    }));
    renderPortfolioFilters();
    renderPortfolioCards();
  };

  const loadPortfolio = async () => {
    for (const url of ['api/youtube-portfolio', 'assets/youtube-portfolio.json']) {
      try {
        const response = await fetch(url, { cache: 'no-cache' });
        if (!response.ok) continue;
        const data = await response.json();
        if (!Array.isArray(data.items) || data.items.length !== 8) continue;
        renderPortfolio(data.items);
        const status = document.querySelector('[data-portfolio-updated]');
        const updated = new Date(data.updatedAt);
        if (status && !Number.isNaN(updated.getTime())) {
          status.textContent = `ข้อมูลจาก YouTube · อัปเดต ${new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' }).format(updated)} น.`;
        }
        return;
      } catch { /* Try the last verified static snapshot. */ }
    }
    const status = document.querySelector('[data-portfolio-updated]');
    if (status) status.textContent = 'โหลดผลงานไม่สำเร็จ · เปิดดูไลฟ์ทั้งหมดบน YouTube ได้';
  };

  /* Broadcasts + Live Now ON AIR Banner */
  const broadcastSeenIds = new Set();
  const showOnAirBanner = (stream) => {
    const banner = document.querySelector('[data-on-air-banner]');
    const titleNode = banner?.querySelector('[data-on-air-title]');
    const watchBtn = banner?.querySelector('[data-on-air-watch]');
    const ytLink = banner?.querySelector('[data-on-air-link]');
    if (!banner || !titleNode || !stream) return;
    const id = youtubeId(stream);
    titleNode.textContent = stream.title || 'กำลังถ่ายทอดสดทาง YouTube PepsProduction';
    const safeUrl = safeHttpsUrl(stream.url);
    if (ytLink && safeUrl) ytLink.href = safeUrl;
    if (watchBtn) {
      watchBtn.hidden = !id;
      watchBtn.onclick = id ? () => openVideoModal({
        title: stream.title,
        videoId: id,
        url: stream.url,
        kicker: 'ON AIR · LIVE NOW',
        trackId: 'live_watch_open'
      }) : null;
    }
    banner.hidden = false;
  };

  const renderBroadcasts = (records, { prepend = false } = {}) => {
    const container = document.querySelector('[data-collection="broadcasts"]');
    if (!container || !records.length) return;
    const fresh = records.filter((record) => {
      const key = record.videoId || `${record.title}:${record.startsAt || record.date || ''}`;
      if (broadcastSeenIds.has(key)) return false;
      broadcastSeenIds.add(key);
      return true;
    });
    if (!fresh.length) return;
    container.querySelector('[data-empty]')?.remove();

    const fragment = document.createDocumentFragment();
    fresh.forEach((record) => {
      const isLive = record.isLive === true || /live now|กำลังถ่ายทอดสด/i.test(record.status || '');
      if (isLive) showOnAirBanner(record);
      const card = document.createElement('article');
      const thumbnailUrl = safeHttpsUrl(record.thumbnail || record.image);
      const hasThumb = Boolean(thumbnailUrl && (record.startsAt || record.startedAt || isLive));
      card.className = `broadcast-card${hasThumb ? ' broadcast-card--youtube' : ''}${isLive ? ' broadcast-card--live' : ''}`;
      if (hasThumb) {
        const thumbnail = document.createElement('img');
        thumbnail.className = 'broadcast-thumbnail';
        thumbnail.src = thumbnailUrl;
        thumbnail.alt = '';
        thumbnail.loading = 'lazy';
        thumbnail.decoding = 'async';
        card.append(thumbnail);
      }
      const body = document.createElement('div');
      body.className = 'broadcast-card-body';
      const dateLabel = isLive
        ? (record.startedAt ? `เริ่มเมื่อ ${formatDateTime(record.startedAt)}` : 'กำลังออนแอร์')
        : (record.startsAt ? formatDateTime(record.startsAt) : formatDate(record.date));
      body.append(text('small', [record.status || (isLive ? '🔴 ON AIR · LIVE NOW' : record.startsAt ? 'YOUTUBE · LIVE UPCOMING' : 'รายการถ่ายทอดสด'), dateLabel].filter(Boolean).join(' · ')));
      body.append(text('h3', record.title));
      body.append(text('p', record.description || (isLive ? 'กำลังถ่ายทอดสดตอนนี้ รับชมได้ทันทีบนเว็บหรือ YouTube' : record.startsAt ? 'กำหนดการนี้ซิงก์จากช่อง YouTube PepsProduction อัตโนมัติ' : '')));

      const actions = document.createElement('div');
      actions.className = 'broadcast-card-actions';
      const id = youtubeId(record);
      if (isLive && id) {
        const watchBtn = text('button', 'รับชมสดบนเว็บ ▶', 'on-air-watch-btn');
        watchBtn.type = 'button';
        watchBtn.addEventListener('click', () => openVideoModal({
          title: record.title,
          videoId: id,
          url: record.url,
          kicker: 'ON AIR · LIVE NOW',
          trackId: 'live_watch_open'
        }));
        actions.append(watchBtn);
      }
      const action = makeAction(record.linkLabel || (isLive ? 'เปิด YouTube สด' : record.startsAt ? 'เปิดหน้าไลฟ์ YouTube' : 'รายละเอียด / รับชม'), record.url);
      if (action) actions.append(action);
      if (actions.childElementCount) body.append(actions);
      card.append(body);
      fragment.append(card);
    });
    if (prepend) container.prepend(fragment);
    else container.append(fragment);
  };

  const loadYoutubeLive = () => {
    fetch('/api/youtube-live', { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (data?.connected === true && Array.isArray(data.streams) && data.streams.length) {
          renderBroadcasts(data.streams, { prepend: true });
        }
      })
      .catch(() => { /* Live sync is optional when offline or unconfigured. */ });
  };

  const loadYoutubeUpcoming = () => {
    fetch('/api/youtube-upcoming', { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (data?.connected === true && Array.isArray(data.streams)) renderBroadcasts(data.streams);
      })
      .catch(() => { /* Upcoming streams remain optional. */ });
  };

  /* Videos */
  const renderVideos = (records) => {
    const container = document.querySelector('[data-collection="videos"]');
    if (!container || !records.length) return;
    container.querySelector('[data-empty]')?.remove();
    container.classList.add('has-items');

    records.forEach((record) => {
      const card = document.createElement('article');
      card.className = 'video-card';
      const player = document.createElement('div');
      player.className = 'video-player';
      const thumbnailUrl = safeHttpsUrl(record.image);
      if (thumbnailUrl) {
        const thumbnail = document.createElement('img');
        thumbnail.className = 'video-thumbnail';
        thumbnail.src = thumbnailUrl;
        thumbnail.alt = '';
        thumbnail.loading = 'lazy';
        thumbnail.decoding = 'async';
        player.append(thumbnail);
      }
      const id = youtubeId(record);
      if (id) {
        const button = text('button', '▶  เล่นคลิป');
        button.type = 'button';
        button.className = 'video-play';
        button.setAttribute('aria-label', `เล่นคลิป ${record.title || 'YouTube'}`);
        button.addEventListener('click', () => {
          const frame = document.createElement('iframe');
          frame.title = record.title || 'วิดีโอจาก PepsProduction';
          frame.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
          frame.loading = 'lazy';
          frame.referrerPolicy = 'strict-origin-when-cross-origin';
          frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
          frame.allowFullscreen = true;
          player.replaceChildren(frame);
        }, { once: true });
        player.append(button);
      }

      const copy = document.createElement('div');
      copy.className = 'video-card-copy';
      copy.append(text('small', record.category || 'PEPSPRODUCTION'));
      copy.append(text('h3', record.title));
      copy.append(text('p', record.description));
      card.append(player, copy);
      container.append(card);
    });
  };

  /* Schedule Calendar */
  const scheduleState = { records: [], month: '', selectedDate: '', source: 'site', updatedAt: '' };
  let scheduleSyncInFlight = false;

  const renderSchedule = (records, source = 'site') => {
    const container = document.querySelector('[data-collection="schedule"]');
    const grid = container?.querySelector('[data-calendar-grid]');
    const list = container?.querySelector('[data-schedule-list]');
    const monthTitle = container?.querySelector('[data-month-label]');
    const agendaTitle = container?.querySelector('[data-agenda-label]');
    const availabilityPill = container?.querySelector('[data-agenda-availability]');
    const empty = container?.querySelector('[data-agenda-empty]');
    if (!container || !grid || !list || !monthTitle || !agendaTitle || !empty) return;

    if (source === 'google' && scheduleState.source !== 'google') scheduleState.month = '';
    scheduleState.records = (Array.isArray(records) ? records : []).filter((record) => (
      record && typeof record.title === 'string' && record.title.trim() && eventStartKey(record) && eventEndKey(record)
    ));
    scheduleState.source = source;

    const status = container.querySelector('[data-schedule-status]');
    const lastUpdatedTime = Number.isFinite(Date.parse(scheduleState.updatedAt))
      ? new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }).format(new Date(scheduleState.updatedAt))
      : '';
    if (status) status.textContent = source === 'google'
      ? `ซิงก์อัตโนมัติทุก 30 วินาที${lastUpdatedTime ? ` · อัปเดต ${lastUpdatedTime} น.` : ''} · เวลาไทย`
      : 'แสดงเฉพาะคิวงานที่เลือกเผยแพร่ · เวลาไทย';

    const todayKey = todayKeyInBangkok();
    if (!scheduleState.month) {
      const upcoming = scheduleState.records.map(eventStartKey).filter((key) => key >= todayKey).sort()[0];
      scheduleState.month = (upcoming || todayKey).slice(0, 7);
    }

    const [yearNumber, monthNumber] = scheduleState.month.split('-').map(Number);
    if (!yearNumber || !monthNumber) return;
    const scheduleYear = container.querySelector('[data-schedule-year]');
    if (scheduleYear) scheduleYear.textContent = String(yearNumber);
    const monthStart = dateFromKey(`${scheduleState.month}-01`);
    const monthEnd = dateFromKey(`${scheduleState.month}-${String(new Date(Date.UTC(yearNumber, monthNumber, 0)).getUTCDate()).padStart(2, '0')}`);
    if (!monthStart || !monthEnd) return;
    monthTitle.textContent = monthLabel(`${scheduleState.month}-01`);

    const todayBtn = container.querySelector('[data-month-today]');
    if (todayBtn) todayBtn.hidden = scheduleState.month === todayKey.slice(0, 7) && !scheduleState.selectedDate;

    const monthFirstKey = `${scheduleState.month}-01`;
    const monthEvents = scheduleState.records.filter((record) => (
      eventEndKey(record) >= monthFirstKey && eventStartKey(record) <= monthEnd.toISOString().slice(0, 10)
    )).sort((a, b) => eventStartKey(a).localeCompare(eventStartKey(b)) || String(a.title).localeCompare(String(b.title), 'th'));

    const eventsByDay = new Map();
    monthEvents.forEach((record) => {
      const start = eventStartKey(record);
      let key = start < monthFirstKey ? monthFirstKey : start;
      const last = eventEndKey(record);
      while (key && key <= last && key.slice(0, 7) === scheduleState.month) {
        eventsByDay.set(key, (eventsByDay.get(key) || 0) + 1);
        key = shiftDateKey(key, 1);
      }
    });

    const firstWeekday = monthStart.getUTCDay();
    const daysInMonth = monthEnd.getUTCDate();
    const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
    grid.replaceChildren();
    for (let cell = 0; cell < cellCount; cell += 1) {
      const day = cell - firstWeekday + 1;
      if (day < 1 || day > daysInMonth) {
        const spacer = document.createElement('span');
        spacer.className = 'calendar-day-spacer';
        spacer.setAttribute('aria-hidden', 'true');
        grid.append(spacer);
        continue;
      }
      const key = `${scheduleState.month}-${String(day).padStart(2, '0')}`;
      const count = eventsByDay.get(key) || 0;
      const button = text('button', '', `calendar-day${count ? ' has-event' : ''}${key === todayKey ? ' is-today' : ''}${key === scheduleState.selectedDate ? ' is-selected' : ''}`);
      button.type = 'button';
      button.setAttribute('aria-pressed', String(key === scheduleState.selectedDate));
      button.setAttribute('aria-label', count ? `${day} มี ${count} คิวงาน` : `${day} ไม่มีคิวงาน`);
      button.append(text('span', String(day), 'calendar-day-number'));
      if (count) button.append(text('span', String(count), 'calendar-event-count'));
      button.addEventListener('click', () => {
        scheduleState.selectedDate = scheduleState.selectedDate === key ? '' : key;
        renderSchedule(scheduleState.records, scheduleState.source);
      });
      grid.append(button);
    }

    agendaTitle.textContent = scheduleState.selectedDate
      ? `คิววันที่ ${formatDate(scheduleState.selectedDate)}`
      : `คิวงานเดือน ${new Intl.DateTimeFormat('th-TH', { month: 'short', timeZone: 'Asia/Bangkok' }).format(monthStart)}`;
    const shownEvents = scheduleState.selectedDate
      ? monthEvents.filter((record) => eventStartKey(record) <= scheduleState.selectedDate && eventEndKey(record) >= scheduleState.selectedDate)
      : monthEvents;

    if (availabilityPill) {
      if (scheduleState.selectedDate) {
        availabilityPill.hidden = false;
        availabilityPill.dataset.state = shownEvents.length ? 'busy' : 'open';
        availabilityPill.textContent = shownEvents.length
          ? `มี ${shownEvents.length} คิวงานที่เผยแพร่ในวันนี้ — สอบถามคิวเพิ่มเติมได้`
          : 'ยังไม่มีคิวงานเผยแพร่ในวันนี้ — สอบถามจองคิวได้เลย';
      } else {
        availabilityPill.hidden = true;
      }
    }

    list.replaceChildren();
    shownEvents.forEach((record) => {
      const item = document.createElement('article');
      item.className = 'schedule-event';
      item.append(text('small', formatScheduleRange(record)));
      item.append(text('h4', record.title));
      list.append(item);
    });
    empty.hidden = shownEvents.length > 0;
    if (shownEvents.length === 0) {
      empty.querySelector('strong').textContent = scheduleState.selectedDate ? 'วันนี้ยังไม่มีคิวงาน' : 'ยังไม่มีคิวงานในเดือนนี้';
      empty.querySelector('p').textContent = 'ติดต่อสอบถามคิวว่างหรือรายละเอียดเพิ่มเติมได้เลย';
    }
    window.PepsBookingState?.updateCalendar({
      month: scheduleState.month,
      selectedDate: scheduleState.selectedDate,
      source: scheduleState.source,
      eventCount: monthEvents.length
    });
  };

  const installScheduleControls = () => {
    const container = document.querySelector('[data-collection="schedule"]');
    if (!container) return;
    const changeMonth = (amount) => {
      if (!/^\d{4}-\d{2}$/.test(scheduleState.month)) return;
      const [yearNumber, monthNumber] = scheduleState.month.split('-').map(Number);
      const date = new Date(Date.UTC(yearNumber, monthNumber - 1 + amount, 1));
      scheduleState.month = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
      scheduleState.selectedDate = '';
      renderSchedule(scheduleState.records, scheduleState.source);
    };
    container.querySelector('[data-month-prev]')?.addEventListener('click', () => changeMonth(-1));
    container.querySelector('[data-month-next]')?.addEventListener('click', () => changeMonth(1));
    container.querySelector('[data-month-today]')?.addEventListener('click', () => {
      scheduleState.month = todayKeyInBangkok().slice(0, 7);
      scheduleState.selectedDate = '';
      renderSchedule(scheduleState.records, scheduleState.source);
    });
    container.querySelector('[data-agenda-all]')?.addEventListener('click', () => {
      scheduleState.selectedDate = '';
      renderSchedule(scheduleState.records, scheduleState.source);
    });
  };

  const refreshGoogleSchedule = async () => {
    if (document.visibilityState === 'hidden' || scheduleSyncInFlight) return;
    scheduleSyncInFlight = true;
    try {
      const response = await fetch('/api/schedule', { cache: 'no-store' });
      if (!response.ok) return;
      const schedule = await response.json();
      if (schedule?.connected === true && Array.isArray(schedule.events)) {
        scheduleState.updatedAt = typeof schedule.updatedAt === 'string' ? schedule.updatedAt : '';
        renderSchedule(schedule.events, 'google');
      }
    } catch { /* Keep the last successful calendar snapshot visible. */ } finally {
      scheduleSyncInFlight = false;
    }
  };

  /* Contact Links */
  const safeContactUrl = (value) => {
    if (typeof value !== 'string') return '';
    if (/^tel:\+?[0-9-]+$/.test(value)) return value;
    return safeHttpsUrl(value);
  };

  const copyToClipboard = async (value) => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return;
    }
    const field = document.createElement('textarea');
    field.value = value;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    if (!copied) throw new Error('copy_failed');
  };

  const contactIconFiles = {
    facebook: 'facebook.svg',
    phone: 'phone.svg',
    tiktok: 'tiktok.svg',
    youtube: 'youtube.svg'
  };

  const renderContactLinks = (records, lineAddFriendUrl) => {
    const container = document.querySelector('[data-contact-links]');
    if (!container) return;
    const lineCard = container.querySelector('[data-line-add-friend]');
    const safeLineUrl = safeHttpsUrl(lineAddFriendUrl);
    if (safeLineUrl) {
      document.querySelectorAll('[data-line-add-friend], [data-inquiry-line]').forEach((link) => {
        link.href = safeLineUrl;
      });
    }
    container.replaceChildren();
    if (lineCard) container.append(lineCard);
    if (!Array.isArray(records)) return;
    records.forEach((record) => {
      if (record.platform === 'line') return;
      const isCopy = record.action === 'copy' && typeof record.value === 'string' && record.value;
      const url = safeContactUrl(record.url);
      if (!url && !isCopy) return;
      const link = document.createElement(isCopy ? 'button' : 'a');
      link.className = `contact-link${isCopy ? ' contact-link-button' : ''}`;
      if (isCopy) {
        link.type = 'button';
        link.addEventListener('click', async () => {
          const action = link.querySelector('.contact-arrow');
          try {
            await copyToClipboard(record.value);
            if (action) action.textContent = 'คัดลอกแล้ว';
            window.setTimeout(() => { if (action) action.textContent = 'คัดลอก'; }, 1800);
          } catch {
            if (action) action.textContent = record.value;
          }
        });
      } else {
        link.href = url;
        if (url.startsWith('https:')) {
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
        }
      }
      const iconClass = ['line', 'phone', 'tiktok', 'youtube', 'facebook'].includes(record.platform) ? ` contact-icon--${record.platform}` : '';
      const icon = document.createElement('span');
      icon.className = `contact-icon${iconClass}`;
      icon.setAttribute('aria-hidden', 'true');
      const iconFile = contactIconFiles[record.platform];
      if (iconFile) {
        const image = document.createElement('img');
        image.src = `assets/social/${iconFile}`;
        image.alt = '';
        image.width = 24;
        image.height = 24;
        image.loading = 'lazy';
        image.decoding = 'async';
        icon.append(image);
      } else {
        icon.textContent = record.icon || '↗';
      }
      const label = document.createElement('span');
      label.className = 'contact-link-copy';
      label.append(text('small', record.label));
      label.append(text('strong', record.name));
      const arrow = text('span', isCopy ? 'คัดลอก' : url.startsWith('tel:') ? 'โทร' : '↗', 'contact-arrow');
      arrow.setAttribute('aria-hidden', 'true');
      link.append(icon, label, arrow);
      container.append(link);
    });
  };

  loadVisitorCount();
  loadPortfolio();
  loadLauncherRelease();

  fetch('site-content.json', { cache: 'no-cache' })
    .then((response) => {
      if (!response.ok) throw new Error('site_content_not_found');
      return response.json();
    })
    .then((content) => {
      if (content.launcher?.downloadUrl && !launcherState.publishedAt) launcherState.downloadUrl = content.launcher.downloadUrl;
      if (content.launcher?.version && !launcherState.publishedAt) launcherState.version = content.launcher.version;
      if (content.launcher?.size && !launcherState.publishedAt) launcherState.size = content.launcher.size;
      applyLauncherState();

      const playlistUrl = safeHttpsUrl(content.youtubePlaylist);
      const playlistLink = document.querySelector('[data-youtube-playlist]');
      if (playlistUrl && playlistLink) playlistLink.href = playlistUrl;

      renderBroadcasts(Array.isArray(content.broadcasts) ? content.broadcasts : []);
      renderVideos(Array.isArray(content.videos) ? content.videos : []);
      loadYoutubeLive();
      loadYoutubeUpcoming();
      installScheduleControls();
      renderSchedule(Array.isArray(content.schedule) ? content.schedule : []);
      renderContactLinks(content.contactLinks, content.lineAddFriendUrl);

      refreshGoogleSchedule();
      window.setInterval(refreshGoogleSchedule, 30_000);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') refreshGoogleSchedule();
      });
    })
    .catch(() => { /* Keep readable empty states and current links if optional data is unavailable. */ });
})();

(() => {
  const makeRipple = (target, x, y) => {
    target.classList.add('has-tap-effect');
    target.querySelector('.tap-ripple')?.remove();
    const bounds = target.getBoundingClientRect();
    const ripple = document.createElement('span');
    ripple.className = 'tap-ripple';
    ripple.style.left = `${Math.max(0, Math.min(bounds.width, x - bounds.left))}px`;
    ripple.style.top = `${Math.max(0, Math.min(bounds.height, y - bounds.top))}px`;
    target.prepend(ripple);
    window.setTimeout(() => ripple.remove(), 650);
  };

  document.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const target = event.target.closest('a[href], button:not(:disabled)');
    if (target && !target.classList.contains('skip-link')) makeRipple(target, event.clientX, event.clientY);
  }, { passive: true });

  document.addEventListener('click', (event) => {
    if (event.detail !== 0) return;
    const target = event.target.closest('a[href], button:not(:disabled)');
    if (target && !target.classList.contains('skip-link')) {
      const bounds = target.getBoundingClientRect();
      makeRipple(target, bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    }
  });
})();
