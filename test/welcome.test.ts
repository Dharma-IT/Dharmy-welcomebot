import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readConfig } from '../src/config.js';
import { DESCRIPTION, JoinGuard, VIDEO_URL, joinKey, welcomeMessage } from '../src/welcome.js';

test('welcome contains the Spanish embed, video and restricted mention', () => {
  const message = welcomeMessage('123456789012345678', 'join-1');
  assert.equal(message.content, '<@123456789012345678>');
  assert.deepEqual(message.allowedMentions, { parse: [], users: ['123456789012345678'] });
  const embed = message.embeds![0]!;
  const data = 'toJSON' in embed ? embed.toJSON() : embed;
  assert.equal(data.color, 0x2e7d32);
  assert.equal(data.description, DESCRIPTION);
  assert.ok(DESCRIPTION.includes(VIDEO_URL));
  assert.ok(DESCRIPTION.length < 4096);
  assert.equal(message.enforceNonce, true);
  assert.equal(message.nonce, welcomeMessage('123456789012345678', 'join-1').nonce);
  assert.notEqual(message.nonce, welcomeMessage('123456789012345678', 'join-2').nonce);
  assert.ok(String(message.nonce).length <= 25);
});

test('guard suppresses duplicate joins and allows real rejoins and expiration', () => {
  const guard = new JoinGuard(100, 2);
  const key = joinKey('guild', 'member', 1);
  assert.equal(guard.claim(key, 0), true);
  assert.equal(guard.claim(key, 1), false);
  assert.equal(guard.claim(joinKey('guild', 'member', 2), 2), true);
  assert.equal(guard.claim(key, 101), true);
});

test('guard bounds its memory', () => {
  const guard = new JoinGuard(100, 2);
  guard.claim('a', 0); guard.claim('b', 1); guard.claim('c', 2);
  assert.equal(guard.claim('b', 3), false);
  assert.equal(guard.claim('a', 4), true);
});

test('config validates required credentials and snowflakes', () => {
  const env = { DISCORD_TOKEN: 'test-secret', CLIENT_ID: '1581038292420263958', GUILD_ID: '1578420386947662014', WELCOME_CHANNEL_ID: '1578420387685863578' };
  assert.equal(readConfig(env).guildId, env.GUILD_ID);
  assert.throws(() => readConfig({ ...env, CLIENT_ID: 'invalid' }), /CLIENT_ID must/);
  assert.throws(() => readConfig({ ...env, DISCORD_TOKEN: '' }), /Set DISCORD_TOKEN/);
});
