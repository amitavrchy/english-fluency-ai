/**
 * Per-user daily quota, in memory. Good for a single instance; move the counter to Redis
 * (or the backend database) before running more than one instance.
 */
export class DailyQuota {
  private readonly counts = new Map<string, { day: string; used: number }>();

  constructor(
    private readonly limit: number,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private today() {
    return this.now().toISOString().slice(0, 10);
  }

  remaining(userId: string): number {
    const entry = this.counts.get(userId);
    if (!entry || entry.day !== this.today()) return this.limit;
    return Math.max(0, this.limit - entry.used);
  }

  /** Reserves one use; returns false when the quota is used up. */
  take(userId: string): boolean {
    const day = this.today();
    const entry = this.counts.get(userId);
    const used = entry && entry.day === day ? entry.used : 0;
    if (used >= this.limit) return false;
    this.counts.set(userId, { day, used: used + 1 });
    return true;
  }

  /** Gives a use back, e.g. when the AI call failed and wasn't the user's fault. */
  refund(userId: string) {
    const entry = this.counts.get(userId);
    if (entry && entry.used > 0) entry.used -= 1;
  }
}
