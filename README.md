# Dharmy

Standalone Node.js / TypeScript / discord.js v14 welcome bot. Includes a basic admin page and a file-backed message queue. Uses your existing application.

## Setup

1. Install Node.js 24 LTS (minimum 22.12).
2. Run `npm ci`. A local `.env` is provided; on fresh checkouts copy `.env.example` to `.env`.
3. Open your existing application in https://discord.com/developers/applications. Do not create another application.
4. Under Bot → Privileged Gateway Intents, enable **Server Members Intent** and **Message Content Intent**, then save. Message Content is required for links-only moderation; without it enabled, the requested Gateway connection will fail. Presence is unnecessary. See https://discordjs.guide/legacy/popular-topics/intents.
5. Fill in the following environment variables:

| Variable | Value |
| --- | --- |
| DISCORD_TOKEN | Bot token from your existing application's **Bot** page |
| CLIENT_ID | 1581038292420263958 |
| GUILD_ID | 1578420386947662014 |
| WELCOME_CHANNEL_ID | 1578420387685863578 |
| LINKS_ONLY_CHANNEL_ID | 1582447500567249036 (default) |

A public key or OAuth client secret is not a bot token. The public key stored in your local `.env` is not used by this bot. Never commit `.env`; rotate any exposed secret in the Developer Portal. Hosting environment variables override `.env`.

## Invite and permissions

If installed already, verify channel permissions. Otherwise invite your existing bot with:

https://discord.com/oauth2/authorize?client_id=1581038292420263958&scope=bot&permissions=19456

Only View Channels, Send Messages and Embed Links are required for welcomes. All three must be allowed by channel overrides. The bot does not need Administrator or Read Message History. Use a standard text channel for welcomes. New members must be able to access the linked video's channel too.

For slash commands, authorize the existing bot with https://discord.com/oauth2/authorize?client_id=1581038292420263958&scope=bot%20applications.commands&permissions=19456.

## One-time messages in Discord

On startup Dharmy registers `/say` in the configured server. Restart the updated bot, then use `/say channel:#announcements message:Your custom message` in Discord. Only server administrators can use it; they also need Use Application Commands in the invoking channel. Choose a text or announcement channel where Dharmy can View Channel and Send Messages. Messages have a 2,000-character limit. Mentions appear without sending notifications. Announcement messages are posted but not automatically published. The command confirms privately with a link to the message. Nothing is sent until an administrator invokes the command.

## Admin interface

For local-only admin use, set `ADMIN_ENABLED=false` on the hosted service and keep the local default. Public hosting without `ADMIN_PASSWORD` automatically disables the admin portal and its queue; welcomes, moderation, and `/say` continue running. The HTTP server still provides `/healthz`, and all other routes return 404. Explicitly enabling a public portal with `ADMIN_ENABLED=true` requires `ADMIN_PASSWORD`. Local admin jobs run only while the local bot is running; avoid running two bot instances against the same server.

Start the bot and open **http://127.0.0.1:3000** on the same computer. Sign in with `ADMIN_PASSWORD` from your environment or `.env`. If it is blank, the bot prints a temporary PIN at startup. `ADMIN_PORT` changes the port. The interface binds to localhost by default. On Render it binds to `0.0.0.0` and uses Render's `PORT`; `ADMIN_PASSWORD` is required to enable the hosted admin portal. Access the hosted portal through Render's HTTPS service URL. For a private remote worker, use an SSH tunnel (for example `ssh -L 3000:127.0.0.1:3000 user@host`).

The Discord-style studio has a searchable channel sidebar, message composer, live preview, and Queue & history view. Each owner channel shows the supplied username alongside its channel ID. All 68 channels are checked initially: announcements, group calls, 62 owner channels, and four older destinations without an owner mapping. The supplied duplicate for gabytikto is deduplicated. Four newly supplied IDs differ from older saved IDs; both sets remain available. Admin destinations are defined in `src/admin-channels.ts`, and the supplied username directory is in `src/channel-owners.ts`.

Enter a message, optionally add a public HTTPS image URL and a Discord voice-channel/call link, then choose **Send now** or **Schedule for later**. Use the checklist to select destinations; search filters the display without changing the selection. Select all and Clear selection apply to the full list. Each job saves its selected destinations. Date/time entry and history use **fixed EST (UTC-5)** year-round. Existing jobs retain their saved instants and destinations. Each submission runs once and does not activate the older recurring scheduler. Call links are posted as links; the bot does not join voice calls. Images require Embed Links permission.

