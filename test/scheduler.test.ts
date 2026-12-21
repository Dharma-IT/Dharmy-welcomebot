import assert from 'node:assert/strict';
import test from 'node:test';
import { scheduledSlot, startScheduledMessages } from '../src/scheduler.js';
import { scheduledChannelIds, scheduledMessage } from '../src/scheduled-message.js';
import type { Client } from 'discord.js';

test('Tuesday and Thursday at 2:30 PM fixed EST, including summer', () => {
  assert.equal(scheduledSlot(new Date('2026-12-22T19:30:00Z')), '2026-12-22T14:30');
  assert.equal(scheduledSlot(new Date('2026-12-24T19:30:59Z')), '2026-12-24T14:30');
  assert.equal(scheduledSlot(new Date('2026-07-07T19:30:00Z')), '2026-07-07T14:30');
  for (const date of ['2026-12-23T19:30:00Z', '2026-12-22T19:29:59Z', '2026-12-22T19:31:00Z', '2026-07-07T18:30:00Z']) {
    assert.equal(scheduledSlot(new Date(date)), undefined);
  }
});

test('disabled configuration does not access Discord', () => {
  const enabled = scheduledMessage.enabled;
  scheduledMessage.enabled = false;
  const client = new Proxy({} as Client, { get() { throw new Error('Unexpected Discord access'); } });
  try {
    const stop = startScheduledMessages(client, 'unused', () => {}, () => assert.fail('Unexpected error'));
    stop();
  } finally { scheduledMessage.enabled = enabled; }
  assert.equal(scheduledMessage.channelIds.length, 49);
  assert.equal(new Set(scheduledMessage.channelIds).size, 49);
});

test('test override targets only the test channel and can be removed', () => {
  assert.equal(scheduledMessage.enabled, true);
  assert.deepEqual(scheduledChannelIds(), ['1584642123423162489']);
  const testChannelId = scheduledMessage.testChannelId;
  try {
    scheduledMessage.testChannelId = null;
    assert.deepEqual(scheduledChannelIds(), scheduledMessage.channelIds);
  } finally { scheduledMessage.testChannelId = testChannelId; }
});
