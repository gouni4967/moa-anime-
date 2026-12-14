import test from 'node:test';
import assert from 'node:assert/strict';
import { applyCadence, collectSchedule, parseSerials, serialKey } from '../src/sources/manga-schedule.js';

const jump = '<h2 class="series-list-date-week">他</h2><ul class="series-list">' +
  '<li><a href="/episode/123"><h2 class="series-list-title">A</h2></a></li>' +
  '<li><a href="https://example.com/episode/2"><h2 class="series-list-title">B</h2></a></li></ul>';
const pocket = '<div class="p-series__sec"><div class="p-series__sec-ttl"><h3 class="c-ttl">水曜日</h3></div>' +
  '<a class="c-series-item" href="/title/001/episode/10"><h3 class="c-series-item__ttl">C</h3></a></div>';
const detail = (label: string) => '<a href="/title/001/episode/20"><p class="c-ranking-item__update">' + label + '</p></a>';

test('publisher weekdays and other are independent of upload times', () => {
  const items = parseSerials(pocket, '마가포케');
  assert.equal(items[0].day, 'wed');
  applyCadence(items, detail('無料話更新：毎週水曜'));
  assert.equal(items[0].cadence, undefined);
  applyCadence(items, detail('最新話更新：隔週水曜'));
  assert.equal(items[0].cadence, '격주');
  assert.equal(items[0].day, 'wed');
  applyCadence(items, detail('最新話更新：不定期'));
  assert.equal(items[0].day, 'other');
  assert.deepEqual(parseSerials(jump, '점프+').map(i => [i.title, i.day]), [['A', 'other']]);
});

test('one publisher can fail without obscuring the other, full failure is reported', async () => {
  const partial = await collectSchedule(async url => {
    if (url.includes('shonenjumpplus')) return jump;
    throw new Error('offline');
  });
  assert.equal(partial.items.length, 1);
  assert.deepEqual(partial.unavailable, ['마가포케']);
  await assert.rejects(collectSchedule(async () => ''), /manga-schedule-unavailable/);
});

test('WeLoMa suffixes and multiplication signs match without accepting spin-offs', () => {
  assert.equal(serialKey('SPY×FAMILY'), serialKey('Spy X Family - Raw'));
  assert.notEqual(serialKey('Dandadan'), serialKey('Dandadan Side Story'));
});
