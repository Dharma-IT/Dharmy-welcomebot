import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, type ChatInputCommandInteraction } from 'discord.js';

export const sayCommand = new SlashCommandBuilder()
  .setName('say')
  .setDescription('Send a one-time message as Dharmy (administrators only).')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addChannelOption(option => option.setName('channel').setDescription('Where to send the message')
    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
  .addStringOption(option => option.setName('message').setDescription('The message to send')
    .setMinLength(1).setMaxLength(2000).setRequired(true));

export async function handleSay(interaction: ChatInputCommandInteraction, guildId: string): Promise<void> {
  if (interaction.guildId !== guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    await interaction.reply({ content: 'Only server administrators can use this command in the configured server.', flags: MessageFlags.Ephemeral });
    return;
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guild = await interaction.client.guilds.fetch(guildId);
  const channel = await guild.channels.fetch(interaction.options.getChannel('channel', true).id);
  if (!channel || (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)) {
    await interaction.editReply('Choose a text or announcement channel in this server.');
    return;
  }
  const message = interaction.options.getString('message', true);
  if (!message.trim()) {
    await interaction.editReply('The message cannot be blank.');
    return;
  }
  const me = await guild.members.fetchMe();
  if (!channel.permissionsFor(me).has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
    await interaction.editReply('I need View Channel and Send Messages permissions in that channel.');
    return;
  }
  const sent = await channel.send({ content: message, allowedMentions: { parse: [] }, nonce: interaction.id, enforceNonce: true });
  await interaction.editReply(`Message sent: ${sent.url}`);
}
