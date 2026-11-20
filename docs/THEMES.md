# Colour themes, Bangla and motion

Settings → **Appearance** (stored on the computer, per Windows user profile of the app; nothing is sent anywhere).

## Colour themes

- **Mode**: Day or Night (the moon / sun button in the top bar does the same).
- **Ten themes**: Emerald (the original look), Ocean, Lagoon, Indigo, Violet, Plum, Rose, Sunset, Amber, Graphite, plus **Your own colour** (any `#RRGGBB`; a colour too light for white text is deepened automatically until the contrast is at least 4.5 : 1).
- Each theme changes **both** modes together: the accent (buttons, selection, focus, links, the sliding menu pill, chips, tabs, table headers and row shading, charts' single-colour ramps) **and** the night surfaces (page, cards, inputs, borders take a faint tint of the same hue). Success green, danger red and warning amber keep their meaning in every theme.
- A live **Preview** shows a day and a night mini-app in the current theme.

### How it works

`src/theme/themes.ts` builds an 11-step ramp from the base colour and sets CSS variables on `<html>` (`--ac-50 … --ac-950`, `--nt-<hex>` night surfaces, day tints, row shades, glow/ring). Tailwind reads them (`accent-*`, `brand`, `night-*`, `daybg`), so one change repaints everything, instantly and with a short colour glide. The first paint already uses the saved theme (`applyStoredTheme()` in `main.tsx`). The Emerald theme uses fixed values equal to the colours the app had before, so nothing moved for existing users.

To add a theme: add one line to `PRESETS` (name, Bangla name, base colour). Use a colour dark enough for white text.

Screenshots: [docs/showcase/themes/](showcase/themes/) (`npx electron scripts/capture-themes.js`).

## Bangla

All Bangla text in `src/locales/*.ts` was reviewed for natural, consistent wording (one glossary, e.g. তহবিল, সদস্য, মাসিক চাঁদা, বিলম্ব ফি, ঋণ, কিস্তি, হিসাব নিষ্পত্তি, ব্যাকআপ/পুনরুদ্ধার), about 380 strings were reworded, and 38 texts that had no Bangla at all were added. Keys and English text are unchanged. A native speaker's final read is still recommended for the loan-interest terms (রিডুসিং ব্যালেন্স / ফ্ল্যাট হার).

## Motion and micro-interactions

Rules (from [NN/g on animation duration](https://nngroup.com/articles/animation-duration), Material's easing guidance and Apple's HIG advice to keep frequent interactions quiet): feedback 100-150 ms, small pop-overs 150 ms, dialogs about 300 ms, things that arrive take a little longer than things that leave, ease-out for arrivals, never linear, only transform and opacity move, and nothing loops while idle. The tokens are in `src/index.css` (`--t-fast`, `--t-base`, `--bf-out`, `--bf-spring`). Everything is off with Windows' **reduce motion** setting.

- **Figures** (Overview cards): each figure counts up from zero in about 0.95 s with a long ease-out (fast at first, then it slows and lands softly). It starts just after its card has risen into place, so the cards count one after another. Coming back to the screen within 20 s shows the figures at once; if a figure changes while you watch it glides to the new value in 0.6 s. Digits are tabular, so the width never jitters.
- **Screens** ease in (0.3 s) and their blocks follow one after another; the first table rows slide in a little.
- **Buttons, chips and tabs**: colour answers in 120 ms, a firm 2 % press, and a soft ripple from the exact point of the click (`src/theme/micro.ts`; no hover jump, no looping shine).
- **Switches** spring across; **check boxes** draw their tick (also the mixed state); an invalid field gives one short shake; the focus ring eases out from the border.
- **Menus and pop-overs** open in 150 ms from their anchor; **dialogs and toasts** land with a small overshoot; the sun / moon icon turns in when the mode changes.
- Progress bars grow, charts animate in with an ease-out, and switching theme or night mode glides the colours.
