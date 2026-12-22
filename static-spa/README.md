# Static site

> An example, provided "as is" and without warranty. Use it at your own risk:
> review and test it before you rely on it. See `LICENSE`.

A two-page site, built with Vite and plain TypeScript, with no other framework.
The pages are `/` and `/about`. Any other address shows the site's own 404 page,
inside the app. Every response carries a content security policy without
`unsafe-inline`, so the page can run no inline script or style.

## Files

- `index.html`: the page the app starts from. It links the stylesheet and the
  script as files.
- `src/routes.ts`: the routes, the pages and the matching of an address. Tested.
- `src/main.ts`: draws the page in the browser and handles the links.
- `public/_headers`: the content security policy and two other headers. Trilith
  sends them.
- `public/style.css`: the styles, one file.
- `test/site.test.ts`: the tests, which read the built `dist/` folder.
- `wrangler.jsonc`: tells Trilith the folder to serve and that unknown addresses
  go to `index.html`.

## Run the tests

```
npm ci
npm test
npm run typecheck
```

`npm test` builds the site first, then checks the routes, the 404 page and the
policy in the built files.

## Run it locally

```
npm run dev
```

Open the address that Vite prints. To look at the built site, run
`npm run build` and then `npm run preview`.

## Deploy with Trilith

Push this folder to a Git repository you control, then:

```
trilith login --scope write --server https://trilith.example
trilith apps create --project web --slug site --repository https://git.example/you/static-spa.git --runtime static
echo '{"build":{"buildCommand":"npm run build"}}' | trilith api updateApp --param appId=<app-id> --body -
trilith deploy --app site --ref main
```

The second command makes the app. The third tells the builder to run the build,
which writes `dist/`. `trilith apps` cannot set the build command yet, so the
API call does it; `<app-id>` is the ID that `trilith apps show site` prints.
Trilith installs the dependencies with `npm ci` by default.

## Why the policy has no unsafe-inline

Inline scripts and styles are the usual way a page is attacked through its
content. This site has none: Vite writes its script as a file, and the styles
are in `public/style.css`. The page sets `Content-Security-Policy` in two places,
`index.html` and `public/_headers`, so that a host which ignores the file still
enforces it. The test fails when the two differ.

If you add a font or an image from another site, add its address to the policy
in both places and to the test's list, and keep `unsafe-inline` out.
