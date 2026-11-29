# Sketch assets

Bundled assets for `docs/TWINKLE-SKETCH-UI-PLAN.md`. The app never reads Downloads.

- Supplied artwork was inspected, cropped to its alpha bounds and reduced with Lanczos sampling. Tiny icons are at most 120 px; capture illustrations at most 288 × 360 px. All preserve intrinsic proportions. Near-white illustration fills were warmed to paper in the derived copies only. Source files in Downloads remain intact.
- The supplied SVGs were rendered to PNG at build time; no SVG/native graphics dependency was added. The Adobe image icon's internal namespace entities were resolved locally, without fetching its external DTD.
- `Home_tab`, `notes_tab`, `burst-symbol`, `scan_button`, `speak_button`, `write_button`, `magnifying-glass-search-icon`, `twin_ai`, `user-profile`, `image-icon`, `microphone`, `text_icon`, `pin`, `trash-can` derive from the supplied folder. Central mappings: `src/components/design/icons.tsx` (including tab variants and capture illustrations).
- Active tab variants slightly expand alpha coverage, not an offset duplicate. They use the same artwork and ink tint.
- Matching original placeholder drawings: menu, back, plus, close, calendar/date filter, grid, list, bookmark, arrow, chevron, play, pause, stop, check, more, refresh, copy, checklist, tag. Bold/italic/heading/quote keys are retained only for legacy preview compatibility, not new rich-text controls. Replace centrally when supplied artwork becomes available.
- `corner.png` and `edge.png` are stable pencil drawings. The native nine-slice composition fixes corner size and stretches only straight strips; it does not distort a raster rounded rectangle or generate random paths while rendering.
- `paper-grain.png` is a seeded 256 px local alpha texture. At display opacity .14 its maximum contribution is approximately 3.3%, with no animation or touch handling.
- `fonts/Virgil.ttf` is losslessly decompressed from the official Excalidraw Virgil WOFF2 (`https://github.com/excalidraw/virgil`, retrieved November 28, 2026). `fonts/OFL.md` retains its license. No substituted font, invented bold/italic file, or runtime network fetch is used. Missing glyphs/emoji use platform fallback. Android/iOS bundle exports include the native TTF; physical iOS font/glyph review remains outstanding.
