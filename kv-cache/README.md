# KV cache

> An example, provided "as is" and without warranty. Use it at your own risk:
> review and test it before you rely on it. See `LICENSE`.

A Worker that keeps an answer in Workers KV (`env.CACHE`) for a minute. The same
code runs on Cloudflare and on Trilith.

The answer is the number of primes up to 50,000 and when it was counted. The
first request counts them; the next ones read the kept answer and say
`"cached": true`. When the cache cannot be reached, the Worker counts again and
answers all the same.

## Deploy with Trilith

Push this folder to a Git repository you control. A `cache` store may lose keys,
which is fine here.

```
trilith login --scope write --server https://trilith.example
trilith apps create --project web --slug kv-cache --repository https://git.example/you/kv-cache.git --runtime workers
trilith kv create --slug cache --project web --kind cache
trilith kv attach cache --project web --app kv-cache --binding CACHE
trilith deploy --app kv-cache --ref main
```

## Run it locally

```
npx wrangler dev
curl http://localhost:8787/
```

## Files

- `src/index.js`: the Worker.
- `wrangler.jsonc`: its settings and the binding.
