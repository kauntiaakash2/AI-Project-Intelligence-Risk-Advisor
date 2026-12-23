# Dashboard and developer profile

FastAPI serves the checked-in bundles from `app/static/assets`. The Python app needs no Node process. To rebuild after changing JSX or CSS, run these commands in this directory.

```sh
npm ci
npm run build
```

Commit the generated JS and CSS assets with the source. The dashboard page loads the bundle before `portal.js`, which owns the requests and passes the current scores and chart elements to React. The React root unmounts before each successful refresh.

The dashboard entry lays the cards out in a grid with a wide minimum cell for score labels, and reduces motion when the system asks for it. Package licences are in [dashboard-licenses.txt](../../app/static/assets/dashboard-licenses.txt).

The workspace entry renders the upload box. `portal.js` mounts it and still sends the files. `file-upload.css` compiles its Tailwind utilities under `#fileUpload`, so they cannot affect the rest of the portal. Package licences are in [workspace-licenses.txt](../../app/static/assets/workspace-licenses.txt).

The profile entry renders the developer card on the home and About pages. The entire card links to the portfolio. It also draws the "Meet the Developer" heading as handwriting when the heading scrolls into view. The letters are saved outlines in `developer-heading.json`, so changing the text means drawing new outlines. The licence text is in [signature-license.txt](../../app/static/assets/signature-license.txt).

The scroll entry loads after landing.js on public pages. It eases wheel input, leaves touch scrolling native and disables smoothing for reduced motion. The Lenis license ships alongside the bundle.
