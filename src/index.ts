import { ChannelType, Client, Events, GatewayIntentBits, Partials, PermissionFlagsBits, type TextChannel } from 'discord.js';
import { readConfig } from './config.js';
import { JoinGuard, joinKey, welcomeMessage } from './welcome.js';
import { handleSay, sayCommand } from './say.js';
import { enforceLinksOnly } from './links-only.js';
import { startScheduledMessages } from './scheduler.js';
import { startAdmin } from './admin.js';

const log = (message: string) => console.log(`${new Date().toISOString()} ${message}`);

async function main(): Promise<void> {
  const config = readConfig();
  const report = (context: string, error: unknown): void => {
    // Log messages only: raw API objects may contain credentials or request data.
    const raw = error instanceof Error ? error.message : 'Unknown error';
    console.error(`${new Date().toISOString()} ${context}: ${raw.split(config.token).join('[REDACTED]')}`);
  };
  const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent], partials: [Partials.Message] });
  const guard = new JoinGuard();
  let stopping = false;
  let initialized = false;
  let stopScheduledMessages = (): void => {};
  let stopAdmin = (): void => {};
  const shutdown = (code: number): void => {
    if (stopping) return;
    stopping = true;
    stopScheduledMessages();
    stopAdmin();
    log('Stopping Dharmy.');
    client.destroy();
    process.exitCode = code;
  };
  const getChannel = async (): Promise<TextChannel> => {
    const guild = await client.guilds.fetch(config.guildId);
    const channel = await guild.channels.fetch(config.welcomeChannelId);
    if (!channel || channel.type !== ChannelType.GuildText) {
      throw new Error('WELCOME_CHANNEL_ID must identify a standard text channel in GUILD_ID.');
    }
    const me = await guild.members.fetchMe();
    const missing = channel.permissionsFor(me).missing([
      PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks,
    ]);
    if (missing.length) throw new Error(`Missing channel permissions: ${missing.join(', ')}`);
    return channel;
  };
  client.once(Events.ClientReady, async ready => {
    try {
      if (ready.application.id !== config.clientId) throw new Error('CLIENT_ID does not match the logged-in bot application.');
      initialized = true;
      log(`Dharmy connected as ${ready.user.tag} using existing application ${ready.application.id}.`);
      stopScheduledMessages = startScheduledMessages(client, config.guildId, log, report);
      stopAdmin = startAdmin(client, config.guildId, log, report);
      try {
        const guild = await ready.guilds.fetch(config.guildId);
        const channel = await guild.channels.fetch(config.linksOnlyChannelId);
        if (!channel || channel.type !== ChannelType.GuildText) throw new Error('LINKS_ONLY_CHANNEL_ID must identify a standard text channel in GUILD_ID.');
        const me = await guild.members.fetchMe();
        if (!channel.permissionsFor(me).has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ManageMessages])) throw new Error('Links-only channel requires View Channel and Manage Messages.');
        log(`Links-only moderation enabled in ${channel.id}.`);
      } catch (error) { report('Links-only channel unavailable; correct configuration/permissions', error); }
      try {
        await ready.application.commands.create(sayCommand.toJSON(), config.guildId);
        log('Admin-only /say command registered.');
      } catch (error) {
        report('Could not register /say; check applications.commands authorization', error);
      }
      if (!config.welcomesEnabled) log('Automatic welcome messages are paused. /say remains available.');
      else try {
        await getChannel();
        log('Welcome channel and permissions verified.');
      } catch (error) {
        report('Welcome channel unavailable; correct configuration/permissions. Joins will recheck', error);
      }
    } catch (error) { report('Startup validation failed', error); shutdown(1); }
  });
  client.on(Events.GuildMemberAdd, async member => {
    if (!config.welcomesEnabled || !initialized || stopping || member.guild.id !== config.guildId) return;
    log(`Member joined: ${member.id} in guild ${member.guild.id}.`);
    if (member.joinedTimestamp === null) {
      log(`Skipping ${member.id}: join timestamp missing; cannot safely deduplicate.`);
      return;
    }
    const key = joinKey(member.guild.id, member.id, member.joinedTimestamp);
    // Reserve before awaiting network I/O, including simultaneous duplicate events.
    if (!guard.claim(key)) return;
    try {
      const channel = await getChannel();
      await channel.send(welcomeMessage(member.id, key));
      log(`Welcome sent for ${member.id}.`);
    } catch (error) { report(`Could not welcome ${member.id}; check permissions and Discord availability`, error); }
  });
  client.on(Events.MessageCreate, async message => {
    if (!initialized || stopping) return;
    await enforceLinksOnly(message, config.guildId, config.linksOnlyChannelId, report);
  });
  client.on(Events.MessageUpdate, async (_old, updated) => {
    if (!initialized || stopping || updated.guildId !== config.guildId || updated.channelId !== config.linksOnlyChannelId) return;
    try {
      const message = updated.partial ? await updated.fetch() : updated;
      await enforceLinksOnly(message, config.guildId, config.linksOnlyChannelId, report);
    } catch (error) { report('Could not check edited links-only message', error); }
  });
  client.on(Events.InteractionCreate, async interaction => {
    if (!initialized || stopping || !interaction.isChatInputCommand() || interaction.commandName !== 'say') return;
    try {
      await handleSay(interaction, config.guildId);
    } catch (error) {
      report('Could not complete /say', error);
      // A send may have succeeded before its confirmation failed; never resend here.
      const content = 'Could not complete the command. Check the destination channel before retrying; the message may already have been sent.';
      try {
        if (interaction.deferred || interaction.replied) await interaction.editReply(content);
        else await interaction.reply({ content, flags: 64 });
      } catch (replyError) { report('Could not report /say failure', replyError); }
    }
  });
  client.on(Events.Error, error => report('Discord client error', error));
  client.on(Events.ShardError, error => report('Discord gateway error', error));
  client.on(Events.ShardReconnecting, id => log(`Gateway shard ${id} reconnecting.`));
  client.on(Events.ShardDisconnect, (event, id) => {
    log(`Gateway shard ${id} disconnected (code ${event.code}).`);
    if ([4004, 4010, 4011, 4012, 4013, 4014].includes(event.code)) shutdown(1);
  });
  process.once('SIGINT', () => shutdown(0));
  process.once('SIGTERM', () => shutdown(0));
  try { await client.login(config.token); }
  catch (error) { report('Discord login failed', error); shutdown(1); }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Startup failed');
  process.exitCode = 1;
});
