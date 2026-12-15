// Against a LOCAL Wrangler server only. No credentials, real class IDs or writes.
import assert from 'node:assert/strict';
const base = process.env.CF_SMOKE_ORIGIN || 'http://127.0.0.1:4191';
assert.equal(new URL(base).hostname, '127.0.0.1', 'Local test only');
const cases = [
  ['/api/line/broadcast', 400, 'application/json'],
  ['/api/line/keywords', 400, 'application/json'],
  ['/api/line/keywords?c=invalid', 400, 'application/json', 'PUT'],
  ['/api/line/broadcast', 405, 'application/json', 'DELETE'],
  ['/api/unknown', 404, 'application/json'],
  ['/api', 404, 'application/json'],
  ['/api/line/info', 400, 'application/json'],
  ['/api/line/info?c=invalid', 400, 'application/json'],
  ['/api/line/info', 405, 'application/json', 'POST'],
  ['/api/unknown', 404, 'application/json', 'GET', true],
  ['/teacher/board', 200, 'text/html', 'GET', true],
  ['/student/login', 200, 'text/html', 'GET', true],
];
for (const [path, status, type, method = 'GET', navigate = false] of cases) {
  const response = await fetch(base + path, {
    method, headers: navigate ? { 'Sec-Fetch-Mode': 'navigate' } : {},
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, status, `${method} ${path}`);
  assert.ok(response.headers.get('content-type')?.includes(type), `${path}: content type`);
  if (path.startsWith('/api')) assert.equal(response.headers.get('cache-control'), 'no-store');
  console.log(`PASS ${method} ${path}: ${status}`);
}
