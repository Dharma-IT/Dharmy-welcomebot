import type { MessageCreateOptions } from 'discord.js';
import type { AdminChannel } from './admin-channels.js';
import type { Draft } from './admin-queue.js';

type MemberIdentity = { id: string; user: { username: string; bot: boolean } };

// Only exact Discord usernames qualify, never nicknames, partial matches or display names.
// Resolve once before queueing and save IDs so renames cannot redirect scheduled pings.
export function resolveOwnerMentions(channels: AdminChannel[], members: Iterable<MemberIdentity>): Record<string, string> {
  const byUsername = new Map<string, string[]>();
  for (const member of members) {
    if (member.user.bot) continue;
    const key = member.user.username.toLowerCase();
    byUsername.set(key, [...(byUsername.get(key) || []), member.id]);
  }
  const recipients: Record<string, string> = {};
  const unresolved: string[] = [];
  for (const channel of channels) {
    if (!channel.ownerUsername) continue;
    const matches = byUsername.get(channel.ownerUsername.toLowerCase()) || [];
    if (matches.length !== 1) unresolved.push(`@${channel.ownerUsername} (${channel.id})`);
    else recipients[channel.id] = matches[0]!;
  }
  if (unresolved.length) throw new Error(`No message queued. Could not uniquely match these Discord usernames: ${unresolved.join(', ')}. Correct the usernames or turn off owner mentions.`);
  return recipients;
}

export function adminMessage(draft: Draft, channelId: string): MessageCreateOptions {
  const recipient = draft.mentionOwners ? draft.ownerMentions?.[channelId] : undefined;
  if (recipient && !/^\d{17,20}$/.test(recipient)) throw new Error('Invalid saved owner ID.');
  const body = [draft.message, draft.callUrl].filter(Boolean).join('\n\n');
  const content = [recipient ? `<@${recipient}>` : '', body].filter(Boolean).join(' ');
  if (content.length > 2000) throw new Error('Message, owner mention and call link together must fit within 2,000 characters.');
  return {
    content: content || undefined,
    embeds: draft.imageUrl ? [{ image: { url: draft.imageUrl } }] : [],
    allowedMentions: { parse: [], users: recipient ? [recipient] : [] },
  };
}

export function validateMentionLengths(draft: Draft, channelIds: string[]): void {
  for (const id of channelIds) adminMessage(draft, id);
}
