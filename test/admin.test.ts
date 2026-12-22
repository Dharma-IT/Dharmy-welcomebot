import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AdminQueue, validateDraft } from '../src/admin-queue.js';

test('validates time, HTTPS media, and Discord combined content length', () => {
  const now = Date.parse('2026-12-22T06:00:00Z');
  assert.equal(validateDraft({ mode: 'now', message: ' Hello ' }, now).message, 'Hello');
  assert.equal(validateDraft({ mode: 'schedule', message: 'Hi', sendAt: '2026-12-22T14:15:00+08:00' }, now).sendAt, '2026-12-22T06:15:00.000Z');
  for (const input of [
    { mode: 'now', message: '' },
    { mode: 'now', message: 'x'.repeat(1990), callUrl: 'https://discord.com/channels/123' },
    { mode: 'now', imageUrl: 'file:///secret' },
    { mode: 'schedule', message: 'Hi', sendAt: '2026-12-21T00:00:00Z' },
  ]) assert.throws(() => validateDraft(input, now));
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