**Mention channel owner** is off by default. When enabled, the backend fetches server members and matches each mapped channel's supplied username against the exact Discord account username (case-insensitive), ignoring bots, display names, nicknames, and partial matches. Every mapped owner must resolve uniquely or the entire submission is rejected without queueing. Resolved user IDs are saved with the job, preserving the recipient across renames and restarts. In each channel, the bot prepends only that channel's owner mention followed by the message. Unmapped channels and announcement/group-call destinations receive the message without a ping. The final content, including the mention and call link, must fit within 2,000 characters. Role and everyone notifications remain disabled. Existing jobs without the toggle retain their silent behavior. Notifications remain subject to the recipient's Discord settings. If a supplied name is a display name rather than a Discord username, correct the directory before using owner mentions. Server Members Intent must stay enabled. Deploy both Render and Vercel updates; the frontend disables owner mentions until the backend reports support.

The page shows queued messages, cancellation while queued, and per-channel sent/failed results. A completed job can contain failures; inspect the results before submitting again. Jobs and history are saved in `data/admin-jobs.json` (override with `ADMIN_DATA_FILE`). Keep this directory on persistent storage and run only one worker. Queued messages that become overdue while offline send when the bot reconnects. Interrupted in-progress jobs are marked for manual review and are never automatically replayed, because Discord may already have received some messages. Failed channels are not automatically retried. A persistence failure stops the admin delivery queue until the problem is corrected and the bot is restarted.

## Links-only channel

Channel `1582447500567249036` accepts human posts containing only one or more HTTP(S) links separated by spaces or newlines. Angle-bracket links are supported. Extra text, attachments, stickers, polls, and Markdown labeled links are removed. Link preview embeds are allowed. Members with the Administrator permission, bots, webhooks, and system messages are exempt. Other channels are unaffected. This does not scan old posts or moderate threads; new posts and edits in the configured channel are checked while the bot is online.

In that channel, grant Dharmy **View Channel**, **Manage Messages**, and **Read Message History** (for fetching uncached edits). Keep **Send Messages** enabled for members so they can post links. Enable **Message Content Intent** in the Developer Portal before restarting/redeploying the bot. Set `LINKS_ONLY_CHANNEL_ID` in the host environment to override the default channel.

After deleting a post, Dharmy attempts a Spanish DM explaining the rule; closed DMs are logged without posting clutter in the channel. Deletion failures are logged. Tests send no messages and perform no Discord deletions.

## Running the bot

Scheduled messages are configured in `src/scheduled-message.ts`: `enabled` is `false`, the message is `Hello`, and all 49 unique supplied channel IDs are saved. Set `enabled: true` to activate scheduled sends. Rebuild and restart/redeploy to apply changes. Delivery runs Tuesday and Thursday at **2:30 PM fixed EST (UTC-5 / 19:30 UTC)**, including during summer. The bot needs View Channel and Send Messages in every destination in the configured server. Keep one worker online. Missed schedules are not backfilled and failed sends are logged without automatic replay. Stable per-channel, per-occurrence nonces let Discord suppress recent duplicate sends across restarts or replicas; this is limited to Discord's recent nonce window.

Automatic welcome messages are enabled by default. To pause welcomes, set `WELCOMES_ENABLED=false` in the environment or `.env` and restart the bot. The saved welcome message is preserved and `/say` remains available. Set it to `true` and restart to resume.

```sh
npm ci
npm run dev
```

Development watches source files. Production:

```sh
npm run check
npm test
npm run build
npm start
```

The bot mentions the joining member and sends the complete supplied Spanish message in a green embed with José's video link. Branding green is #2E7D32 in `src/welcome.ts`. Startup does not send welcomes to existing members.

## Render web service

Run the bot and portal in **one Node Web Service** using this repository. A Background Worker has no public portal URL. If the current deployment is a worker, create a Web Service with the same bot environment settings, then suspend the old worker before starting the new service so only one bot worker is active.

- Build: `npm ci && npm run build`
- Start: `npm start`
- Runtime: Node.js 24 (set `NODE_VERSION=24` in Render).
- Environment: retain the existing Discord settings and set `ADMIN_ENABLED=false` for local-only admin use, or set `ADMIN_PASSWORD` to enable the hosted portal. The local `.env` is not deployed.
- Networking: Render supplies `PORT` and `RENDER=true`; the app binds to `0.0.0.0:$PORT`. `ADMIN_PORT` does not override Render's port.
- Health check: `/healthz` returns 200 when Discord is connected (and the queue is healthy if the portal is enabled), or 503 otherwise.
- Storage: attach a persistent disk mounted at `/var/data`, and set `ADMIN_DATA_FILE=/var/data/admin-jobs.json`. Disks require a paid service. Without a disk, queued messages and history can be lost on restarts or redeploys.
- Run one instance on an always-on plan. Free service sleeping interrupts scheduled sends and Discord moderation.

After deploying, open the service's `https://...onrender.com` URL to sign in. Render handles HTTPS. Existing local jobs are not automatically copied to Render.

