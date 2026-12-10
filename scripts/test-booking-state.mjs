import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../assets/booking-state.js', import.meta.url), 'utf8');
const sandbox = { window: {} };
vm.runInNewContext(source, sandbox, { filename: 'booking-state.js' });

const state = sandbox.window.PepsBookingState;
const firstSnapshot = state.getSnapshot();
let notifications = 0;
const unsubscribe = state.subscribe(() => { notifications += 1; });

state.updateCalendar({
  month: '2026-11',
  selectedDate: '2026-11-14',
  source: 'google',
  eventCount: 4
});
assert.equal(state.getSnapshot().calendar.month, '2026-11');
assert.equal(state.getSnapshot().calendar.selectedDate, '2026-11-14');
assert.equal(state.getSnapshot().calendar.eventCount, 4);
assert.equal(state.getSnapshot().inquiry.date, '', 'calendar selection stays separate until the inquiry handoff');
assert.notEqual(state.getSnapshot(), firstSnapshot, 'the store replaces its stable snapshot after an update');

state.updateInquiry({ date: '2026-11-14', jobType: 'งานอีเวนต์' });
assert.equal(state.getSnapshot().inquiry.date, '2026-11-14');
assert.equal(state.getSnapshot().inquiry.jobType, 'งานอีเวนต์');
state.updateCalendar({ month: '2026-12', selectedDate: '', source: 'google', eventCount: 1 });
assert.equal(state.getSnapshot().inquiry.date, '2026-11-14', 'calendar refresh or navigation keeps the inquiry date');
assert.equal(state.getSnapshot().inquiry.jobType, 'งานอีเวนต์');

state.updateInquiry({ date: '', jobType: '' });
assert.equal(state.getSnapshot().inquiry.date, '', 'clearing an optional date is supported');
assert.equal(state.getSnapshot().inquiry.jobType, '');
state.updateCalendar({ month: '2026-13', selectedDate: '2026-02-30', source: 'google', eventCount: -5 });
assert.equal(state.getSnapshot().calendar.month, '');
assert.equal(state.getSnapshot().calendar.selectedDate, '');
assert.equal(state.getSnapshot().calendar.eventCount, 0);
assert.ok(Object.isFrozen(state.getSnapshot()));
assert.ok(Object.isFrozen(state.getSnapshot().calendar));

unsubscribe();
const beforeUnsubscribedUpdate = notifications;
state.updateCalendar({ month: '2027-01', selectedDate: '', source: 'site', eventCount: 0 });
assert.equal(notifications, beforeUnsubscribedUpdate, 'unsubscribe stops future notifications');

console.log('Booking state bridge: snapshot, separation, handoff, clearing, validation, and unsubscribe passed.');
