import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export type Draft = { message: string; imageUrl: string; callUrl: string; sendAt: string };
export type Job = Draft & { id: string; channelIds: string[]; status: 'queued' | 'sending' | 'complete' | 'interrupted' | 'cancelled'; results: { channelId: string; ok: boolean }[] };

export function validateDraft(input: Record<string, unknown>, now = Date.now()): Draft {
  const message = typeof input.message === 'string' ? input.message.trim() : '';
  const url = (key: string): string => {
    const value = typeof input[key] === 'string' ? input[key].trim() : '';
    if (value && (value.length > 2048 || !/^https:\/\//i.test(value))) throw new Error(`${key} must be an HTTPS URL.`);
    if (value) { try { new URL(value); } catch { throw new Error(`${key} is invalid.`); } }
    return value;
  };
  const imageUrl = url('imageUrl');
  const callUrl = url('callUrl');
  if (!message && !imageUrl && !callUrl) throw new Error('Enter a message, image URL, or call link.');
  if ([message, callUrl].filter(Boolean).join('\n\n').length > 2000) throw new Error('Message and call link together must fit within 2,000 characters.');
  const time = input.mode === 'now' ? now : Date.parse(typeof input.sendAt === 'string' ? input.sendAt : '');
  if (input.mode !== 'now' && input.mode !== 'schedule') throw new Error('Choose Send now or Schedule.');
  if (!Number.isFinite(time) || time < now) throw new Error('Choose a future date and time.');
  return { message, imageUrl, callUrl, sendAt: new Date(time).toISOString() };
}

export class AdminQueue {
  readonly jobs: Job[];
  constructor(private file: string) {
    this.jobs = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Job[] : [];
    for (const job of this.jobs) if (job.status === 'sending') job.status = 'interrupted';
    this.save();
  }
  save(): void {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.jobs, null, 2), { mode: 0o600 });
    renameSync(`${this.file}.tmp`, this.file);
  }
  add(draft: Draft, channelIds: string[]): Job {
    const job: Job = { ...draft, id: randomUUID(), channelIds: [...new Set(channelIds)], status: 'queued', results: [] };
    this.jobs.push(job);
    try { this.save(); } catch (error) { this.jobs.pop(); throw error; }
    return job;
  }
  cancel(id: string): boolean {
    const job = this.jobs.find(job => job.id === id && job.status === 'queued');
    if (!job) return false;
    job.status = 'cancelled';
    try { this.save(); } catch (error) { job.status = 'queued'; throw error; }
    return true;
  }
  async deliver(send: (job: Job, channelId: string) => Promise<void>, now = Date.now()): Promise<void> {
    for (const job of this.jobs) {
      if (job.status !== 'queued' || Date.parse(job.sendAt) > now) continue;
      job.status = 'sending';
      this.save();
      for (const channelId of job.channelIds) {
        try { await send(job, channelId); job.results.push({ channelId, ok: true }); }
        catch { job.results.push({ channelId, ok: false }); }
        this.save();
      }
      job.status = 'complete';
      this.save();
    }
  }
}
