# Jobs from a key-value store (Python container)

> An example, provided "as is" and without warranty. Use it at your own risk:
> review and test it before you rely on it. See `LICENSE`.

A web process and a worker, from one image, on Trilith. The web process takes a
job into a key-value store and answers once the store has kept it. The worker
takes jobs from the store, doubles `n` and keeps the result. It is the starting
point for a queue on Trilith, and for any container app that reads `REDIS_URL`.

| Route | What it does |
|---|---|
| `GET /healthz` | Answers `{"ok": true}`. Does not touch the store. |
| `POST /jobs` | Takes `{"id": "...", "n": 21}` with `Authorization: Bearer $API_TOKEN` and answers `202`. The job is queued in the store before the answer. |
| `GET /jobs/<id>` | Answers `200` with the job's `state`, `queued` or `done`, and its `result` once done. `404` for a job the store does not hold. |

The worker is `worker.py`. It is started by its own command, not by the web
process: `python /app/worker.py`. It has no port.

Jobs are at least once. A job that a worker took and did not finish goes back to
the queue when a worker starts, and after a store error, so a job can run twice.
Doubling gives the same result each time. Write your own jobs to bear that too.

The image is built on `python:3.13-slim-bookworm`, pinned by digest. The version
of redis-py is pinned in `requirements.txt`. It runs as `10001:10001`, listens on
`0.0.0.0:$PORT`, and writes no files.

## Run it locally

Needs Python 3.13, as in the image, and a Redis-compatible server. Valkey works too.

```
pip install -r requirements.txt
redis-server --port 6379 &
REDIS_URL=redis://127.0.0.1:6379 API_TOKEN=local-only python main.py &
REDIS_URL=redis://127.0.0.1:6379 python worker.py &
curl -X POST localhost:8080/jobs -H "Authorization: Bearer local-only" -d '{"id": "job-1", "n": 21}'
curl localhost:8080/jobs/job-1
```

## Deploy with Trilith

Trilith can build this example from the repository it is in. Give `apps create`
the repository, and the paths of the Dockerfile and of the build context, from
the root of the repository:

```
trilith projects create --slug web --name Web
trilith kv create --slug jobs --project web
trilith apps create --project web --slug jobs --runtime container \
  --repository https://github.com/trilith-dev/examples \
  --context container-jobs --dockerfile container-jobs/Dockerfile \
  --health-check /healthz
trilith secrets set API_TOKEN --app jobs
trilith kv attach jobs --app jobs
trilith apps workers set jobs queue -- python /app/worker.py
trilith deploy --app jobs
```

The store is attached before the deploy, so the deploy gives the app its
`REDIS_URL`. A new store takes a few minutes to be ready; until then the web
process answers `503` for jobs, and the health check still passes. `API_TOKEN`
is any long random string: the web process refuses `POST /jobs` without it.

Then send a job and read its result:

```
curl -X POST https://<app-address>/jobs -H "Authorization: Bearer <API_TOKEN>" -d '{"id": "job-1", "n": 21}'
curl https://<app-address>/jobs/job-1
```

To ship a new version, push a commit to the branch (`main` by default) and deploy
again:

```
trilith deploy --app jobs
```

The store keeps its data, but it is not backed up. Keep only jobs you can rebuild
in it: a failover can lose the last writes.

## Files

- `main.py`: the web process: health, enqueue and state.
- `worker.py`: the worker.
- `requirements.txt`: the pinned version of redis-py.
- `Dockerfile`: the image, which both processes run.
