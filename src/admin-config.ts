export function adminConfig(env: NodeJS.ProcessEnv = process.env) {
  const hosted = env.RENDER === 'true';
  const port = Number(env.PORT || env.ADMIN_PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT or ADMIN_PORT must be between 1 and 65535.');
  const host = env.ADMIN_HOST || (hosted ? '0.0.0.0' : '127.0.0.1');
  const enabled = env.ADMIN_ENABLED === undefined
    ? !(hosted || host !== '127.0.0.1') || Boolean(env.ADMIN_PASSWORD)
    : env.ADMIN_ENABLED.trim().toLowerCase() === 'true';
  if (enabled && (hosted || host !== '127.0.0.1') && !env.ADMIN_PASSWORD) throw new Error('Set ADMIN_PASSWORD before exposing the admin portal.');
  return { host, port, enabled };
}
