# Deck build

Generates `../Sahabat-Ops-Sales-Deck.pptx` and `../Sahabat-Ops-Technical-Deck.pptx` with pptxgenjs, in the visual system of the Sahabat DataFlow decks in `../ref/`. The product screens in `../assets/` are live captures from https://aiops.iohtechco.com/.

```bash
npm install
npx playwright install chromium
export PPTX_SKILL=<path to the pptx skill>   # provides scripts/apply_theme.js
npm run capture   # optional: signs in with PORTAL_USERNAME/PASSWORD from the repo .env and refreshes ../assets
npm run build
```

- `lib.js` holds the theme, slide layouts and helpers (browser-framed screenshots, icon rows, tables, callouts).
- `capture2.js` runs AI analyses, an incident RCA and a chat question on the live platform, so it calls Gemini and records an RCA event on the incident it opens.
- Live figures quoted on slides (alert counts, anomaly counts, compression) are from the 16 Nov 2026 capture. Update the slide text if you recapture.
