import 'dotenv/config';

export function readConfig(env: NodeJS.ProcessEnv = process.env) {
  const required = (key: string): string => {
    const value = env[key]?.trim();
    if (!value || value.startsWith('your_')) throw new Error(`Set ${key} in the environment or .env file.`);
    return value;
  };
  const id = (key: string): string => {
    const value = required(key);
    if (!/^\d{17,20}$/.test(value)) throw new Error(`${key} must be a Discord snowflake ID.`);
    return value;
  };
  const linksOnlyChannelId = env.LINKS_ONLY_CHANNEL_ID?.trim() || '1582447500567249036';
  if (!/^\d{17,20}$/.test(linksOnlyChannelId)) throw new Error('LINKS_ONLY_CHANNEL_ID must be a Discord snowflake ID.');
  return { token: required('DISCORD_TOKEN'), clientId: id('CLIENT_ID'), guildId: id('GUILD_ID'), welcomeChannelId: id('WELCOME_CHANNEL_ID'), welcomesEnabled: (env.WELCOMES_ENABLED ?? 'true').trim().toLowerCase() === 'true', linksOnlyChannelId };
}
