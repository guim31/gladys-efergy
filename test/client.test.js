import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EfergyAuthError,
  EfergyClient,
  EfergyConnectionError,
  EfergyError,
  EfergyHubError,
  EfergyRateLimitError,
  parseRetryAfter,
} from '../src/efergy/client.js';
import { TOKEN, createEfergy, fixture } from './helpers/fakeEfergy.js';

const client = (efergy, token = TOKEN) =>
  new EfergyClient({ token, fetch: efergy.fetch, offset: () => -60 });

test('every call carries the token and the offset, and parses JSON labelled text/html', async () => {
  const efergy = createEfergy();
  const body = await client(efergy).instant();
  assert.deepEqual(body, fixture('instant'));
  assert.deepEqual(efergy.calls[0], {
    command: 'getInstant',
    query: { offset: '-60' },
    authorized: true,
  });
  await client(efergy).energy('week');
  assert.deepEqual(efergy.calls[1].query, { offset: '-60', period: 'week' });
  await assert.rejects(client(efergy).energy('year'), EfergyError);
});

test('"bad token" is an authentication error, with no token in the message', async () => {
  const efergy = createEfergy();
  const err = await client(efergy, 'not-the-token')
    .status()
    .catch((error) => error);
  assert.ok(err instanceof EfergyAuthError);
  assert.ok(!err.message.includes('not-the-token'));
  for (const status of [401, 403]) {
    efergy.failure = { status, body: '' };
    await assert.rejects(client(efergy).status(), EfergyAuthError);
  }
});

test('the errors Engage puts in the body', async () => {
  const efergy = createEfergy();
  efergy.failure = { status: 200, body: JSON.stringify(fixture('error404')) };
  const limit = await client(efergy)
    .instant()
    .catch((error) => error);
  assert.ok(limit instanceof EfergyRateLimitError && limit.daily);

  efergy.failure = { status: 200, body: JSON.stringify(fixture('error500')) };
  await assert.rejects(client(efergy).instant(), EfergyHubError);
  efergy.failure = { status: 200, body: JSON.stringify(fixture('method_call_failed')) };
  await assert.rejects(client(efergy).instant(), EfergyHubError);

  // pyefergy records a 400 answered with HTTP 400 and with HTTP 200.
  for (const status of [200, 400]) {
    efergy.failure = { status, body: JSON.stringify(fixture('error400')) };
    const err = await client(efergy)
      .energy('day')
      .catch((error) => error);
    assert.equal(err.constructor, EfergyError);
    assert.equal(err.status, 400);
    assert.match(err.message, /not a valid period/);
  }
});

test('HTTP 429 with Retry-After, server errors, network failures, non-JSON', async () => {
  const efergy = createEfergy();
  efergy.failure = { status: 429, headers: { 'retry-after': '120' }, body: '' };
  const err = await client(efergy)
    .instant()
    .catch((error) => error);
  assert.ok(err instanceof EfergyRateLimitError);
  assert.equal(err.retryAfterMs, 120_000);
  assert.equal(err.daily, false);

  efergy.failure = { status: 502, body: '<html>Bad gateway</html>' };
  await assert.rejects(client(efergy).instant(), EfergyConnectionError);
  efergy.failure = 'network';
  await assert.rejects(client(efergy).instant(), /Efergy unreachable \(ECONNRESET\)/);
  efergy.failure = { status: 200, body: '{"error":"Internal error"}' };
  await assert.rejects(client(efergy).status(), /Efergy answered an error/);
  efergy.failure = { status: 200, body: '<html>maintenance</html>' };
  await assert.rejects(client(efergy).instant(), /something else than JSON/);
});

test('the token is not an enumerable property of the client', () => {
  const instance = new EfergyClient({ token: TOKEN, fetch: async () => {} });
  assert.ok(!JSON.stringify(instance).includes(TOKEN));
  assert.equal(instance.token, TOKEN);
});

test('Retry-After: seconds or an HTTP date', () => {
  assert.equal(parseRetryAfter('30'), 30_000);
  assert.equal(parseRetryAfter('Thu, 01 Jan 2026 00:01:00 GMT', Date.UTC(2026, 0, 1)), 60_000);
  assert.equal(parseRetryAfter('soon'), undefined);
  assert.equal(parseRetryAfter(null), undefined);
});
