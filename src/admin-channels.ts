import { scheduledMessage } from './scheduled-message.js';
import { channelOwners } from './channel-owners.js';

export type AdminChannel = { id: string; name: string; ownerUsername?: string };

const namedChannels = [
  { id: '1578451170660192469', name: 'announcements' },
  { id: '1579553463652851792', name: 'group calls' },
];
export const adminChannels: AdminChannel[] = [
  ...namedChannels,
  ...[...new Set([
    ...scheduledMessage.channelIds,
    ...Object.keys(channelOwners),
    '1582447750912548894',
    '1584665298626420776',
    '1584666495559143555',
    '1584992783876493332',
    '1585007591283752980',
    '1585010392709730475',
    '1585059530646229072',
    '1587110483796689016',
    '1587122975327518800',
    '1585342120410095776',
    '1585659569579753482',
    '1587196808537309344',
    '1587147934439313599',
  ])]
    .filter(id => !namedChannels.some(channel => channel.id === id))
    .map(id => ({ id, name: channelOwners[id] || id, ...(channelOwners[id] ? { ownerUsername: channelOwners[id] } : {}) })),
];

export function selectedChannels(input: unknown): string[] {
  if (!Array.isArray(input) || input.length === 0) throw new Error('Select at least one channel.');
  if (input.some(id => typeof id !== 'string' || !adminChannels.some(channel => channel.id === id))) {
    throw new Error('Select only channels from the saved list.');
  }
  return [...new Set(input as string[])];
}
