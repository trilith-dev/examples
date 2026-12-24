# PHP container example

> An example, provided "as is" and without warranty. Use it at your own risk:
> review and test it before you rely on it. See `LICENSE`.

A PHP page that runs as a container app on Trilith. Each visit writes one row to
PostgreSQL and shows the newest ten. It is a starting point for a container
app, not a framework. It also has a release command, a worker and a daily
schedule, which run from the same image: see
[Release command, worker and schedule](#release-command-worker-and-schedule).

| Route | What it does |
|---|---|
| `GET /healthz` | Answers `{"ok":true}`. Does not touch the database. |
| `GET /` | Writes one row and shows the last ten. Answers 503 when the database does not answer. |

The image is built on `php:8.4-cli-bookworm`, pinned by digest. It runs as
`10001:10001`, listens on `0.0.0.0:$PORT`, and writes no files. It uses PHP's
built-in server, because the Apache images listen on port 80, which a container
app may not use.

## Run it locally

Needs Docker. The image is for `linux/amd64`.

```
docker build --platform linux/amd64 -t registry.example/you/php-visits:1 .
docker network create visits
docker run -d --name php-visits-db --network visits \
  -e POSTGRES_USER=visits -e POSTGRES_DB=visits -e POSTGRES_PASSWORD=local-only \
  postgres:17-alpine
docker run --rm --network visits -p 8080:8080 \
  --read-only --cap-drop ALL --tmpfs /tmp \
  -e DATABASE_URL=postgres://visits:local-only@php-visits-db:5432/visits \
  registry.example/you/php-visits:1
curl http://localhost:8080/healthz
```

Running it with `--read-only --cap-drop ALL --tmpfs /tmp` is stricter than how
Trilith runs the image: there the root file system is writable.

## Deploy with Trilith

Trilith can build this example itself, from the repository it is in. Give
`apps create` the repository, and the paths of the Dockerfile and of the build
context, from the root of the repository:

```
trilith projects create --slug web --name Web
trilith apps create --project web --slug php-visits --runtime container \
  --repository https://github.com/trilith-dev/examples \
  --context container-php --dockerfile container-php/Dockerfile \
  --health-check /healthz
trilith db create --project web --slug php-visits-db
trilith db attach php-visits-db --app php-visits
trilith deploy --app php-visits
```

The database is attached before the deploy, so the deploy gives the app its
`DATABASE_URL`. `db attach` fails until the database is ready, which takes a few
minutes; repeat it then. Give each example a database of its own: Trilith does
not let two apps share one unless a person confirms it.

To ship a new version, push a commit to the branch (`main` by default) and deploy
again. Trilith builds the commit it deploys:

```
trilith deploy --app php-visits
```

To build your own copy, put it in a repository of your own and give that
repository's URL, with the paths of its Dockerfile and build context from the root
of that repository.

### Or run an image you built

You can also build the image yourself and push it. Trilith then runs that image
and does not build one. Use one route per app: this one creates the app from the
image instead of from the repository.

```
docker push registry.example/you/php-visits:1
trilith projects create --slug web --name Web
trilith apps create --project web --slug php-visits --runtime container \
  --image registry.example/you/php-visits:1 --health-check /healthz
trilith db create --project web --slug php-visits-db
trilith db attach php-visits-db --app php-visits
trilith deploy --app php-visits
```

To ship a new version, push a new tag and deploy it:

```
docker push registry.example/you/php-visits:2
trilith deploy --app php-visits --image registry.example/you/php-visits:2
```

The image must be on the same registry host and repository as the app's image.
For a private registry, set the login with `trilith apps registry-credential set
--app php-visits --registry registry.example --user <name>`. The password is read from a hidden prompt.

## Release command, worker and schedule

The example has three commands. They run from the same image as the page, with
the same `DATABASE_URL`. Set them after `apps create` and `db attach`, and before
the deploy that should run them: a deploy keeps the commands it was made with.

```
trilith apps release set php-visits -- php /app/jobs/migrate.php
trilith apps workers set php-visits tally -- php /app/jobs/worker.php
trilith apps schedules set php-visits prune --cron "0 3 * * *" -- php /app/jobs/prune.php
trilith deploy --app php-visits
```

Each change asks you to type the app's slug. Without a terminal, pass
`--confirm php-visits`.

- `jobs/migrate.php` is the release command. Trilith runs it once per deploy,
  after the image is stored and before the new version starts. It creates the
  `visits` table if it is missing and adds a nullable `processed_at` column. It
  only adds: the version before this one still runs during a rollout, and a
  rollback runs that version again on the same table.
- `jobs/worker.php` is the worker `tally`. It takes the visits that no worker has
  counted, ten at a time, with `FOR UPDATE SKIP LOCKED`, and marks them. Two
  copies can run at once. A batch that stops half way is rolled back and taken
  again later.
- `jobs/prune.php` is the schedule `prune`. It runs at 03:00 UTC every day and
  deletes the counted visits that are more than 30 days old.

The deploy is live when the page is ready and the worker has stayed up for 10
seconds. The worker's output is in its own log:

```
trilith logs php-visits --process tally
```
