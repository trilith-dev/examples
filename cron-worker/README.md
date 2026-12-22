# Cron check

> An example, provided "as is" and without warranty. Use it at your own risk:
> review and test it before you rely on it. See `LICENSE`.

A Worker that checks one address every five minutes and keeps the last result.
It is the smallest useful cron job on Trilith: it does one HTTP request per run,
logs one JSON line, and answers HTTP with the last result.

- `scheduled()` runs every five minutes (`triggers.crons` in `wrangler.jsonc`).
  It requests the address in the secret `CHECK_URL` and logs one line, such as
  `{"event":"check","at":"2026-12-22T00:05:00.000Z","status":200,"ok":true,"ms":41}`.
- An address that answers with a bad status is logged, and the run succeeds.
- An address that cannot be reached throws, so the run shows as an exception.
- `fetch()` answers `{"last": ...}` with the last result. It is held in memory,
  so a restart of the Worker clears it.

The address itself is never logged.

## Run the tests

```
npm ci
npm test
npm run typecheck
```

The tests start a local server that answers 200, one that answers 503, and an
address with nothing listening. They check each case.

## Deploy with Trilith

Push this folder to a Git repository you control, then use the same commands as
the notes API example, with a different app name and secret:

```
trilith login --scope write --server https://trilith.example
trilith apps create --project web --slug check --repository https://git.example/you/cron-check.git --runtime workers
trilith secrets set CHECK_URL --app check
trilith deploy --app check --ref main
```

`CHECK_URL` is the address to check. It is a secret, so the value is typed at
the hidden prompt and never stored in Git.

`trilith logs check` shows what the check logged, and
`trilith api listCronRuns --param appId=<app-id>` how each run ended.

## Run it locally

Wrangler can run the schedule on your computer. Put the address in `.dev.vars`
(which is in `.gitignore`) and trigger a run:

```
echo 'CHECK_URL=https://example.com/' > .dev.vars
npx wrangler dev --test-scheduled
curl "http://localhost:8787/cdn-cgi/handler/scheduled"
```

## Files

- `src/index.ts`: the check, the cron handler and the HTTP answer.
- `test/check.test.ts`: the tests.
- `wrangler.jsonc`: the Worker settings and the schedule.
- `AGENTS.md`: how an AI agent should work on this Worker.
