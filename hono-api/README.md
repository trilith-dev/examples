# Notes API

> An example, provided "as is" and without warranty. Use it at your own risk:
> review and test it before you rely on it. See `LICENSE`.

A small HTTP API that keeps short notes in PostgreSQL. It is a starting point
for a Hono app on Trilith, and it is safe to copy: no user accounts, every query
is parameterised, request bodies are limited to 16 KB, and writes need a token.

| Route | What it does | Token |
|---|---|---|
| `GET /healthz` | Answers `{"ok":true}`. Does not touch the database. | no |
| `GET /notes` | The 100 newest notes. | no |
| `POST /notes` | Adds a note: `{"body": "text"}`, 1 to 4000 characters. | yes |
| `DELETE /notes/:id` | Deletes a note. | yes |
| `POST /migrate` | Makes the tables. Safe to repeat. | yes |

A write needs `Authorization: Bearer <API_TOKEN>`. The token is a secret you
set on the app. If `API_TOKEN` is not set, every write is refused with 503.

## Run the tests

```
npm ci
npm test
npm run typecheck
```

The tests use a stub database, so no PostgreSQL is needed.

## Deploy with Trilith

Push this folder to a Git repository you control. The examples below use
`https://git.example/you/notes.git`; put your own address there.

From a clone of your repository to a live address:

```
git clone https://git.example/you/notes.git && cd notes
trilith login --scope write --server https://trilith.example
trilith apps create --project web --slug notes --repository https://git.example/you/notes.git --runtime workers --health-check /healthz
trilith db create --project web --slug notes-db && trilith db attach notes-db --app notes
trilith secrets set API_TOKEN --app notes
trilith deploy --app notes --ref main
```

On a cluster of one server, add `--availability single` to `trilith db create`:
the default is highly available and needs three servers.

The project `web` must exist. Make it once with
`trilith projects create --slug web --name Web`. A database takes a few minutes
to become ready: `trilith db attach` fails until then, so repeat it.

When the deploy is live, make the tables once, with the `API_TOKEN` you set in
the shell variable of that name:

```
curl -X POST -H "Authorization: Bearer $API_TOKEN" https://<address>/migrate
```

To have an AI agent do the same, give it this sentence:

> Deploy the notes API in this folder to Trilith: sign in with write scope,
> create app `notes` in project `web` from its Git repository with runtime
> `workers`, create database `notes-db` and attach it, set the secret
> `API_TOKEN` to a value you generate and do not print, deploy `main`,
> call `POST /migrate` with the token, and report the address.

## Run it locally

```
echo 'DATABASE_URL=postgres://user:password@localhost:5432/notes' > .dev.vars
echo 'API_TOKEN=local-only-token' >> .dev.vars
npx wrangler dev
```

`.dev.vars` is in `.gitignore`. Never commit it.

## Files

- `src/index.ts`: the routes and the token check.
- `src/db.ts`: the PostgreSQL client, one per request.
- `src/migrations.ts`: the tables, made by `POST /migrate`.
- `wrangler.jsonc`: the Worker settings, read by Trilith and by Wrangler.
- `test/notes.test.ts`: the tests.
- `AGENTS.md`: how an AI agent should work on this app.