Admin sign-in uses four numeric PIN slots with auto-advance, backspace navigation, and paste support. Set `ADMIN_PASSWORD` on Render to exactly four digits (leading zeros are supported). Five incorrect authenticated attempts pause sign-in for up to 60 seconds across the service. Public page and health requests do not consume attempts. The environment variable keeps its existing name, `ADMIN_PASSWORD`; the frontend presents its value as a PIN. No PIN belongs in Vercel build settings.

## Vercel admin frontend with Render bot/API

Keep one always-on Render Web Service running `npm start`. This process owns the Discord connection, welcomes, `/say`, moderation, and the admin delivery queue. Set `WELCOMES_ENABLED=true`, `ADMIN_ENABLED=true`, a private four-digit `ADMIN_PASSWORD`, and `ADMIN_DATA_FILE=/var/data/admin-jobs.json`. Mount the persistent disk at `/var/data`; set Render's health check to `/healthz`. Retain the existing Discord environment variables and suspend the previous background worker. Existing jobs from another service or local computer are not automatically migrated.

Import this same repository into Vercel with Framework Preset **Other**, repository root as Root Directory, Build Command `npm run build:admin`, and Output Directory `public`. The committed `vercel.json` supplies the build settings and forwards `/api/*` to `https://dharmy-welcomebot-7kp4.onrender.com/api/*`. If the Render URL changes, update that destination and redeploy Vercel. Vercel serves the generated static admin page; it never starts the Discord bot. Do not set the Discord token or admin PIN as Vercel build variables. Enter the Render admin PIN on the sign-in page instead.

API requests use the Vercel site's own origin and are proxied over HTTPS to Render, so no browser CORS configuration is needed. Authentication remains enforced by Render, and API responses use `Cache-Control: no-store`. Vercel stores no jobs; all schedules and delivery history stay on the Render disk. No separate database is required. After deployment, verify that `/api/jobs` returns 401 without a PIN, sign in, and check the channel list and history. Test live sending only with an explicitly selected test channel.

## Persistent deployment

Use an always-on Node.js **background worker** or VPS. Static hosting and request-based serverless functions cannot maintain this Gateway connection.

- Runtime: Node.js 24.
- Build command: `npm ci && npm run build` (include devDependencies during build).
- Start command: `npm start`.
- Set the four variables above in the host's environment/secret settings; do not upload `.env`.
- Run **one replica**, disable sleeping/scale-to-zero, enable automatic restart on failure, retain logs, and avoid overlapping workers during deployments.
- The admin HTTP server listens on localhost port 3000 (or `ADMIN_PORT`); no public HTTP endpoint or health check is required. Outbound HTTPS and WebSocket connections to Discord are required. Persist the admin queue directory and make it writable by the bot user.

For a Linux VPS, put the built project at `/opt/dharmy`, run it as an unprivileged `dharmy` user and give that user access to a private `.env` (mode 600). Example `/etc/systemd/system/dharmy.service`:

```ini
[Unit]
Description=Dharmy Discord welcome bot
Wants=network-online.target
After=network-online.target

[Service]
Type=simple
User=dharmy
WorkingDirectory=/opt/dharmy
ExecStart=/usr/bin/node --enable-source-maps /opt/dharmy/dist/index.js
Restart=on-failure
RestartSec=10
TimeoutStopSec=30
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true

[Install]
WantedBy=multi-user.target
```

Adjust the Node path if needed. Run `sudo systemctl daemon-reload`, then `sudo systemctl enable --now dharmy`. Inspect logs with `sudo journalctl -u dharmy -f`. Keep the VPS powered on and connected for 24/7 availability.

## Reliability and testing

The application ID is verified before processing joins. Channel access, type and permissions are checked at startup and on every join. Missing permissions log an error without crashing; future joins recheck after permissions are fixed. Other servers are ignored. Logs include connection, joins, successful sends, failures and reconnects, without raw API objects or credentials.

A synchronous bounded guard remembers up to 10,000 join events for 24 hours. A true leave/rejoin uses a new join timestamp and receives a fresh welcome. A deterministic nonce with enforceNonce also suppresses repeats within Discord's recent nonce window, including SDK retries. Run one worker. Memory resets on restart; this database-free design cannot guarantee durable exactly-once delivery across arbitrary restarts or prolonged outages. Failed welcomes are logged rather than blindly replayed. Joins missed during non-resumable downtime are not backfilled.

The SDK handles heartbeats, reconnects and API rate limits. Fatal login/intent failures exit nonzero; fix credentials or enable Server Members Intent before restarting. SIGINT/SIGTERM closes the client.

For a live smoke test, confirm connection and channel verification logs, then join with a test account. Check one mention/embed, the Spanish text and video access. Leave/rejoin should produce a fresh welcome. Denying Embed Links should produce a clear error on the next join. Automated tests send no messages and need no credentials.
