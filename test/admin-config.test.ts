import assert from 'node:assert/strict';
import test from 'node:test';
import { adminConfig } from '../src/admin-config.js';

test('local defaults stay private; Render uses its public host and assigned port', () => {
  assert.deepEqual(adminConfig({}), { host: '127.0.0.1', port: 3000, enabled: true });
  assert.deepEqual(adminConfig({ RENDER: 'true', PORT: '10000', ADMIN_PORT: '3000', ADMIN_PASSWORD: 'test' }), { host: '0.0.0.0', port: 10000, enabled: true });
  assert.equal(adminConfig({ RENDER: 'true' }).enabled, false);
  assert.equal(adminConfig({ ADMIN_HOST: '0.0.0.0' }).enabled, false);
  assert.throws(() => adminConfig({ RENDER: 'true', ADMIN_ENABLED: 'true' }), /ADMIN_PASSWORD/);
  assert.throws(() => adminConfig({ ADMIN_HOST: '0.0.0.0', ADMIN_ENABLED: 'true' }), /ADMIN_PASSWORD/);
  assert.equal(adminConfig({ ADMIN_ENABLED: 'false' }).enabled, false);
  assert.equal(adminConfig({ RENDER: 'true', ADMIN_PASSWORD: 'test', ADMIN_ENABLED: 'false' }).enabled, false);
  assert.throws(() => adminConfig({ PORT: 'invalid' }), /PORT/);
});

test('four-slot sign-in keeps the existing ADMIN_PASSWORD setting', () => {
  assert.equal(adminConfig({ RENDER: 'true', ADMIN_PASSWORD: '0042' }).enabled, true);
});
