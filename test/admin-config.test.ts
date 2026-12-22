import assert from 'node:assert/strict';
import test from 'node:test';
import { adminConfig } from '../src/admin-config.js';

test('local defaults stay private; Render uses its public host and assigned port', () => {
  assert.deepEqual(adminConfig({}), { host: '127.0.0.1', port: 3000 });
  assert.deepEqual(adminConfig({ RENDER: 'true', PORT: '10000', ADMIN_PORT: '3000', ADMIN_PASSWORD: 'test' }), { host: '0.0.0.0', port: 10000 });
  assert.throws(() => adminConfig({ RENDER: 'true' }), /ADMIN_PASSWORD/);
  assert.throws(() => adminConfig({ ADMIN_HOST: '0.0.0.0' }), /ADMIN_PASSWORD/);
  assert.throws(() => adminConfig({ PORT: 'invalid' }), /PORT/);
});
