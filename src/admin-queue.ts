import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';

export type Draft = { message: string; imageUrl: string; callUrl: string; sendAt: string; mentionOwners?: boolean; ownerMentions?: Record<string, string> };
export type Job = Draft & { id: string; channelIds: string[]; status: 'queued' | 'sending' | 'complete' | 'interrupted' | 'cancelled'; results: { channelId: string; ok: boolean }[] };

// Fixed EST, matching the existing bot schedule: UTC-5 throughout the year.
export function estToUtc(value: unknown): number {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    throw new Error('Enter a date and time in EST (UTC-5).');
  }
  const wallTime = Date.parse(`${value}:00Z`);
  if (!Number.isFinite(wallTime) || new Date(wallTime).toISOString().slice(0, 16) !== value) {
    throw new Error('Enter a valid date and time.');
  }
  return wallTime + 5 * 60 * 60 * 1000;
}

export function validateDraft(input: Record<string, unknown>, now = Date.now()): Draft {
  if (input.mentionOwners !== undefined && typeof input.mentionOwners !== 'boolean') throw new Error('Mention channel owner must be on or off.');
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
  if (input.mode !== 'now' && input.mode !== 'schedule') throw new Error('Choose Send now or Schedule.');
  const time = input.mode === 'now' ? now : estToUtc(input.sendAt);
  if (!Number.isFinite(time) || time < now) throw new Error('Choose a future date and time.');
  return { message, imageUrl, callUrl, sendAt: new Date(time).toISOString(), mentionOwners: input.mentionOwners === true };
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
