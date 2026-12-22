import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AdminQueue, estToUtc, validateDraft } from '../src/admin-queue.js';
import { adminChannels, selectedChannels } from '../src/admin-channels.js';

test('validates time, HTTPS media, and Discord combined content length', () => {
  const now = Date.parse('2026-12-22T06:00:00Z');
  assert.equal(validateDraft({ mode: 'now', message: ' Hello ' }, now).message, 'Hello');
  assert.equal(validateDraft({ mode: 'schedule', message: 'Hi', sendAt: '2026-12-22T14:15' }, now).sendAt, '2026-12-22T19:15:00.000Z');
  for (const input of [
    { mode: 'now', message: '' },
    { mode: 'now', message: 'x'.repeat(1990), callUrl: 'https://discord.com/channels/123' },
    { mode: 'now', imageUrl: 'file:///secret' },
    { mode: 'schedule', message: 'Hi', sendAt: '2026-12-21T00:00:00Z' },
  ]) assert.throws(() => validateDraft(input, now));
});

test('EST is fixed UTC-5 in winter and summer and rejects invalid calendar dates', () => {
  assert.equal(new Date(estToUtc('2026-07-07T14:15')).toISOString(), '2026-07-07T19:15:00.000Z');
  assert.equal(new Date(estToUtc('2026-12-22T23:15')).toISOString(), '2026-12-23T04:15:00.000Z');
  for (const date of ['2026-02-30T14:15', '2026-12-22T25:15', '2026-12-22T14:15Z', '']) assert.throws(() => estToUtc(date));
});

test('channel selection includes named channels first and rejects missing or unknown destinations', () => {
  assert.deepEqual(adminChannels.slice(0, 2), [
    { id: '1578451170660192469', name: 'announcements' },
    { id: '1579553463652851792', name: 'group calls' },
  ]);
  assert.equal(adminChannels.length, 51);
  assert.equal(new Set(adminChannels.map(channel => channel.id)).size, 51);
  const id = adminChannels[1]!.id;
  assert.deepEqual(selectedChannels([id, id]), [id]);
  for (const input of [undefined, [], ['unknown'], [id, 123]]) assert.throws(() => selectedChannels(input));
});

test('one-time jobs survive restart, honor due times, record partial failures, and cancel', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dharmy-'));
  try {
    const file = join(dir, 'jobs.json');
    const queue = new AdminQueue(file);
    const now = Date.now();
    const draft = { message: 'Hi', imageUrl: '', callUrl: '', sendAt: new Date(now + 60_000).toISOString() };
    const job = queue.add(draft, ['a', 'a', 'b']);
    const cancelled = queue.add(draft, ['c']);
    assert.equal(queue.cancel(cancelled.id), true);
    const restored = new AdminQueue(file);
    const sent: string[] = [];
    const send = async (_job: unknown, id: string) => { sent.push(id); if (id === 'b') throw Error('Denied'); };
    await restored.deliver(send, now);
    assert.deepEqual(sent, []);
    await restored.deliver(send, now + 60_000);
    await restored.deliver(send, now + 120_000);
    assert.deepEqual(sent, ['a', 'b']);
    const completed = new AdminQueue(file).jobs.find(item => item.id === job.id)!;
    assert.equal(completed.status, 'complete');
    assert.deepEqual(completed.results, [{ channelId: 'a', ok: true }, { channelId: 'b', ok: false }]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('interrupted deliveries are retained for review and never automatically replayed', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dharmy-'));
  try {
    const file = join(dir, 'jobs.json');
    const queue = new AdminQueue(file);
    const job = queue.add({ message: 'Hi', imageUrl: '', callUrl: '', sendAt: new Date(0).toISOString() }, ['a']);
    job.status = 'sending';
    queue.save();
    const restored = new AdminQueue(file);
    await restored.deliver(async () => assert.fail('Must not replay'));
    assert.equal(restored.jobs[0]?.status, 'interrupted');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
