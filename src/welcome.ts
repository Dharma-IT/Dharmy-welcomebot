import { createHash } from 'node:crypto';
import { EmbedBuilder, type MessageCreateOptions } from 'discord.js';

export const VIDEO_URL = 'https://discord.com/channels/1578420386947662014/1578420387685863578/1579871948249497753';
export const DESCRIPTION = `Nos alegra muchísimo que formes parte de nuestra comunidad de creadores. Queremos que encuentres aquí un espacio donde puedas aprender, compartir experiencias, desarrollar tus habilidades y alcanzar nuevas metas.

🚀 Nuestro objetivo es acompañarte durante tu crecimiento, brindándote herramientas, estrategias, orientación y oportunidades que te ayuden a potenciar tus resultados.

🎥 **Antes de comenzar, te invitamos a ver el video de bienvenida de José**, donde te explicará cómo funciona nuestra comunidad y cómo aprovechar al máximo esta nueva oportunidad.

👉 **Mira nuestro video de bienvenida aquí:**
${VIDEO_URL}

🤝 Recuerda que no estás sola en este proceso. Tanto nuestro equipo como nuestra comunidad estamos aquí para apoyarte y crecer contigo.

¡Estamos muy felices de tenerte con nosotros y ser parte de tu camino hacia el éxito! ✨`;

export function joinKey(guildId: string, userId: string, joinedTimestamp: number): string {
  return `${guildId}:${userId}:${joinedTimestamp}`;
}

export function welcomeMessage(userId: string, key: string): MessageCreateOptions {
  return {
    content: `<@${userId}>`,
    allowedMentions: { parse: [], users: [userId] },
    nonce: createHash('sha256').update(key).digest('hex').slice(0, 24),
    enforceNonce: true,
    embeds: [new EmbedBuilder().setColor(0x2e7d32)
      .setTitle('👋 ¡Bienvenida a la familia Dharma! 💚')
      .setDescription(DESCRIPTION)
      .setFooter({ text: 'Dharma • Aprendemos y crecemos contigo' })],
  };
}

export class JoinGuard {
  private readonly seen = new Map<string, number>();
  constructor(private readonly ttl = 86_400_000, private readonly limit = 10_000) {}
  claim(key: string, now = Date.now()): boolean {
    for (const [entry, expiry] of this.seen) {
      if (expiry > now) break;
      this.seen.delete(entry);
    }
    if (this.seen.has(key)) return false;
    if (this.seen.size >= this.limit) this.seen.delete(this.seen.keys().next().value!);
    this.seen.set(key, now + this.ttl);
    return true;
  }
}
