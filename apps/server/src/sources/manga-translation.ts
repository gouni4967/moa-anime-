import type { MangaBubble } from '@moa/shared';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import sharp from 'sharp';
import { ApiFailure } from '../util.js';

const python = '/opt/moa-manga/bin/python';
const worker = '/opt/moa-manga/translate.py';
export const translationInstalled = existsSync(python) && existsSync(worker);

async function run(image: Buffer): Promise<MangaBubble[]> {
  const { data, info } = await sharp(image, { limitInputPixels: 25_000_000 })
    .rotate().resize(1800, 2600, { fit: 'inside' }).flatten({ background: 'white' })
    .greyscale().raw().toBuffer({ resolveWithObject: true });
  return new Promise((resolve, reject) => {
    const child = execFile(python, ['-I', worker, String(info.width), String(info.height)], {
      timeout: 105_000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024, encoding: 'utf8',
      env: { PATH: '/usr/bin:/bin', OMP_THREAD_LIMIT: '2', LANG: 'C.UTF-8' },
    }, (error, stdout) => {
      if (error) return reject(new ApiFailure(502, 'manga-translation-failed'));
      try { resolve(JSON.parse(stdout)); }
      catch { reject(new ApiFailure(502, 'manga-translation-failed')); }
    });
    child.stdin?.on('error', () => { /* execFile reports worker failure */ });
    child.stdin?.end(data);
  });
}

// Bound model memory on the Pi and share simultaneous requests for the same page.
const recent = new Map<string, MangaBubble[]>();
let current: { key: string; pending: Promise<MangaBubble[]> } | undefined;
export async function translateMangaPage(key: string, read: () => Promise<Buffer>) {
  if (!translationInstalled) throw new ApiFailure(503, 'manga-translation-not-installed');
  const cached = recent.get(key);
  if (cached) return cached;
  if (current?.key === key) return current.pending;
  if (current) throw new ApiFailure(429, 'manga-translation-busy');
  const pending = read().then(run);
  current = { key, pending };
  try {
    const result = await pending;
    if (recent.size >= 64) recent.delete(recent.keys().next().value!);
    recent.set(key, result);
    return result;
  } finally { current = undefined; }
}
