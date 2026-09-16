# Neun — Sudoku

Installierbare, offlinefähige Sudoku-PWA auf Basis von Next.js, vinext und
Cloudflare Workers.

## Entwicklung

```bash
npm ci
npm run dev
```

Der produktive Worker lässt sich vor einem Deployment lokal prüfen:

```bash
npm run preview:worker
```

## Cloudflare Workers Builds

Der Eintrag `vinext/server/fetch-handler` in `wrangler.jsonc` ist ein
Build-Einstieg für das Cloudflare-Vite-Plugin und darf nicht direkt mit
`npx wrangler deploy` veröffentlicht werden. Erst der vinext-Build erzeugt den
deploybaren Worker unter `dist/server/`.

Für ein mit Git verbundenes Cloudflare-Worker-Projekt diese Einstellungen
verwenden:

- Build command: leer lassen
- Deploy command: `npm run deploy`
- Non-production branch deploy command / cloudflare preview command: `npm run deploy:preview`
- Root directory: `/`

`npm run deploy` baut die Anwendung und veröffentlicht anschließend die
generierte Worker-Konfiguration. Für ein manuelles Deployment werden
`CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID` benötigt.

Optional kann `NEXT_PUBLIC_SITE_URL` auf die endgültige `workers.dev`- oder
Custom-Domain gesetzt werden, damit Social-Preview-URLs absolut ausgegeben
werden.

