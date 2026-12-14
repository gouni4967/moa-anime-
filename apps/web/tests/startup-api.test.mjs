import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

// Bundle the same browser module the app uses, including its workspace imports.
const root = fileURLToPath(new URL('..', import.meta.url));
const [{ output }] = await build({
  root, configFile: false, logLevel: 'error',
  build: { lib: { entry: 'src/lib/api.ts', formats: ['es'] }, write: false },
});
globalThis.document = { querySelector: () => null };
globalThis.window = new EventTarget();
const { api, ApiError } = await import('data:text/javascript;base64,' + Buffer.from(output[0].code).toString('base64'));

test('startup GETs observe caller cancellation and a deadline without limiting writes or media', async t => {
  let deadline, received;
  t.mock.method(AbortSignal, 'timeout', ms => {
    assert.equal(ms, 10_000);
    deadline = new AbortController();
    return deadline.signal;
  });
  t.mock.method(globalThis, 'fetch', async (_, { signal }) => {
    received = signal;
    return Response.json({});
  });
  for (const path of ['/me', '/profiles', '/settings', '/settings/device', '/sources']) {
    const caller = new AbortController();
    await api(path, { signal: caller.signal });
    deadline.abort();
    assert.ok(received.aborted);
    await api(path, { signal: caller.signal });
    caller.abort();
    assert.ok(received.aborted);
  }
  for (const [path, method] of [['/settings', 'PATCH'], ['/profiles', 'POST'], ['/sources/id/browse', 'GET']]) {
    const signal = new AbortController().signal;
    await api(path, { signal, method });
    assert.equal(received, signal);
  }
});

test('a broken startup response cannot be cached as a successful empty object', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('{"partial":'));
  await assert.rejects(api('/me'), SyntaxError);
  fetch.mock.mockImplementation(async () => new Response('Bad gateway', { status: 502 }));
  await assert.rejects(api('/profiles'), error => error instanceof ApiError && error.status === 502);
});
