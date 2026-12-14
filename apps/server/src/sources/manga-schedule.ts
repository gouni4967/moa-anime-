import { load } from 'cheerio';
import type { MangaSchedule, MangaSerial } from '@moa/shared';
import { ApiFailure } from '../util.js';
import { compatibilityHttp } from './extensions/http.js';

const jump = 'https://shonenjumpplus.com/series';
const pocket = 'https://pocket.shonenmagazine.com/series';
const days = new Map([...'月火水木金土日'].map((char, i) => [char, ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'][i]]));
export const serialKey = (title: string) => title.normalize('NFKC').toLowerCase()
  .replace(/\s*[-–—(【[]+\s*raw[\]】)]?\s*$/i, '').replace(/×/g, 'x').replace(/[^\p{L}\p{N}]/gu, '');

export function parseSerials(html: string, publisher: MangaSerial['publisher']): MangaSerial[] {
  const $ = load(html);
  const isJump = publisher === '점프+';
  const base = isJump ? jump : pocket;
  const entries = new Map<string, MangaSerial>();
  for (const heading of $(isJump ? '.series-list-date-week' : '.p-series__sec-ttl .c-ttl').toArray()) {
    const label = $(heading).text().trim();
    const day = /^(他|その他|不定期)$/.test(label) ? 'other' : days.get(label.replace(/曜日$/, ''));
    if (!day) continue;
    const rows = isJump ? $(heading).next('ul.series-list').find('li a') : $(heading).closest('.p-series__sec').find('a.c-series-item');
    for (const link of rows.toArray()) {
      const title = $(link).find(isJump ? '.series-list-title' : '.c-series-item__ttl').text().trim();
      const href = $(link).attr('href');
      if (!title || title.length > 200 || !href || !URL.canParse(href, base)) continue;
      const url = new URL(href, base);
      if (url.origin !== new URL(base).origin || !/^\/(episode|title)\/\d+/.test(url.pathname)) continue;
      const img = $(link).find('img').first();
      const src = img.attr('data-src') || img.attr('src') || '';
      const poster = /^https:\/\/(cdn-scissors\.gigaviewer\.com|mgpk-cdn\.magazinepocket\.com)\//.test(src) ? src : undefined;
      entries.set(day + url.href, { title, url: url.href, publisher, day, poster });
    }
  }
  return [...entries.values()];
}

// Only the latest chapter schedule counts. The free preview can have another cadence.
export function applyCadence(items: MangaSerial[], html: string) {
  const $ = load(html);
  const byId = new Map(items.map(item => [new URL(item.url).pathname.split('/')[2], item]));
  $('.c-ranking-item__update').each((_, node) => {
    const id = $(node).closest('a').attr('href')?.match(/^\/title\/(\d+)/)?.[1];
    const item = id && byId.get(id);
    const match = /^最新話更新[：:]\s*(毎週|隔週|不定期|毎月)([月火水木金土日])?/.exec($(node).text().trim());
    if (!item || !match) return;
    if (match[1] === '不定期' || match[1] === '毎月') {
      item.day = 'other';
      item.cadence = match[1] === '不定期' ? '비정기' : '매월';
    } else if (days.get(match[2]) === item.day) {
      item.cadence = match[1] === '隔週' ? '격주' : '매주';
    }
  });
}

async function read(url: string) {
  const result = await compatibilityHttp({ url }, AbortSignal.timeout(8000), [], 4 * 1024 * 1024);
  if (result.statusCode !== 200) throw new Error('publisher-unavailable');
  return result.bytes.toString('utf8');
}

export async function collectSchedule(fetchPage = read): Promise<MangaSchedule> {
  const [first, second, extra] = await Promise.all([
    fetchPage(jump).then(html => parseSerials(html, '점프+')).catch(() => []),
    fetchPage(pocket).then(html => parseSerials(html, '마가포케')).catch(() => []),
    fetchPage('https://pocket.shonenmagazine.com/').catch(() => ''),
  ]);
  if (!first.length && !second.length) throw new ApiFailure(502, 'manga-schedule-unavailable');
  if (second.length && extra) applyCadence(second, extra);
  const unavailable = [!first.length && '점프+', !second.length && '마가포케'].filter((v): v is string => !!v);
  return { items: [...first, ...second], unavailable };
}

let cached: { until: number; pending: Promise<MangaSchedule> } | undefined;
export function publisherSchedule() {
  if (cached && cached.until > Date.now()) return cached.pending;
  const pending = collectSchedule();
  const entry = { pending, until: Date.now() + 6 * 3600_000 };
  cached = entry;
  pending.then(result => {
    if (result.unavailable.length) entry.until = Date.now() + 5 * 60_000;
  }, () => { entry.until = Date.now() + 30_000; });
  return pending;
}
