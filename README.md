# Trilith examples

Small apps to copy and deploy on Trilith, a self-hosted application platform.
Trilith is in early development, so expect changes.

> **Use at your own risk.** These are examples, not finished products, and come
> with no warranty or support. Review and test the code before you rely on it.
> See [DISCLAIMER.md](DISCLAIMER.md).

| Example | What it shows |
|---|---|
| [hono-api](hono-api/README.md) | An HTTP API with a PostgreSQL database and a secret |
| [static-spa](static-spa/README.md) | A static site with a strict content security policy |
| [cron-worker](cron-worker/README.md) | A scheduled job |
| [kv-cache](kv-cache/README.md) | A Worker that keeps an answer in Workers KV |
| [container-python](container-python/README.md) | A FastAPI container with a PostgreSQL database |
| [container-php](container-php/README.md) | A PHP container with a release command, a worker and a schedule |
| [container-dotnet](container-dotnet/README.md) | An ASP.NET Core container with a PostgreSQL database |
| [container-jobs](container-jobs/README.md) | A job queue: a web process and a worker that share a key-value store |

Each folder is a complete app with its own README. Copy the folder you want into
a repository of your own and follow its README. Every folder also has an
`AGENTS.md`, for an AI agent that works on the app, and a `trilith.toml` with the
app's settings. The first three have tests of their own.

Trilith can also build the container examples straight from this repository; their
READMEs show the command.

## Licence

[MIT-0](LICENSE): use, change and share the code as you like, with no need to
credit anyone. It comes without warranty.
