import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:net';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ChannelType, type Client, type MessageCreateOptions } from 'discord.js';
import { startAdmin } from '../src/admin.js';

test('authenticated admin API resolves owners before queueing and delivers distinct per-channel mentions', async () => {
  const probe = createServer();
  await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve));
  const address = probe.address();
  assert.ok(address && typeof address === 'object');
  const port = address.port;
  await new Promise<void>((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
  const dir = mkdtempSync(join(tmpdir(), 'dharmy-api-'));
  const keys = ['PORT', 'ADMIN_HOST', 'ADMIN_ENABLED', 'ADMIN_PASSWORD', 'ADMIN_DATA_FILE'];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  Object.assign(process.env, { PORT: String(port), ADMIN_HOST: '127.0.0.1', ADMIN_ENABLED: 'true', ADMIN_PASSWORD: '0042', ADMIN_DATA_FILE: join(dir, 'jobs.json') });
  const hazel = '1587196808537309344';
  const lupita = '1587147934439313599';
  const ownerA = '123456789012345678';
  const ownerB = '223456789012345678';
  const sent: { channelId: string; options: MessageCreateOptions }[] = [];
  let members = new Map([
    [ownerA, { id: ownerA, user: { username: 'hazel01046', bot: false } }],
    [ownerB, { id: ownerB, user: { username: 'lupitalopez0147', bot: false } }],
  ]);
  const guild = {
    channels: { fetch: async (channelId: string) => ({ type: ChannelType.GuildText, permissionsFor: () => ({ has: () => true }), send: async (options: MessageCreateOptions) => { sent.push({ channelId, options }); } }) },
    members: { fetchMe: async () => ({}), fetch: async (options: { user?: string }) => {
      if (!options.user) return members;
      const member = members.get(options.user);
      if (!member) throw Error('Member left');
      return member;
    } },
  };
  const client = { isReady: () => true, guilds: { fetch: async () => guild } } as unknown as Client;
  const stop = startAdmin(client, 'test-guild', () => {}, () => {});
  const base = `http://127.0.0.1:${port}`;
  const headers = { Authorization: 'Bearer 0042', 'Content-Type': 'application/json' };
  try {
    const logo = await fetch(base + '/NEW%20LOGO%201.jpg');
    assert.equal(logo.status, 200);
    assert.equal(logo.headers.get('content-type'), 'image/jpeg');
    assert.ok((await logo.arrayBuffer()).byteLength > 0);
    assert.equal((await fetch(base + '/api/jobs')).status, 401);
    const info = await (await fetch(base + '/api/jobs', { headers })).json();
    assert.equal(info.features.ownerMentions, true);
    assert.equal(info.channels.find((c: { id: string }) => c.id === hazel).ownerUsername, 'hazel01046');
    const payload = { mode: 'now', message: 'Hello @everyone', mentionOwners: true, channelIds: [hazel, lupita], ownerMentions: { [hazel]: ownerB } };
    const response = await fetch(base + '/api/jobs', { method: 'POST', headers, body: JSON.stringify(payload) });
    assert.equal(response.status, 201);
    const job = await response.json();
    assert.deepEqual(job.ownerMentions, { [hazel]: ownerA, [lupita]: ownerB });
    for (let attempt = 0; attempt < 40; attempt++) {
      const state = await (await fetch(base + '/api/jobs', { headers })).json();
      if (state.jobs[0].status === 'complete') break;
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.equal(sent.length, 2);
    assert.equal(sent[0]?.options.content, `<@${ownerA}> Hello @everyone`);
    assert.deepEqual(sent[1]?.options.allowedMentions, { parse: [], users: [ownerB] });
    members = new Map();
    const rejected = await fetch(base + '/api/jobs', { method: 'POST', headers, body: JSON.stringify(payload) });
    assert.equal(rejected.status, 400);
    assert.match((await rejected.json()).error, /No message queued/);
    const final = await (await fetch(base + '/api/jobs', { headers })).json();
    assert.equal(final.jobs.length, 1);
    assert.equal(sent.length, 2);
    for (let n = 0; n < 5; n++) {
      assert.equal((await fetch(base + '/api/jobs', { headers: { Authorization: 'Bearer 1111' } })).status, 401);
    }
    const limited = await fetch(base + '/api/jobs', { headers });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
    assert.match((await limited.json()).error, /Too many incorrect PIN attempts/);
  } finally {
    stop();
    for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
    rmSync(dir, { recursive: true, force: true });
  }
});
