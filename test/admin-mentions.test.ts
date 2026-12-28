import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { adminChannels } from '../src/admin-channels.js';
import { channelOwners } from '../src/channel-owners.js';
import { adminMessage, resolveOwnerMentions, validateMentionLengths } from '../src/admin-mentions.js';
import { AdminQueue, validateDraft } from '../src/admin-queue.js';

const hazel = { id: '1587196808537309344', name: 'hazel01046', ownerUsername: 'hazel01046' };
const lupita = { id: '1587147934439313599', name: 'lupitalopez0147', ownerUsername: 'lupitalopez0147' };
const firstId = '123456789012345678';
const secondId = '223456789012345678';
const draft = { message: 'Hello @everyone <@999999999999999999>', imageUrl: '', callUrl: '', sendAt: new Date(0).toISOString() };
const member = (id: string, username: string, bot = false) => ({ id, user: { username, bot } });

test('all supplied usernames have unique saved destinations, including four newly supplied IDs', () => {
  assert.equal(Object.keys(channelOwners).length, 62);
  for (const [id, ownerUsername] of Object.entries(channelOwners)) {
    assert.equal(adminChannels.filter(c => c.id === id).length, 1);
    assert.equal(adminChannels.find(c => c.id === id)?.ownerUsername, ownerUsername);
    assert.ok(!ownerUsername.includes('\\'));
  }
  for (const id of ['1582412622878347304', '1582413201369341962', '1582430885892857927', '1582449505205362780']) {
    assert.ok(adminChannels.some(c => c.id === id && !c.ownerUsername));
  }
});

test('owner matching uses exact human usernames, never substrings or nicknames', () => {
  assert.deepEqual(resolveOwnerMentions([hazel, lupita, adminChannels[0]!], [member(firstId, 'Hazel01046'), member(secondId, 'lupitalopez0147')]), {
    [hazel.id]: firstId, [lupita.id]: secondId,
  });
  for (const members of [[], [member(firstId, 'hazel01046_extra')], [member(firstId, 'hazel01046', true)], [member(firstId, 'hazel01046'), member(secondId, 'hazel01046')]]) {
    assert.throws(() => resolveOwnerMentions([hazel], members), /No message queued.*hazel01046/);
  }
});

test('each channel pings only its saved owner and disabled/legacy jobs suppress all pings', () => {
  const enabled = { ...draft, mentionOwners: true, ownerMentions: { [hazel.id]: firstId, [lupita.id]: secondId } };
  assert.equal(adminMessage(enabled, hazel.id).content, `<@${firstId}> ${draft.message}`);
  assert.deepEqual(adminMessage(enabled, hazel.id).allowedMentions, { parse: [], users: [firstId] });
  assert.deepEqual(adminMessage(enabled, lupita.id).allowedMentions, { parse: [], users: [secondId] });
  assert.deepEqual(adminMessage(enabled, adminChannels[0]!.id).allowedMentions, { parse: [], users: [] });
  assert.deepEqual(adminMessage({ ...enabled, mentionOwners: false }, hazel.id).allowedMentions, { parse: [], users: [] });
  assert.equal(adminMessage(draft, hazel.id).content, draft.message);
  assert.deepEqual(adminMessage(draft, hazel.id).allowedMentions, { parse: [], users: [] });
});

test('validation ignores client-supplied recipient IDs and enforces final length with mention', () => {
  const validated = validateDraft({ mode: 'now', message: 'Hi', mentionOwners: true, ownerMentions: { [hazel.id]: secondId } });
  assert.equal(validated.mentionOwners, true);
  assert.equal(validated.ownerMentions, undefined);
  assert.equal(validateDraft({ mode: 'now', message: 'Hi' }).mentionOwners, false);
  assert.throws(() => validateDraft({ mode: 'now', message: 'Hi', mentionOwners: 'true' }), /on or off/);
  const enabled = { ...draft, mentionOwners: true, ownerMentions: { [hazel.id]: firstId } };
  assert.doesNotThrow(() => validateMentionLengths({ ...enabled, message: 'a'.repeat(1978) }, [hazel.id]));
  assert.throws(() => validateMentionLengths({ ...enabled, message: 'a'.repeat(1979) }, [hazel.id]), /2,000/);
  assert.throws(() => adminMessage({ ...enabled, ownerMentions: { [hazel.id]: 'not-an-id' } }, hazel.id), /Invalid saved/);
});

test('queued owner IDs and toggle survive restart and are unaffected by later username changes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dharmy-mentions-'));
  try {
    const file = join(dir, 'jobs.json');
    const queue = new AdminQueue(file);
    const ownerMentions = resolveOwnerMentions([hazel], [member(firstId, 'hazel01046')]);
    queue.add({ ...draft, mentionOwners: true, ownerMentions }, [hazel.id]);
    const restored = new AdminQueue(file);
    let sent = 0;
    await restored.deliver(async (job, id) => {
      assert.deepEqual(adminMessage(job, id).allowedMentions, { parse: [], users: [firstId] });
      sent++;
    });
    assert.equal(sent, 1);
    assert.equal(new AdminQueue(file).jobs[0]?.ownerMentions?.[hazel.id], firstId);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
