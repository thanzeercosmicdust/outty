'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const calc = require('./calculator.js');

test('parseTimeInput parses "04 59" and "0459" and common separators', () => {
  assert.deepEqual(calc.parseTimeInput('04 59'), { status: 'valid', hours: 4, minutes: 59 });
  assert.deepEqual(calc.parseTimeInput('0459'), { status: 'valid', hours: 4, minutes: 59 });
  assert.deepEqual(calc.parseTimeInput('04:59'), { status: 'valid', hours: 4, minutes: 59 });
  assert.deepEqual(calc.parseTimeInput('04.59'), { status: 'valid', hours: 4, minutes: 59 });
  assert.deepEqual(calc.parseTimeInput('04-59'), { status: 'valid', hours: 4, minutes: 59 });
  assert.deepEqual(calc.parseTimeInput('4 59'), { status: 'valid', hours: 4, minutes: 59 });
  assert.deepEqual(calc.parseTimeInput('4h 59m'), { status: 'valid', hours: 4, minutes: 59 });
  assert.deepEqual(calc.parseTimeInput('00 00'), { status: 'valid', hours: 0, minutes: 0 });
  assert.deepEqual(calc.parseTimeInput('0800'), { status: 'valid', hours: 8, minutes: 0 });
});

test('parseTimeInput handles empty, incomplete, and invalid inputs', () => {
  assert.equal(calc.parseTimeInput('').status, 'empty');
  assert.equal(calc.parseTimeInput('   ').status, 'empty');

  assert.equal(calc.parseTimeInput('0').status, 'incomplete');
  assert.equal(calc.parseTimeInput('04').status, 'incomplete');
  assert.equal(calc.parseTimeInput('045').status, 'incomplete');
  assert.equal(calc.parseTimeInput('04:').status, 'incomplete');

  assert.equal(calc.parseTimeInput('04 60').status, 'invalid');
  assert.equal(calc.parseTimeInput('0499').status, 'invalid');
  assert.equal(calc.parseTimeInput('25 00').status, 'invalid');
  assert.equal(calc.parseTimeInput('04591').status, 'invalid');
  assert.equal(calc.parseTimeInput('abc').status, 'invalid');
});

test('calculateLeaveFromWorked computes 8-hour shift leave time accurately', () => {
  // Current time: 14:10:00, worked: 04 59 -> remaining: 3h 01m -> leave: 17:11:00 (5:11 PM)
  const now = new Date(2026, 11, 15, 14, 10, 0, 0);
  const res = calc.calculateLeaveFromWorked(4, 59, now);

  assert.equal(res.remainingMinutes, 181);
  assert.equal(res.isComplete, false);
  assert.equal(res.overtimeMinutes, 0);
  assert.equal(res.dayOffset, 0);
  assert.equal(calc.formatTime24(res.leaveDate), '17:11');
  assert.equal(calc.formatTime12(res.leaveDate), '5:11 PM');
  assert.equal(calc.formatDuration(res.remainingMinutes), '3h 01m');
});

test('calculateLeaveFromWorked handles completed shift and overtime', () => {
  const now = new Date(2026, 11, 15, 18, 30, 0, 0);

  const exact = calc.calculateLeaveFromWorked(8, 0, now);
  assert.equal(exact.isComplete, true);
  assert.equal(exact.remainingMinutes, 0);
  assert.equal(exact.overtimeMinutes, 0);
  assert.equal(calc.formatTime24(exact.leaveDate), '18:30');

  const over = calc.calculateLeaveFromWorked(8, 45, now);
  assert.equal(over.isComplete, true);
  assert.equal(over.remainingMinutes, 0);
  assert.equal(over.overtimeMinutes, 45);
  assert.equal(calc.formatTime24(over.leaveDate), '17:45');
});

test('calculateLeaveFromWorked handles crossing midnight', () => {
  // 22:00 + 3h 01m = 01:01 next day
  const now = new Date(2026, 11, 15, 22, 0, 0, 0);
  const res = calc.calculateLeaveFromWorked(4, 59, now);

  assert.equal(res.dayOffset, 1);
  assert.equal(calc.formatTime24(res.leaveDate), '01:01');
  assert.equal(calc.formatTime12(res.leaveDate), '1:01 AM');
});

test('calculateLeaveFromCheckIn computes 8-hour shift from punch-in time', () => {
  const now = new Date(2026, 11, 15, 14, 10, 0, 0);
  const res = calc.calculateLeaveFromCheckIn(9, 15, now);

  assert.equal(calc.formatTime24(res.leaveDate), '17:15');
  assert.equal(calc.formatTime12(res.leaveDate), '5:15 PM');
  assert.equal(res.isComplete, false);
  assert.equal(res.remainingMinutes, 185);
});

test('formatAutoColonTime automatically inserts ":" and handles backspace cleanly', () => {
  assert.equal(calc.formatAutoColonTime('0', false), '0');
  assert.equal(calc.formatAutoColonTime('04', false), '04:');
  assert.equal(calc.formatAutoColonTime('04:5', false), '04:5');
  assert.equal(calc.formatAutoColonTime('04:59', false), '04:59');
  assert.equal(calc.formatAutoColonTime('0459', false), '04:59');
  assert.equal(calc.formatAutoColonTime('04 59', false), '04:59');
  assert.equal(calc.formatAutoColonTime('4 59', false), '4:59');
  assert.equal(calc.formatAutoColonTime('04::', false), '04:');
  assert.equal(calc.formatAutoColonTime('04: ', false), '04:');

  // Backspacing from "04:5" -> "04:" stays, backspacing from "04:" -> "04" deletes ":" cleanly
  assert.equal(calc.formatAutoColonTime('04:', true), '04:');
  assert.equal(calc.formatAutoColonTime('04', true), '04');
  assert.equal(calc.formatAutoColonTime('0', true), '0');
  assert.equal(calc.formatAutoColonTime('', true), '');
});
