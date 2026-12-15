import { PermissionFlagsBits, type Message } from 'discord.js';

// Accept one or more bare HTTP(S) links, optionally wrapped in angle brackets.
export function containsOnlyLinks(content: string): boolean {
  const tokens = content.trim().split(/\s+/);
  return tokens.every(token => {
    const value = token.startsWith('<') && token.endsWith('>') ? token.slice(1, -1) : token;
    if (!/^https?:\/\//i.test(value) || /[<>]/.test(value)) return false;
    try {
      const url = new URL(value);
      return Boolean(url.hostname) && !url.username && !url.password;
    } catch { return false; }
  });
}

export async function enforceLinksOnly(
  message: Message, guildId: string, channelId: string,
  report: (context: string, error: unknown) => void,
): Promise<void> {
  if (message.guildId !== guildId || message.channelId !== channelId || message.author.bot || message.webhookId || message.system) return;
  if (containsOnlyLinks(message.content) && !message.attachments.size && !message.stickers.size && !message.poll) return;
  try {
    const member = message.member ?? await message.guild?.members.fetch(message.author.id);
    if (!member) throw new Error('Could not resolve member permissions.');
    if (member.permissions.has(PermissionFlagsBits.Administrator)) return;
  } catch (error) {
    report('Could not check administrator exemption; leaving message unchanged', error);
    return;
  }
  try {
    await message.delete();
  } catch (error) {
    report('Could not remove non-link message; check Manage Messages permission', error);
    return;
  }
  try {
    await message.author.send({
      content: `Solo se permiten enlaces en <#${channelId}>. Tu mensaje se ha eliminado. Publica únicamente enlaces que comiencen con https:// o http://, sin texto adicional.`,
      allowedMentions: { parse: [] },
    });
  } catch (error) { report('Could not send links-only reminder; member may have DMs disabled', error); }
}
