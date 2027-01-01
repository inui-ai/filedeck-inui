/** Coalesces concurrent work and briefly reuses completed results. */
export class ShortLivedCache<T> {
  private entries = new Map<string, { promise: Promise<T>; expires: number }>();

  constructor(private ttlMs: number, private maxEntries = 16) {}

  clear(): void {
    this.entries.clear();
  }

  get(key: string, load: () => Promise<T>): Promise<T> {
    const existing = this.entries.get(key);
    if (existing && existing.expires > Date.now()) return existing.promise;
    if (this.entries.size >= this.maxEntries) this.entries.delete(this.entries.keys().next().value!);
    const entry = { promise: load(), expires: Infinity };
    this.entries.set(key, entry);
    void entry.promise.then(
      () => { entry.expires = Date.now() + this.ttlMs; },
      () => { if (this.entries.get(key) === entry) this.entries.delete(key); },
    );
    return entry.promise;
  }
}
