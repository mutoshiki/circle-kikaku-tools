import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as input from '../src/components/registration-input.js';
const { parseManualNames, buildManualPeople, summarizePeople } = input;

test('duplicate spreadsheet names require distinct display names before registration', () => {
  const sheet = '名前\t学籍番号\t学年\t車出し\n山田 太郎\t25A1001\t2\tなし\n山田 太郎\t24A1002\t3\tあり';
  assert.equal(typeof input.parseRegistrationSheet, 'function');
  const pending = input.parseRegistrationSheet(sheet);
  assert.equal(pending.ok, false);
  assert.equal(pending.duplicates.length, 2);
  assert.deepEqual(pending.duplicates.map(row => row.studentId), ['25A1001', '24A1002']);
  const result = input.parseRegistrationSheet(sheet, { 2: '山田 太郎（2年）', 3: '山田 太郎（3年）' });
  assert.equal(result.ok, true);
  assert.deepEqual(result.people.map(({ name, grade, driver }) => ({ name, grade, driver })), [
    { name: '山田 太郎（2年）', grade: 2, driver: false },
    { name: '山田 太郎（3年）', grade: 3, driver: true },
  ]);
  assert.equal(input.parseRegistrationSheet(sheet, { 2: '同じ名前', 3: '同じ名前' }).ok, false);
});

test('manual names are trimmed, blank lines removed and normalized duplicates kept once in first-seen order', () => {
  assert.deepEqual(parseManualNames(' 参加者A \r\n\r\n参加者B\n参 加者B '), [
    { key: '参加者A', name: '参加者A' },
    { key: '参加者B', name: '参加者B' },
  ]);
});

test('manual attributes stay attached to a person when names are reordered and removed names are not submitted', () => {
  const draft = { '参加者A': { grade: 1, driver: false }, '参加者B': { grade: 3, driver: true } };
  const reordered = parseManualNames('参加者B\n参加者A');
  assert.deepEqual(buildManualPeople(reordered, draft), [
    { name: '参加者B', grade: 3, driver: true },
    { name: '参加者A', grade: 1, driver: false },
  ]);
  assert.deepEqual(buildManualPeople(parseManualNames('参加者A'), draft), [
    { name: '参加者A', grade: 1, driver: false },
  ]);
});

test('manual attributes default to no grade and no driver, and the summary uses deduplicated people', () => {
  const people = buildManualPeople(parseManualNames('参加者A\n参加者A\n参加者B'), {});
  assert.deepEqual(people, [
    { name: '参加者A', grade: 0, driver: false },
    { name: '参加者B', grade: 0, driver: false },
  ]);
  assert.deepEqual(summarizePeople(people), { total: 2, drivers: 0, unknownGrades: 2 });
  assert.deepEqual(summarizePeople([]), { total: 0, drivers: 0, unknownGrades: 0 });
});
