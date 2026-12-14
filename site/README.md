# Lucid Website & Landing Page (`site/`)

Static bilingual landing page for **Lucid** — Persian (RTL) by default with instant English (LTR) switching and live download links synced from GitHub Releases (`Starmanfromskies/Lucid`).

## Files

- `index.html` — Semantic page layout (Hero + interactive app preview, Windows/Linux Download Hub, Feature Bento Grid, Quick Start, FAQ).
- `styles.css` — Lucid Liquid Glass dark palette (`#090b10` + translucent frosted glass + `#b5f369` Clearwave accent), RTL/LTR responsive styling, reduced-motion support.
- `app.js` — Bilingual `fa` (default) / `en` switching (`localStorage` + `?lang=fa|en`), OS detection, live GitHub Releases fetch with baked-in fallback snapshot, and interactive noise-filter showcase.
- `favicon.svg` — Lucid Clearwave icon.

## Local preview

Serve `site/` with any static server, for example:

```sh
npx serve site
```

## Deploying with a custom domain

`site/` has no build step and can be deployed directly to:

- **Cloudflare Pages / Netlify / Vercel**: set the publish directory to `site` and attach your custom domain.
- **GitHub Pages**: publish `site/` via a workflow or branch and add a `site/CNAME` file with your domain.
- **Nginx on your own server**: point `root` to `site/` and configure TLS (Let's Encrypt / Certbot) for your domain.
