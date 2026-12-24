// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

// Keeps an answer that takes work to make in env.CACHE for a minute. A cache
// may be away or may have dropped the key, so the Worker answers either way.

const KEY = "primes:50000";

function countPrimes(limit) {
  let count = 0;
  for (let n = 2; n <= limit; n++) {
    let prime = true;
    for (let d = 2; d * d <= n && prime; d++) prime = n % d !== 0;
    if (prime) count++;
  }
  return count;
}

export default {
  async fetch(request, env, ctx) {
    try {
      const kept = await env.CACHE.get(KEY, "json");
      if (kept !== null) return Response.json({ ...kept, cached: true });
    } catch (error) {
      console.log("the cache cannot be read:", error.message);
    }
    const answer = { primes: countPrimes(50000), at: new Date().toISOString() };
    // The answer goes out without waiting for the write.
    ctx.waitUntil(
      env.CACHE.put(KEY, JSON.stringify(answer), { expirationTtl: 60 }).catch((error) =>
        console.log("the cache cannot be written:", error.message),
      ),
    );
    return Response.json({ ...answer, cached: false });
  },
};
