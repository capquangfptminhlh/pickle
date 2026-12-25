# Sports typography

The approved direction is bold sports typography with strong contrast. `assets/typography.css` holds only the self-hosted `@font-face` rules; the type rules live in `assets/design-system.css` and the page stylesheets.

- Barlow 400–800: body text, team names, mobile dock labels and form fields.
- Barlow Condensed italic 800/900: headings, scores, buttons, status chips and top menus. Vietnamese accents keep adequate line height.
- Scores and tables use lining/tabular numerals.
- Local Latin/Vietnamese WOFF2 subsets, including the four italic files (`barlow-condensed-{800,900}-italic-{latin,vietnamese}.woff2`, @fontsource/barlow-condensed 5.3.1). Only the regular Latin body face is preloaded. Font display uses swap; font synthesis is disabled.
- Font source and SIL Open Font License are recorded in `assets/fonts/`. Fonts do not request third-party services at runtime.
- Root and preview service workers precache the font subsets and the versioned stylesheet for first offline fallback.

`scripts/display-font.test.mjs` checks that headings, buttons, chips and menus on every root page compute to italic Barlow Condensed 800+ and that both subsets load.
