// One shared limit prevents distributing PIN guesses over many source addresses.
// Public page/health checks do not consume attempts. A restart resets this window.
export class AdminLoginLimiter {
  private failures = 0;
  private windowStart = 0;
  constructor(private readonly limit = 5, private readonly windowMs = 60_000) {}
  retryAfter(now = Date.now()): number {
    if (now - this.windowStart >= this.windowMs) { this.failures = 0; this.windowStart = now; }
    return this.failures >= this.limit ? Math.max(1, Math.ceil((this.windowMs - (now - this.windowStart)) / 1000)) : 0;
  }
  failed(now = Date.now()): void { this.retryAfter(now); this.failures++; }
  succeeded(): void { this.failures = 0; }
}
