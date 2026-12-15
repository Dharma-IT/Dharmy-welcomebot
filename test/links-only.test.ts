import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Message } from 'discord.js';
import { containsOnlyLinks, enforceLinksOnly } from '../src/links-only.js';

test('accepts bare HTTP(S) links and rejects text, malformed URLs and other schemes', () => {
  for (const value of ['https://example.com', 'http://example.com/a?q=b#c', '<https://example.com>', 'https://a.com\nhttps://b.com', 'https://example.com/ñ']) assert.equal(containsOnlyLinks(value), true, value);
  for (const value of ['', 'hello', 'hello https://example.com', 'https://example.com hello', '[link](https://example.com)', 'javascript:alert(1)', 'https://', 'https://user:pass@example.com', '<https://example.com']) assert.equal(containsOnlyLinks(value), false, value);
});

function fixture(overrides = {}) {
  let deleted = 0;
  let reminders = 0;
  const message = {
    guildId: 'guild', channelId: 'links', content: 'hello', webhookId: null, system: false,
    attachments: { size: 0 }, stickers: { size: 0 }, poll: null,
    member: { permissions: { has: () => false } },
    author: { bot: false, send: async () => { reminders++; } },
    delete: async () => { deleted++; }, ...overrides,
  } as unknown as Message;
  return { message, counts: () => [deleted, reminders] };
}

test('only moderates human posts in the configured channel and server', async () => {
  for (const overrides of [{ content: 'https://example.com' }, { channelId: 'elsewhere' }, { guildId: 'other' }, { author: { bot: true } }, { webhookId: 'hook' }, { system: true }]) {
    const f = fixture(overrides);
    await enforceLinksOnly(f.message, 'guild', 'links', assert.fail);
    assert.deepEqual(f.counts(), [0, 0]);
  }
});

test('deletes non-links and links with extra media, then sends a reminder', async () => {
  for (const overrides of [{}, { content: 'https://example.com', attachments: { size: 1 } }, { content: 'https://example.com', stickers: { size: 1 } }, { content: 'https://example.com', poll: {} }]) {
    const f = fixture(overrides);
    await enforceLinksOnly(f.message, 'guild', 'links', assert.fail);
    assert.deepEqual(f.counts(), [1, 1]);
  }
});

test('administrators can send text and attachments without deletion or reminder', async () => {
  const f = fixture({ member: { permissions: { has: () => true } }, attachments: { size: 1 } });
  await enforceLinksOnly(f.message, 'guild', 'links', assert.fail);
  assert.deepEqual(f.counts(), [0, 0]);
});

test('fetches uncached members and preserves posts if permissions cannot be checked', async () => {
  const admin = fixture({ member: null, guild: { members: { fetch: async () => ({ permissions: { has: () => true } }) } } });
  await enforceLinksOnly(admin.message, 'guild', 'links', assert.fail);
  assert.deepEqual(admin.counts(), [0, 0]);
  let errors = 0;
  const missing = fixture({ member: null });
  await enforceLinksOnly(missing.message, 'guild', 'links', () => { errors++; });
  assert.deepEqual(missing.counts(), [0, 0]);
  assert.equal(errors, 1);
});

test('failed deletion sends no reminder and closed DMs do not reject the handler', async () => {
  let errors = 0;
  const failed = fixture({ delete: async () => { throw new Error('no permission'); } });
  await enforceLinksOnly(failed.message, 'guild', 'links', () => { errors++; });
  assert.deepEqual(failed.counts(), [0, 0]);
  const closed = fixture({ author: { bot: false, send: async () => { throw new Error('closed DMs'); } } });
  await enforceLinksOnly(closed.message, 'guild', 'links', () => { errors++; });
  assert.equal(errors, 2);
});
