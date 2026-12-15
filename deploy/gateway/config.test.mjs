import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('gateway catches dynamic hosts and forwards normalized scheme on auth subrequests', () => {
  const config = readFileSync(new URL('./default.conf.template', import.meta.url), 'utf8');
  assert.match(config, /listen 8080 default_server;/);
  assert.match(config, /map \$http_x_forwarded_proto \$moa_proto/);
  for (const location of ['location = /__moa/check', 'location @login', 'location / {']) {
    const block = config.slice(config.indexOf(location)).split('\n  }')[0];
    assert.match(block, /proxy_set_header X-Forwarded-Proto \$moa_proto;/);
    assert.match(block, /proxy_set_header Host \$http_host;/);
    assert.match(block, /proxy_set_header X-Real-IP \$\{GATEWAY_CLIENT_IP\};/);
  }
  assert.match(config, /auth_request \/__moa\/check;/);
  assert.match(config, /proxy_set_header X-Moa-Account \$moa_account;/);
  assert.match(config, /auth_request_set \$moa_permissions \$upstream_http_x_moa_permissions;/);
  assert.match(config, /proxy_set_header X-Moa-Permissions \$moa_permissions;/);
  assert.match(config, /proxy_set_header X-Moa-Permissions "";/);
});

test('gateway reuses app and auth connections including locations overriding proxy headers', () => {
  const config = readFileSync(new URL('./default.conf.template', import.meta.url), 'utf8');
  for (const name of ['moa_app', 'moa_auth']) {
    const upstream = config.split('upstream ' + name + ' {')[1].split('}')[0];
    assert.match(upstream, /keepalive [1-9]\d*;/);
  }
  const server = config.split('listen 8080')[1].split('\n}')[0];
  assert.match(server.split('location =')[0], /proxy_http_version 1\.1;/);
  for (const block of server.split('\n  location ')) {
    if (block.includes('proxy_set_header')) assert.match(block, /proxy_set_header Connection "";/);
  }
});

test('only authenticated, versioned static assets get long-lived browser caching', () => {
  const config = readFileSync(new URL('./default.conf.template', import.meta.url), 'utf8');
  const assets = config.split('location ^~ /assets/ {')[1].split('\n  }')[0];
  assert.doesNotMatch(assets, /auth_request off/);
  assert.match(assets, /gzip on;/);
  assert.match(assets, /proxy_hide_header Cache-Control;/);
  assert.match(config, /add_header Cache-Control \$moa_cache_control always;/);
  assert.match(config, /default "private, no-store";/);
  const rule = new RegExp(config.match(/"~([^"]+)" "private, max-age=\d+, immutable";/)[1]);
  for (const asset of ['text/javascript; charset=utf-8:/assets/index-Abc_d-x8.js', 'font/woff2:/assets/p.12-aBcD1234.woff2']) {
    assert.ok(rule.test('200:' + asset));
    assert.ok(!rule.test('401:' + asset));
  }
  for (const other of ['text/html:/assets/missing-AbcD1234.js', 'text/css:/assets/base.css', 'text/javascript:/api/file-AbcD1234.js']) {
    assert.ok(!rule.test('200:' + other));
  }
});
