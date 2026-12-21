import { ChannelType, PermissionFlagsBits, type Client } from 'discord.js';
import { createHash } from 'node:crypto';
import { scheduledMessage } from './scheduled-message.js';

export function scheduledNonce(guildId: string, channelId: string, slot: string): string {
  return createHash('sha256').update(`scheduled:${guildId}:${channelId}:${slot}`).digest('hex').slice(0, 24);
}

export function scheduledSlot(now: Date): string | undefined {
  const schedule = scheduledMessage.schedule;
  const local = new Date(now.getTime() + schedule.utcOffsetHours * 60 * 60 * 1000);
  if (!schedule.weekdays.includes(local.getUTCDay()) ||
      local.getUTCHours() !== schedule.hour || local.getUTCMinutes() !== schedule.minute) return;
  return local.toISOString().slice(0, 16);
}

export function startScheduledMessages(
  client: Client,
  guildId: string,
  log: (message: string) => void,
  report: (context: string, error: unknown) => void,
): () => void {
  if (!scheduledMessage.enabled) {
    log('Scheduled messages are disabled in src/scheduled-message.ts.');
    return () => {};
  }
  let lastSlot: string | undefined;
  let running = false;
  let stopped = false;
  const tick = async (): Promise<void> => {
    if (stopped || running || !client.isReady()) return;
    const slot = scheduledSlot(new Date());
    if (!slot || slot === lastSlot) return;
    lastSlot = slot;
    running = true;
    try {
      const guild = await client.guilds.fetch(guildId);
      const me = await guild.members.fetchMe();
      for (const id of new Set(scheduledMessage.channelIds)) {
        if (stopped) break;
        try {
          const channel = await guild.channels.fetch(id);
          if (!channel || (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)) {
            throw new Error('Destination must be a text or announcement channel in the configured server.');
          }
          if (!channel.permissionsFor(me).has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
            throw new Error('Missing View Channel or Send Messages permission.');
          }
          // Stable across worker restarts and replicas; Discord suppresses recent repeated nonces.
          await channel.send({
            content: scheduledMessage.message,
            allowedMentions: { parse: [] },
            nonce: scheduledNonce(guildId, id, slot),
            enforceNonce: true,
          });
          log(`Scheduled message sent to ${id}.`);
        } catch (error) { report(`Could not send scheduled message to ${id}`, error); }
      }
    } catch (error) { report('Scheduled message delivery failed', error); }
    finally { running = false; }
  };
  const timer = setInterval(() => { void tick(); }, 15_000);
  void tick();
  log('Scheduled messages enabled: Tuesday and Thursday at 2:30 PM fixed EST (UTC-5).');
  return () => { stopped = true; clearInterval(timer); };
}
