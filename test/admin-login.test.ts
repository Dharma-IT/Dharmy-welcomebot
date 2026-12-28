import assert from 'node:assert/strict';
import test from 'node:test';
import { AdminLoginLimiter } from '../src/admin-login.js';

test('five failures block further guesses until cooldown ends, and a successful login resets failures', () => {
  const limiter = new AdminLoginLimiter();
  const now = 100_000;
  for (let n = 0; n < 5; n++) { assert.equal(limiter.retryAfter(now), 0); limiter.failed(now); }
  assert.equal(limiter.retryAfter(now), 60);
  assert.equal(limiter.retryAfter(now + 59_000), 1);
  assert.equal(limiter.retryAfter(now + 60_000), 0);
  for (let n = 0; n < 4; n++) limiter.failed(now + 60_000);
  limiter.succeeded();
  limiter.failed(now + 60_000);
  assert.equal(limiter.retryAfter(now + 60_000), 0);
});
