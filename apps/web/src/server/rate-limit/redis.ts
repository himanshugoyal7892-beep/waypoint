import "server-only";
import Redis from "ioredis";
import type { RateLimitPolicy, RateLimitResult, RateLimiter } from "./types";

/*
 * Rate limiting on a standard Redis server (REDIS_URL), e.g. the same Redis that Medusa uses.
 * Fixed window per key, updated atomically with one Lua call. Keys are prefixed `waypoint:rl:`
 * so they never collide with Medusa's own keys.
 */

const SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { n, redis.call('PTTL', KEYS[1]) }`;

let shared: Redis | null = null;
function client(url: string) {
  shared ??= new Redis(url, {
    maxRetriesPerRequest: 2,
    enableOfflineQueue: false,
    lazyConnect: false,
    connectTimeout: 3000,
  });
  return shared;
}

export class RedisRateLimiter implements RateLimiter {
  constructor(
    private readonly policy: RateLimitPolicy,
    private readonly prefix: string,
    private readonly url: string,
  ) {}

  async limit(key: string): Promise<RateLimitResult> {
    const k = `waypoint:rl:${this.prefix}:${key}`;
    try {
      const [count, ttl] = (await client(this.url).eval(SCRIPT, 1, k, this.policy.windowMs)) as [
        number,
        number,
      ];
      return {
        success: count <= this.policy.limit,
        limit: this.policy.limit,
        remaining: Math.max(0, this.policy.limit - count),
        resetAt: Date.now() + Math.max(0, ttl),
      };
    } catch {
      // Redis down: let traffic through rather than take every site's tours offline.
      return {
        success: true,
        limit: this.policy.limit,
        remaining: this.policy.limit,
        resetAt: Date.now() + this.policy.windowMs,
      };
    }
  }
}
