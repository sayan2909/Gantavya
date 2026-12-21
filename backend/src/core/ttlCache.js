/**
 * Simple bounded in-memory TTL cache matching cachetools.TTLCache semantics.
 */
export class TTLCache {
  /**
   * @param {{ maxsize?: number, ttlMs?: number }} [options]
   */
  constructor({ maxsize = 1024, ttlMs = 60_000 } = {}) {
    this.maxsize = maxsize;
    this.ttlMs = ttlMs;
    this.map = new Map();
  }

  get(key) {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expiresAt) {
      this.map.delete(key);
      return undefined;
    }
    return entry.value;
  }

  has(key) {
    return this.get(key) !== undefined;
  }

  set(key, value) {
    if (this.map.has(key)) {
      this.map.delete(key);
    } else if (this.map.size >= this.maxsize) {
      // Purge expired entries first; if still full, evict oldest.
      const now = Date.now();
      for (const [k, entry] of this.map.entries()) {
        if (now > entry.expiresAt) {
          this.map.delete(k);
        }
        if (this.map.size < this.maxsize) break;
      }
      if (this.map.size >= this.maxsize) {
        const oldestKey = this.map.keys().next().value;
        if (oldestKey !== undefined) this.map.delete(oldestKey);
      }
    }
    this.map.set(key, { value, expiresAt: Date.now() + this.ttlMs });
  }

  clear() {
    this.map.clear();
  }
}
