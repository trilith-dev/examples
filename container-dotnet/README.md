# .NET container example (ASP.NET Core)

> An example, provided "as is" and without warranty. Use it at your own risk:
> review and test it before you rely on it. See `LICENSE`.

An ASP.NET Core minimal API that runs as a container app on Trilith. Each visit
writes one row to PostgreSQL and shows the newest ten. It is a starting point
for a container app.

| Route | What it does |
|---|---|
| `GET /healthz` | Answers `{"ok":true}`. Does not touch the database. |
| `GET /` | Writes one row and shows the last ten. Answers 503 when the database does not answer. |

The image is two stages. The build stage uses `dotnet/sdk:10.0`; the image that
runs uses `dotnet/aspnet:10.0-noble-chiseled`, which has no shell and no package
manager. Both are pinned by digest. The app runs as `1654:1654`, reads `PORT` and
listens on `0.0.0.0`. It writes no files: the diagnostics socket is off.

The app uses Npgsql 10.0.4, pinned in `Visits.csproj`.

## Run it locally

Needs Docker. The image is for `linux/amd64`.

```
docker build --platform linux/amd64 -t registry.example/you/dotnet-visits:1 .
docker network create visits
docker run -d --name dotnet-visits-db --network visits \
  -e POSTGRES_USER=visits -e POSTGRES_DB=visits -e POSTGRES_PASSWORD=local-only \
  postgres:17-alpine
docker run --rm --network visits -p 8080:8080 \
  --read-only --cap-drop ALL --tmpfs /tmp \
  -e DATABASE_URL=postgres://visits:local-only@dotnet-visits-db:5432/visits \
  registry.example/you/dotnet-visits:1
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
trilith apps create --project web --slug dotnet-visits --runtime container \
  --repository https://github.com/trilith-dev/examples \
  --context container-dotnet --dockerfile container-dotnet/Dockerfile \
  --health-check /healthz
trilith db create --project web --slug dotnet-visits-db
trilith db attach dotnet-visits-db --app dotnet-visits
trilith deploy --app dotnet-visits
```

The database is attached before the deploy, so the deploy gives the app its
`DATABASE_URL`. `db attach` fails until the database is ready, which takes a few
minutes; repeat it then. Give each example a database of its own: Trilith does
not let two apps share one unless a person confirms it.

To ship a new version, push a commit to the branch (`main` by default) and deploy
again. Trilith builds the commit it deploys:

```
trilith deploy --app dotnet-visits
```

To build your own copy, put it in a repository of your own and give that
repository's URL, with the paths of its Dockerfile and build context from the root
of that repository.

### Or run an image you built

You can also build the image yourself and push it. Trilith then runs that image
and does not build one. Use one route per app: this one creates the app from the
image instead of from the repository.

```
docker push registry.example/you/dotnet-visits:1
trilith projects create --slug web --name Web
trilith apps create --project web --slug dotnet-visits --runtime container \
  --image registry.example/you/dotnet-visits:1 --health-check /healthz
trilith db create --project web --slug dotnet-visits-db
trilith db attach dotnet-visits-db --app dotnet-visits
trilith deploy --app dotnet-visits
```

To ship a new version, push a new tag and deploy it:

```
docker push registry.example/you/dotnet-visits:2
trilith deploy --app dotnet-visits --image registry.example/you/dotnet-visits:2
```

The image must be on the same registry host and repository as the app's image.
For a private registry, set the login with `trilith apps registry-credential set
--app dotnet-visits --registry registry.example --user <name>`. The password is read from a hidden prompt.
