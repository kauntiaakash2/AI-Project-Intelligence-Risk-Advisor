# Dashboard and developer profile

FastAPI serves the checked-in bundles from `app/static/assets`. The Python app needs no Node process. To rebuild after changing JSX or CSS, run these commands in this directory.

```sh
npm ci
npm run build
```

Commit the generated JS and CSS assets with the source. The dashboard page loads the bundle before `portal.js`, which owns the requests and passes the current scores and chart elements to React. The React root unmounts before each successful refresh.
