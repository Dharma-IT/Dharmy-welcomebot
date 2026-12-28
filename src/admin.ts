import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { resolve } from 'node:path';
import { ChannelType, PermissionFlagsBits, type Client } from 'discord.js';
import { AdminQueue, validateDraft } from './admin-queue.js';
import { adminPage } from './admin-page.js';
import { adminChannels, selectedChannels } from './admin-channels.js';
import { scheduledNonce } from './scheduler.js';
import { adminConfig } from './admin-config.js';
import { adminMessage, resolveOwnerMentions, validateMentionLengths } from './admin-mentions.js';
import { AdminLoginLimiter } from './admin-login.js';

export function startAdmin(client: Client, guildId: string, log: (message: string) => void, report: (context: string, error: unknown) => void): () => void {
  const credential = process.env.ADMIN_PASSWORD || String(randomInt(10_000)).padStart(4, '0');
  const loginLimiter = new AdminLoginLimiter();
  const { host, port, enabled } = adminConfig();
  if (!enabled) {
    // Keep the web-service port and health check available without an admin portal or queue.
    const server = createServer((req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'GET' && req.url === '/healthz') {
        const ready = client.isReady();
        res.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ready }));
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    server.on('error', error => report('Health HTTP server failed', error));
    server.listen(port, host, () => log(`Admin portal disabled; health check listening on ${host}:${port}.`));
    return () => { server.close(); };
  }
  const queue = new AdminQueue(resolve(process.env.ADMIN_DATA_FILE || 'data/admin-jobs.json'));
  let running = false;
  let stopped = false;
  const tick = async (): Promise<void> => {
    if (running || stopped || !client.isReady()) return;
    running = true;
    try {
      await queue.deliver(async (job, channelId) => {
        if (stopped || !client.isReady()) throw new Error('Bot is stopping or disconnected.');
        try {
          const guild = await client.guilds.fetch(guildId);
          const channel = await guild.channels.fetch(channelId);
          if (!channel || (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)) throw new Error('Destination must be a text or announcement channel.');
          const me = await guild.members.fetchMe();
          const permissions = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
          if (job.imageUrl) permissions.push(PermissionFlagsBits.EmbedLinks);
          if (!channel.permissionsFor(me).has(permissions)) throw new Error('Missing channel permissions.');
          const ownerId = job.mentionOwners ? job.ownerMentions?.[channelId] : undefined;
          if (ownerId) await guild.members.fetch({ user: ownerId, force: true }); // Do not ping a recipient who left the server.
          await channel.send({ ...adminMessage(job, channelId), nonce: scheduledNonce(guildId, channelId, `admin:${job.id}`), enforceNonce: true });
          log(`Admin message ${job.id} sent to ${channelId}.`);
        } catch (error) { report(`Admin message ${job.id} failed for ${channelId}`, error); throw error; }
      });
    } catch (error) {
      // Stop delivery on a persistence failure; restart requires reviewing interrupted jobs.
      stopped = true;
      report('Admin queue stopped; inspect storage and restart the bot', error);
    } finally { running = false; }
  };
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    const json = (status: number, value: unknown): void => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (req.url === '/healthz' && req.method === 'GET') { json(!stopped && client.isReady() ? 200 : 503, { ready: !stopped && client.isReady() }); return; }
    if (req.url === '/' && req.method === 'GET') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(adminPage); return; }
    if (req.url === '/NEW%20LOGO%201.jpg' && req.method === 'GET') {
      try {
        const logo = readFileSync(new URL('../public/NEW LOGO 1.jpg', import.meta.url));
        res.writeHead(200, { 'Content-Type': 'image/jpeg' });
        res.end(logo);
      } catch (error) { report('Could not load admin logo', error); res.writeHead(404); res.end(); }
      return;
    }
    const supplied = Buffer.from(req.headers.authorization || '');
    const retryAfter = loginLimiter.retryAfter();
    if (retryAfter) { res.setHeader('Retry-After', String(retryAfter)); json(429, { error: `Too many incorrect PIN attempts. Try again in ${retryAfter} seconds.` }); return; }
    const expected = Buffer.from(`Bearer ${credential}`);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      if (supplied.length) loginLimiter.failed();
      json(401, { error: 'Incorrect admin PIN.' }); return;
    }
    loginLimiter.succeeded();
    try {
      if (req.url === '/api/jobs' && req.method === 'GET') { json(200, { channels: adminChannels, channelIds: adminChannels.map(channel => channel.id), jobs: queue.jobs, features: { ownerMentions: true } }); return; }
      if (req.method !== 'POST' || !['/api/jobs', '/api/cancel'].includes(req.url || '')) { json(404, { error: 'Not found.' }); return; }
      if (stopped) { json(503, { error: 'Queue unavailable. Inspect bot logs and restart.' }); return; }
      if (!req.headers['content-type']?.startsWith('application/json')) { json(415, { error: 'JSON required.' }); return; }
      let body = '';
      for await (const chunk of req) { body += chunk.toString(); if (Buffer.byteLength(body) > 20_000) { json(413, { error: 'Request too large.' }); return; } }
      let input: Record<string, unknown>;
      try { input = JSON.parse(body); if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error(); }
      catch { json(400, { error: 'Invalid JSON object.' }); return; }
      if (req.url === '/api/cancel') { json(queue.cancel(String(input.id)) ? 200 : 409, { message: 'Only queued messages can be cancelled.' }); return; }
      let draft;
      let channelIds;
      try { draft = validateDraft(input); channelIds = selectedChannels(input.channelIds); } catch (error) { json(400, { error: error instanceof Error ? error.message : 'Invalid message.' }); return; }
      if (draft.mentionOwners) {
        try {
          const channels = adminChannels.filter(channel => channelIds.includes(channel.id));
          if (channels.some(channel => channel.ownerUsername)) {
            const guild = await client.guilds.fetch(guildId);
            const members = await guild.members.fetch({ time: 30_000 });
            draft.ownerMentions = resolveOwnerMentions(channels, members.values());
          }
          validateMentionLengths(draft, channelIds);
        } catch (error) {
          report('Could not prepare owner mentions', error);
          json(400, { error: error instanceof Error ? error.message : 'Could not resolve channel owners. No message queued.' });
          return;
        }
      }
      const job = queue.add(draft, channelIds);
      json(201, job);
      void tick();
    } catch (error) { report('Admin request failed', error); if (!res.headersSent) json(500, { error: 'Could not save this change. Check bot logs before retrying.' }); }
  });
  server.requestTimeout = 15_000;
  server.on('error', error => { report('Admin HTTP server failed', error); });
  server.listen(port, host, () => {
    log(`Dharmy admin listening on ${host}:${port}.`);
    log(`Dharmy admin URL: ${process.env.RENDER_EXTERNAL_URL || `http://127.0.0.1:${port}`}`);
    if (!process.env.ADMIN_PASSWORD) console.log(`Temporary Dharmy admin PIN: ${credential}`);
  });
  const timer = setInterval(() => { void tick(); }, 1000);
  void tick();
  return () => { stopped = true; clearInterval(timer); server.close(); };
}
