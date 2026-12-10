(() => {
  const bridge = window.PepsBookingState;
  const form = document.querySelector('[data-inquiry-form]');
  const dateInput = form?.querySelector('[name="date"]');
  const jobType = form?.querySelector('[name="jobType"]');
  const locationInput = form?.querySelector('[name="location"]');
  const notes = form?.querySelector('[name="notes"]');
  const copyButton = form?.querySelector('[data-copy-inquiry]');
  const status = form?.querySelector('[data-inquiry-status]');
  const handoff = document.querySelector('[data-inquiry-date]');
  if (!bridge || !form || !dateInput || !jobType || !notes || !copyButton || !status) return;

  const brief = { camera: '', addons: new Set() };
  const cameraButtons = [...form.querySelectorAll('[data-brief-camera]')];
  const addonButtons = [...form.querySelectorAll('[data-brief-addon]')];

  const formatDate = (key) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return '';
    const [year, month, day] = key.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day, 5));
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Bangkok'
    }).format(date);
  };

  const selectedDate = () => dateInput.value || bridge.getSnapshot().inquiry.date;

  const getSummaryLines = () => {
    const lines = [];
    if (brief.camera) lines.push(`รูปแบบการผลิต: ${brief.camera}`);
    if (brief.addons.size) lines.push(`ออปชันเสริม: ${[...brief.addons].join(', ')}`);
    const place = locationInput?.value.trim();
    if (place) lines.push(`สถานที่ / จังหวัด: ${place}`);
    return lines;
  };

  const buildMessage = () => {
    const lines = [
      'สวัสดีครับ สนใจสอบถามงานกับ PepsProduction',
      `ประเภทงาน: ${jobType.value || 'ยังไม่ระบุ'}`,
      `วันที่ต้องการ: ${selectedDate() ? formatDate(selectedDate()) : 'ยังไม่ระบุ'}`,
      ...getSummaryLines()
    ];
    if (notes.value.trim()) lines.push(`รายละเอียด: ${notes.value.trim()}`);
    return lines.join('\n');
  };

  window.PepsBookingBrief = Object.freeze({ getSummaryLines, buildMessage });

  const setStatus = (message, state = '') => {
    status.textContent = message;
    status.dataset.state = state;
  };

  const copyText = async (value) => {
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
    if (!copied) throw new Error('clipboard_unavailable');
  };

  cameraButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = btn.dataset.briefCamera || '';
      brief.camera = brief.camera === value ? '' : value;
      cameraButtons.forEach((item) => item.setAttribute('aria-pressed', String(item.dataset.briefCamera === brief.camera)));
      if (brief.camera && !jobType.value) {
        jobType.value = brief.camera.includes('อีเวนต์') ? 'งานอีเวนต์' : 'ถ่ายทอดสดกีฬา';
        bridge.updateInquiry({ date: dateInput.value, jobType: jobType.value });
      }
      setStatus('อัปเดตโจทย์เบื้องต้นแล้ว เริ่มแชตหรือคัดลอกบรีฟส่ง LINE ได้เลย');
    });
  });

  addonButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = btn.dataset.briefAddon || '';
      if (!value) return;
      if (brief.addons.has(value)) brief.addons.delete(value);
      else brief.addons.add(value);
      btn.setAttribute('aria-pressed', String(brief.addons.has(value)));
    });
  });

  let lastCalendarDate = bridge.getSnapshot().calendar.selectedDate;
  const unsubscribe = bridge.subscribe(() => {
    const snapshot = bridge.getSnapshot();
    const selected = snapshot.calendar.selectedDate;
    if (handoff) {
      handoff.disabled = !selected;
      handoff.innerHTML = selected
        ? `สอบถามคิว ${formatDate(selected)} <span aria-hidden="true">↗</span>`
        : 'เลือกวันเพื่อสอบถาม <span aria-hidden="true">↗</span>';
    }
    if (selected !== lastCalendarDate) {
      lastCalendarDate = selected;
      if (selected && dateInput.value !== selected) {
        dateInput.value = selected;
        bridge.updateInquiry({ date: selected, jobType: jobType.value });
      }
    }
    const inquiry = bridge.getSnapshot().inquiry;
    if (dateInput.value !== inquiry.date) dateInput.value = inquiry.date;
    if (inquiry.jobType !== jobType.value) jobType.value = inquiry.jobType;
  });

  dateInput.addEventListener('change', () => {
    bridge.updateInquiry({ date: dateInput.value, jobType: jobType.value });
  });
  jobType.addEventListener('change', () => {
    bridge.updateInquiry({ date: dateInput.value, jobType: jobType.value });
  });
  handoff?.addEventListener('click', () => {
    const key = bridge.getSnapshot().calendar.selectedDate;
    if (!key) return;
    dateInput.value = key;
    bridge.updateInquiry({ date: key, jobType: jobType.value });
    window.PepsAnalytics?.track('conversion', 'booking_handoff', `สอบถามคิว ${key}`);
    form.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'center'
    });
    const chatActive = form.dataset.chatActive === 'true';
    const chatComposerInput = form.querySelector('[data-chat-message]');
    if (chatActive && chatComposerInput && !chatComposerInput.disabled) {
      if (!chatComposerInput.value.trim()) {
        chatComposerInput.value = `สนใจสอบถามคิววันที่ ${formatDate(key)} ครับ`;
      }
      chatComposerInput.focus({ preventScroll: true });
      return;
    }
    jobType.focus({ preventScroll: true });
    setStatus(`เลือกวันที่ ${formatDate(key)} แล้ว เลือกประเภทงานและเริ่มแชตหรือคัดลอกข้อความได้เลย`);
  });
  copyButton.addEventListener('click', async () => {
    try {
      await copyText(buildMessage());
      window.PepsAnalytics?.track('conversion', 'brief_copied', jobType.value || 'คัดลอกบรีฟ');
      setStatus('คัดลอกบรีฟเรียบร้อยแล้ว นำไปวางใน LINE หรือช่องทางที่สะดวกได้เลย', 'success');
    } catch {
      setStatus('เบราว์เซอร์ยังคัดลอกให้อัตโนมัติไม่ได้ ลองเลือกข้อความจากช่องรายละเอียดแล้วคัดลอกอีกครั้ง', 'error');
    }
  });
  notes.addEventListener('input', () => {
    if (status.dataset.state) setStatus('แก้ไขรายละเอียดแล้ว เริ่มแชตหรือคัดลอกบรีฟฉบับล่าสุดได้เลย');
  });

  const initial = bridge.getSnapshot().inquiry;
  if (initial.date) dateInput.value = initial.date;
  if (initial.jobType) jobType.value = initial.jobType;
  window.addEventListener('pagehide', unsubscribe, { once: true });
})();
