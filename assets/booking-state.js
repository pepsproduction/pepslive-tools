(() => {
  const listeners = new Set();
  const validDate = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return year > 0 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  };
  const validMonth = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return false;
    const [, month] = value.split('-').map(Number);
    return month >= 1 && month <= 12;
  };
  const cleanText = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';

  const freezeSnapshot = (value) => Object.freeze({
    calendar: Object.freeze({ ...value.calendar }),
    inquiry: Object.freeze({ ...value.inquiry })
  });

  let snapshot = freezeSnapshot({
    calendar: { month: '', selectedDate: '', source: 'site', eventCount: 0 },
    inquiry: { date: '', jobType: '' }
  });

  const publish = (next) => {
    snapshot = freezeSnapshot(next);
    listeners.forEach((listener) => listener());
  };

  window.PepsBookingState = Object.freeze({
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    updateCalendar(patch = {}) {
      const current = snapshot.calendar;
      const next = {
        ...snapshot,
        calendar: {
          month: Object.hasOwn(patch, 'month') ? (validMonth(patch.month) ? patch.month : '') : current.month,
          selectedDate: Object.hasOwn(patch, 'selectedDate')
            ? (validDate(patch.selectedDate) ? patch.selectedDate : '')
            : current.selectedDate,
          source: Object.hasOwn(patch, 'source') ? (patch.source === 'google' ? 'google' : 'site') : current.source,
          eventCount: Number.isFinite(patch.eventCount) ? Math.max(0, Math.floor(patch.eventCount)) : current.eventCount
        }
      };
      if (Object.keys(current).every((key) => current[key] === next.calendar[key])) return;
      publish(next);
    },
    updateInquiry(patch = {}) {
      const current = snapshot.inquiry;
      const next = {
        ...snapshot,
        inquiry: {
          date: Object.hasOwn(patch, 'date') ? (validDate(patch.date) ? patch.date : '') : current.date,
          jobType: Object.hasOwn(patch, 'jobType') ? cleanText(patch.jobType, 80) : current.jobType
        }
      };
      if (Object.keys(current).every((key) => current[key] === next.inquiry[key])) return;
      publish(next);
    }
  });
})();
