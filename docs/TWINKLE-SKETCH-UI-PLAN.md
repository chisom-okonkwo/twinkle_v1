# Twinkle — Sketch UI Makeover: Brand Rules and Codex Implementation Plan

Status: implementation completed through Stage 8; validation and remaining native-device checks are recorded in [SKETCH-UI-IMPLEMENTATION.md](SKETCH-UI-IMPLEMENTATION.md). This plan remains the visual specification, not the test record.

## 1. Assignment and boundaries

Transform the existing Twinkle mobile app to closely match the supplied Excalidraw wireframes. This is a UI makeover of a working product. Preserve its data, capture, search, save, media, connection, privacy, and Bursts behavior. Implement screens progressively using a shared visual system, rather than rebuilding the application or creating a separate demonstration.

The user has approved the direction through a 12-question interview. Treat the confirmed decisions below as requirements. Exact hex colors, line heights, border measurements, animation durations, and numeric card limits below are implementation starting values proposed to make those decisions actionable; they were not individually approved in the interview. Tune those values against the reference without changing the direction.

Creating this document does not start implementation. When the user authorizes implementation, follow the stages in order, complete and verify one screen before advancing, and continue through the authorized scope without asking for routine approval between screens. If the user assigns only one stage, implement only that stage.

### Required visual reference — inspect before editing

[Twinkle Excalidraw board](https://excalidraw.com/#json=U2AY1aM9DEFaMMwpr05Bz,YAOsXe2n7Ey6WGpBb7sBvQ)

Do not begin from this document alone. Open the board, zoom to fit to understand the whole arrangement, then zoom into every relevant screen. Study the outlines, spacing, proportions, alignment, attachment layout, and handwritten copy. The board contains 12 views/states:

1. Home — first use.
2. Home — after one note / a few notes.
3. Home — meaningful connections available.
4. Notes — tile view.
5. Notes — list view.
6. Search — focused input and keyboard.
7. Search — tile results and keyboard.
8. Notes — expanded plus menu.
9. Note editor with audio and images.
10. Bursts.
11. Reading Tray.
12. Settings.

The handwriting outside the phones labels the design; it is not app copy. Android system navigation drawn beneath the app is reference context, not a bar to recreate inside the application.

If the board cannot be loaded, report that specific limitation. Do not claim to have compared against it. Use a user-supplied export if available. If you retain reference screenshots, keep them in project documentation rather than shipping them as app screens.

### Required icon source

`/Users/dream/Downloads/icons`

This folder was readable at planning time. Inspect the actual files, including transparency, whitespace, and proportions. During implementation copy the required assets into a committed app folder such as `assets/sketch/icons/`; never make the running app depend on Downloads or an absolute machine path.

### Required project references

- `AGENTS.md`.
- `Twinkle V1 — Product & Technical Reference.md`.
- `Twinkle — Phase 2 Functional Requirements Specification.md`.
- Current code and the feature-specific documents, particularly `docs/BURSTS.md`, `docs/HOME-DISCOVERY.md`, `docs/SEARCH.md`, `docs/MEDIA-NOTES.md`, `docs/CAPTURE.md`, and `docs/UX-CORRECTIONS.md`.

For this makeover, the interview decisions and new board supersede older visual directions in `docs/STILL-DESIGN.md` and `docs/UI-MAKEOVER.md`. Those documents may still explain working behavior; their screenshots, typography, colors, names, and layout are not the new visual target. Current implementation and feature-specific documents establish functionality more reliably than historical statements of implementation status in the original product references.

## 2. Brand character and visual description

Twinkle is a personal, gently playful sketchbook: a quiet, welcoming place to save unfinished thoughts and reflect. It should feel comfortable to open without having to organize, polish, explain, or justify an idea. The safe-space feeling is an emotional design goal; do not introduce unsupported claims about encryption, confidentiality, or AI processing.

The surface resembles warm off-white paper with an extremely light paper texture. Dark pencil-like marks carry the interface. Rounded containers have subtly uneven, hand-drawn outlines, and all app-authored text uses Virgil. Shapes should feel drawn by the same hand as the reference. This is a close translation of the sketch, not a conventional interface with a handwritten heading added on top.

The page is still deliberately composed: text remains aligned, margins are consistent, and controls are easy to hit. Irregularity belongs in the strokes and outlines, not in unpredictable layout. Use stable shapes; do not regenerate random borders on every render. Keep text upright and avoid rotating inputs or long reading surfaces.

Use pencil outlines and layered paper to establish depth. Avoid glossy gradients, saturated accent colors, colored dashboard panels, heavy drop shadows, ornamental illustrations from the older design, oversized branding, or additional explanatory blocks. Warmth comes from the paper, handwriting, supplied artwork, and motion.

### Confirmed brand rules

- Closely preserve the reference's sketch style.
- Warm, lightly textured off-white paper; predominantly dark tones.
- Focus on this single paper theme. Dark mode is deferred.
- Virgil everywhere in app-authored text.
- Icon-only tabs, ordered Home → Notes → Bursts.
- The active tab has a darker, slightly heavier icon and a small hand-drawn underline; inactive icons are lighter but clearly visible.
- Rich, quick, smooth movement with noticeable card motion.
- Retain wording shown inside the wireframes. Remove unnecessary subtitles, helper text, and unsolicited AI commentary.
- Existing unfinished settings remain visible but inactive.

## 3. Paper and pencil palette

Use one shared token source. Proposed starting palette:

| Token | Initial value | Purpose |
| --- | --- | --- |
| `paper` | `#F7F3E8` | Main warm paper background |
| `paperRaised` | `#FBF8F0` | Subtle card/sheet separation where necessary |
| `ink` | `#292722` | Primary text, active icons, main outlines |
| `inkSecondary` | `#5C574F` | Secondary text and inactive tab icons |
| `inkMuted` | `#716B61` | Dates and subordinate metadata that still need to be read |
| `lineSoft` | `#CCC4B5` | Quiet separators and faint decorative pencil marks |
| `disabledInk` | `#9B9386` | Disabled rows, not essential active content |
| `pressedPaper` | `#EEE7D9` | Subtle press/selection fill |

No accent color is established. Remove old green/lilac/pink surfaces and colored online-status dots from the new presentation. Do not use faint separator colors for essential text or the only boundary of an interactive control. Verify actual rendered contrast: normal text should meet 4.5:1; meaningful control boundaries/graphics should meet 3:1. Adjust within this warm neutral family if needed.

Texture should be a small bundled, repeatable or appropriately scaled surface, extremely low contrast, approximately 2–4% visual strength as a starting point. It must not flicker, move during scrolling, intercept touches, obscure selection, or add costly per-frame rendering. Prefer a static local texture over procedural noise generated during rendering. Avoid ruled lines or grids that are absent from the board. Some supplied illustrations may have backgrounds: inspect before tinting or compositing so white rectangles do not interrupt the paper.

## 4. Typography

### Font identity

Use **Virgil** for headings, greetings, note titles, note body text, search fields, placeholders, chips, settings, buttons, dates, dialogs, and Twin content where available. Do not retain Lora/DM Sans as visible app typography after the makeover is complete. During incremental migration, keep unmigrated screens working and audit the entire app at the end.

Use a genuine font from the official [Excalidraw Virgil repository](https://github.com/excalidraw/virgil), preserve its license, and bundle a format supported by the project's mobile runtime. Confirm the chosen file renders on Android and iOS; do not assume a web font file will work on native. Excalidraw's current default font may be Excalifont; this project explicitly chose Virgil, so do not substitute Excalifont automatically. The official repository describes Virgil as the older Excalidraw font and supplies an OFL license.

The existing font-loading integration is in `src/components/design/still-fonts.ts` and the root layout. Extend or replace that integration carefully, keeping startup and error handling intact. The app must not rely on an online font request for ordinary use.

Virgil may not supply bold/italic weights or every language glyph. Do not reference nonexistent font files or simulate bold text inconsistently across platforms. Establish hierarchy with size, spacing, and ink tone. The heavier active-tab treatment concerns icons. Allow appropriate platform glyph fallback for unsupported user-authored characters and emoji; never corrupt note content to enforce a font. Platform-owned keyboards, permission sheets, and OS dialogs retain system typography.

### Agreed sizes and proposed exact tokens

The accepted scale was headings 26–28, card headings 20–22, body 16–18, secondary text 13–14. Use React Native logical units, not raster-image pixels. Initial exact mapping:

| Role | Font size | Initial line height |
| --- | --- | --- |
| Main screen heading / Home greeting / editor title | 28 | 36 |
| Card heading / section heading | 22 | 29 |
| Home thought / Bursts passage | 18 | 26 |
| Note body / search input / settings row / menu label | 17 | 25 |
| Note-tile preview | 16 | 23 |
| Button / filter label | 16 | 22 |
| Secondary metadata | 14 | 20 |
| Least prominent secondary text | 13 | 18 |

Maintain natural letter spacing; do not reuse the old negative tracking or all-caps editorial eyebrows. Measure Virgil on-device for ascenders/descenders, multiline wrapping, and TextInput baselines. Text must not clip inside controls. Allow accessibility font scaling. On fixed screens, shorten previews before sacrificing control visibility; open the full note for complete reading.

## 5. Spacing, outlines, and responsive layout

### Agreed spacing

| Token | Value | Use |
| --- | --- | --- |
| `screenInset` | 20 | Left/right content margins, inside safe areas |
| `cardInset` | 16 | Typical card interior |
| `gapSmall` | 8 | Closely related controls/content |
| `gapSection` | 24 | Major sections |

Supporting steps may use 4, 12, and 16. A two-column grid can start with a 12-unit gap. Preserve the board's grouping rather than inserting 24 units between every element.

Suggested drawing measurements: 1.5–2-unit main pencil outlines, 1-unit secondary strokes, roughly 20–28-unit large-card corner envelopes, and 10–16-unit small-control corner envelopes. Treat these as drawing guides, not a reason to replace all hand-drawn borders with standard rounded rectangles. Decorative double strokes may be lighter and slightly offset without making the interface noisy.

Prefer reusable, stable scalable outline artwork. Keep corner and stroke weight consistent as a card expands; do not stretch a single raster border into a distorted shape. Use a suitable existing renderer if available. Inspect the installed stack before adding a graphics dependency. Missing technology is not permission to abandon the sketch treatment.

### Fixed one-screen experiences

Home and the primary Bursts deck must fit in the available mobile viewport without vertical page scrolling. Account for top/bottom safe areas, system bars, app navigation, and actual text metrics. Do not use a hardcoded screenshot-height canvas or overlap controls to make it look correct on one device.

- Home always exposes Scan, Speak, Write, and Find a thought, plus its top controls and bottom navigation.
- Bursts exposes its heading, card stack, Forget action when applicable, Reading Tray entry, profile entry, and navigation.
- Keep structure and element order fixed. Adapt sizes, gaps, and card preview length within that structure.
- On compact displays or enlarged text, reduce decorative whitespace and shorten card previews. Full content remains accessible through existing open-note behavior.
- Never shrink essential text or interactive targets until they become difficult to use.
- Notes, search results, the editor, Reading Tray, and Settings can scroll as needed.
- Search/editor keyboard layouts are separate states. Entering search from Home opens the shared search experience rather than fitting a keyboard beneath the entire Home composition.

Use approximately 48×48 logical-unit interactive targets even when drawn icons are 22–26 units. Do not allow expanded targets to overlap neighbors. Hidden accessibility labels are required even though tabs are visually icon-only.

## 6. Icon and illustration manifest

These files were found in the supplied folder. Preserve spelling/case when copying; use a central semantic registry rather than imports scattered throughout screens.

| Source filename | Intended use |
| --- | --- |
| `Home_tab.png` | Home bottom-tab icon |
| `notes_tab.png` | Notes bottom-tab icon |
| `burst-symbol.png` | Bursts bottom-tab icon |
| `scan_button.png` | Home Scan capture illustration |
| `speak_button.png` | Home Speak capture illustration |
| `write_button.png` | Home Write capture illustration |
| `magnifying-glass-search-icon.png` | Search control where shown |
| `twin_ai.svg` | Twin action on the right of Home's Find a thought bar |
| `user-profile.svg` | Profile → Settings |
| `image-icon.svg` | Image attachment/capture action |
| `microphone.svg` | Audio action; do not confuse with Twin |
| `text_icon.png` | Text capture action |
| `pin.svg` | Pin/favorite-related control only if the actual reference/behavior matches; not an automatic Reading Tray bookmark replacement |
| `trash-can.svg` | Existing delete/remove control where appropriate |

Missing icon requirements include hamburger menu, back arrow, plus, close, date filter, list/grid switch, Reading Tray bookmark, chevron/forward arrow, play/pause, and applicable save/recording controls. Reuse or create matching sketch-style placeholders based on the marks in the board. Do not silently substitute a polished unrelated icon family. Track placeholders so supplied replacements can be swapped centrally later.

Asset preparation rules:

1. Inspect each asset, do not infer artwork from its name alone.
2. Preserve intrinsic proportions and remove unintended whitespace only in derived app copies. Keep the source files intact.
3. Use appropriate display density and bounded dimensions. For example, the supplied search PNG is 5120×5120 and should not be decoded at that size for a tiny icon.
4. Preserve hand-drawn texture; optimize without blurring or erasing fine strokes.
5. Check the project's native SVG support. If absent, prefer build-time derived assets where appropriate or add only a justified SDK-compatible renderer. A raw SVG file cannot be assumed to behave like a PNG in the existing image component.
6. Avoid automatic tinting of multitone illustrations. Apply ink tint only when it preserves the source artwork.
7. The active tab is darker/slightly heavier with a short irregular underline. Inactive tabs retain enough contrast. For raster icons, do not use a visible offset duplicate that makes the artwork look blurred; prepare a subtle active variant if needed.
8. Tab selection is not represented by visible words, colored pills, badges, or a filled navigation capsule absent from the reference.

## 7. UI copy and feature scope

Use only intentional wording inside the reference, existing user content, necessary control labels, and essential error/permission communication. Remove decorative helper paragraphs, promotional language, AI explanations of the screen, duplicate counts, status commentary, and old subtitles. Do not hardcode sample thoughts or the example name “Tchi” for every account; use real account identity where available and existing appropriate fallback behavior.

The request about “comments” concerns visible UI commentary. It does not require deleting useful source-code comments or technical documentation.

The visible copy restriction does not authorize breaking consent, accessibility, save protection, or recovery. Preserve required permission/consent explanations at the relevant action/settings and existing destructive-action/unsaved-work safeguards. Keep them concise and contextual. Existing user-invoked connection explanations are part of that working feature, distinct from unsolicited commentary added to a screen. Avoid persistent success toasts, coaching banners, or tutorial panels. Keep any existing necessary recovery action, such as Undo, compact and event-specific.

Only wire controls to real existing functionality. Do not add backend capabilities because a label appears in the board. For unavailable controls, retain a matching disabled visual where required and record the gap in developer documentation, not as a new helper paragraph in the app. Do not present sample data or local-only mock state as real account behavior.

## 8. Codebase map and preflight findings

The following are entry points observed while preparing this plan; verify them again before editing:

| Area | Existing entry points |
| --- | --- |
| Root/font loading | `src/app/_layout.tsx`, `src/components/design/still-fonts.ts` |
| Tokens/primitives/icons | `src/components/design/tokens.ts`, `primitives.tsx`, `icons.tsx` |
| Shared chrome | `src/components/app-chrome.tsx`, `src/app/(tabs)/_layout.tsx` |
| Home | `src/app/(tabs)/index.tsx`, `src/components/home-overview.tsx` |
| Notes collection | `src/app/(tabs)/notes.tsx`, `src/components/notes-home.tsx`, `saved-note-card.tsx` |
| Search | `src/app/search.tsx`, `src/components/search-result-card.tsx`, `src/lib/search.ts` |
| Editor | `src/app/note.tsx`, `src/components/note-ui.tsx` |
| Attachments/capture | `src/components/note-attachments-panel.tsx`, `capture-panel.tsx`, `note-media-menu.tsx` |
| Bursts/tray | `src/app/(tabs)/vibe.tsx`, `src/components/bursts-screen.tsx`, `burst-swipe.tsx`, `src/lib/burst-gesture.ts` |
| Existing connection explorer | `src/app/home-discovery.tsx`, `src/lib/home-discovery.ts` |
| Settings/preferences | `src/app/settings.tsx`, `src/components/context-preferences.tsx`, `src/app/recall-settings.tsx` |
| Import | `src/app/import.tsx` |

Routes remain Expo Router routes under `src/app/`. Keep non-route components/hooks/helpers outside that directory. Retain `/vibe` as the internal route where useful; the visible name is Bursts. Do not rename route contracts just to match a label.

At inspection, the project used Expo `~58.0.17`, React Native `0.88.0`, npm scripts and `package-lock.json`. Re-read `package.json` and lockfiles at implementation time. Before touching Expo/React Native APIs, read the matching Expo SDK documentation and the [Expo LLM documentation index](https://docs.expo.dev/llms.txt), following the specific API links needed. The planning-time SDK reference is [SDK 58](https://docs.expo.dev/versions/v58.0.0/). If a Bun lockfile is added later, follow AGENTS.md and use `bunx`; otherwise use the existing npm/npx workflow. Install SDK-related dependencies with `npx expo install`, never by guessing versions. Do not hand-edit generated native directories.

### Gaps requiring honest handling

- All/Text/Photos/Audio are present in the live Notes filters. Favorites was not found as a live collection capability; preview pinning is not proof of a live Favorites feature.
- Date filtering was not clearly implemented in the inspected collection interface.
- The Twin asset exists, but a working Twin destination was not found in the inspected route set.
- Existing Home uses cached qualified connections; the desired individual-thought fallback must be mapped to real eligible note data.
- Notes has grid/list state, but durable preference restoration needs verification.
- The top-left hamburger destination was not settled in the interview. Preserve an existing applicable destination if one exists; otherwise render an inactive matching control and record it as unresolved. Do not invent a drawer or new navigation structure.

Recheck these before assuming absence. If still unavailable: include the planned Favorites chip and date-filter/Twin affordances in the sketch style as disabled, keep existing working functionality intact, and report the exact missing integration. View preference persistence and a presentation-only Home snippet fallback may be implemented using the existing local preference and collection mechanisms when available; neither justifies a new database or model pipeline. Do not invent favorites semantics, a chatbot, date-query contracts, or a new scheduler in this makeover.

## 9. Stage 0 — establish a trustworthy baseline

1. Read the references and inspect the board and assets first.
2. Inspect Git status and preserve unrelated work. Do not stage every changed file indiscriminately.
3. Trace live routes and identify preview-only providers/screens. Production must continue using real account data.
4. Record existing lint/typecheck failures before edits, if any, so they are not mistaken for new issues.
5. Capture baseline screenshots of the live app at a normal Android viewport. Use synthetic/disposable notes only where data mutation is needed.
6. Document the mapping from each wireframe to its live component and working actions. Confirm the gap list above against current source.

Completion: references inspected, route map understood, assets inventoried, and baseline known. Do not modify business logic during discovery.

## 10. Stage 1 — shared sketch foundation and navigation

Build the smallest reusable set needed by the actual screens:

- Central paper/ink, Virgil, spacing, stroke, radius-envelope, and motion tokens.
- Paper page/background and light texture.
- Stable sketch card/control outlines and pencil separators.
- Virgil text and input styles, retaining accessibility scaling.
- Sketch icon button with adequate touch area and hidden label.
- Shared profile icon and back/close controls.
- The three-icon tab bar with selected underline.
- Common filter chip and compact capture-menu treatment where appropriate.

Integrate with existing primitives where practical. Do not build a general-purpose drawing framework, an Excalidraw editor, or a new navigation layer. Avoid indiscriminate global substitutions that unexpectedly damage unmigrated screens. Migrate token consumers deliberately and finish with an app-wide audit.

Replace the old large bottom search/add dock where the new board places those functions elsewhere. Home owns its Find a thought bar; Notes owns its plus control. Reserve only the actual tab-bar/safe-area space, eliminating old oversized absolute overlays that could cover content. Keep tab routes and navigation state intact.

Completion checks: font loads without a network dependency, texture is subtle, supplied core icons appear correctly, icon-only navigation works, and inactive/active states are unambiguous.

## 11. Stage 2 — Home, including all three content states

### Composition from top to bottom

1. Compact top row: hand-drawn hamburger left, profile/settings right.
2. Personal greeting using the account's available name.
3. One large rounded sketch card.
4. Three adjacent illustrated capture controls in exact order: Scan, Speak, Write.
5. Find a thought bar, with the Twin action as a separate target on the right.
6. Icon-only bottom navigation.

This all fits on one screen. Remove the older decorative art, dashboard lists, extra recommendation panels, category commentary, and duplicated dock elements absent from this composition. Their data/feature implementation need not be deleted.

### Home state rules

| State | Card content | Action |
| --- | --- | --- |
| No notes | “Something on your mind?” and “Catch it before it goes.” | “Bring in existing notes” opens existing import flow; capture remains immediately available below |
| Notes exist; no meaningful connection | A short literal snippet from an eligible real note | “Open thought” opens its original note; use an existing continuation action only if already supported |
| Meaningful qualified connection available | Existing evidence-grounded theme/connection text | “Explore Connection” opens the existing connection explorer with the real discovery identity |

There is no fixed “10 notes” cutoff. Content availability and existing eligibility determine whether to show a connection. Do not force a weak connection or generate example prose. Preserve existing consent, exclusions, sensitive-content safeguards, caching, cooldowns, invalidation, and read tracking. A snippet fallback must respect appropriate existing eligibility/privacy rules and should not trigger paid inference. Select/retain snippets calmly; do not reshuffle on every render or animate an automatic carousel absent from the design. Revalidate before opening an edited/deleted source.

The example dream/photograph sentences demonstrate appearance, not universal app copy. Zero notes must be determined from actual collection state; loading/error is not proof of an empty notebook. During loading keep capture/search usable and avoid flashing a false first-use invitation.

### Actions

- Scan uses the existing photo capture flow.
- Speak uses the existing audio flow.
- Write opens the existing editor.
- Tapping the Find a thought field opens the same ordinary search experience used from Notes.
- Tapping its right-side Twin icon is separate from ordinary search; wire only if its existing destination is confirmed. Otherwise keep it inactive pending feature work.
- Profile opens Settings. Do not add a full profile product.

Completion: verify no-note, snippet, connection, loading, and failed-connection states; ordinary capture and search work; all lower controls remain visible on compact and normal phones. No vertical Home page scroll.

## 12. Stage 3 — Notes tile/list views and capture menu

Follow the board: search and profile at the top, compact filter chips below, date-filter icon beneath the profile region, then the collection. Keep the floating plus at the lower right above navigation.

### Tile view

- Default to two columns.
- Cards vary with content height, up to a consistent cap; short cards shrink naturally.
- Proposed initial cap: 260 logical units at default text size, tuned to the actual reference and Virgil metrics. Scale enough for accessibility rather than forcing a constant physical height for every text setting.
- Shorten the preview at the cap. Never truncate stored content or cut a text line in half.
- Maintain a genuine staggered layout matching the drawing, not tall blank equal-height rows. Keep ordering stable and reading/focus order sensible. Avoid a heavy masonry dependency if a bounded existing approach suffices.
- Keep title/preview/media treatment restrained and consistent with actual note summaries. Do not insert old tags, helper comments, or artificial card colors.
- Retain bounded loading/pagination; do not mount every note or fetch every attachment to lay out a large collection.

### List view and preference

- Use full-width rows with hand-drawn horizontal separators as shown.
- Preserve the same real notes, selected filters, and search state where appropriate when switching.
- Remember tile/list choice using the existing compatible local preference mechanism. First-use default is tile. If persistence does not exist, keep any addition limited to this presentation preference and avoid cross-account private-content leakage.

### Filters

Visible order: All Notes, Text, Photos, Audio, Favorites. Preserve existing media-filter semantics; mixed attachments must continue to qualify correctly. Chips can scroll horizontally on narrow screens so labels stay readable. Active chips use a neutral pencil treatment, not an accent color. Favorites is working only if real favorite state/query behavior exists; otherwise disabled. The date-filter icon is for date filtering, not a second grid/list switch; keep it inactive if no existing implementation supports it.

The interview did not fix the location of the tile/list switch. Reuse the existing compact switch at a board-compatible position in the collection control area; do not overload the date-filter icon or add a settings workflow merely to switch views.

### Plus menu

Reproduce the small vertical Image / Text / Audio menu anchored above the plus control. Replace plus with a close mark while expanded. Reuse the existing capture/editor functions and safe modal-dismiss/navigation sequencing. Dismiss on outside tap, close, or platform Back. Keep hidden content from receiving touches or accessibility focus. Do not retain the previous verbose capture sheet in this entry point.

Completion: normal/short/long note cards, tile cap, list switch and restored preference, pagination, live filters, disabled unavailable chips, add-menu capture, and note opening/deletion remain correct.

## 13. Stage 4 — one ordinary search experience

Home's Find a thought and Notes search must converge on the same ordinary search UI and existing search logic. A field click is not a Twin conversation. The board's search microphone icon, if retained, is not the Home Twin icon: only enable it if a real voice-search path already exists. Do not build voice search as part of styling.

Inspect current `/search` and the Notes inline search path; share presentation or route to the canonical implementation without creating a third search engine or discarding existing behavior. Maintain query normalization, cancellation, debounce, real matching excerpts, result ordering, owner scope, limits, pagination, and original-note navigation.

Match focused input/keyboard and result-grid states from the board. Results remain usable above the keyboard, use Virgil, and open on the first deliberate tap. Keep the back action returning to the correct origin. Avoid a separate large title/help paragraph absent from the sketch. Handle loading and no results quietly; do not mistake network errors for no results. Essential error/retry controls remain visible when needed.

Completion: Home and Notes produce the same search experience; typing rapidly cannot show stale results; keyboard, clearing, back navigation, result opening, and no-match/error states work on Android and iOS.

## 14. Stage 5 — note editor and attachments

The editor should resemble a clean handwritten page: compact back control, title, text, then media. Keep the sketched separators and compact lower controls. Avoid visible attachment section introductions and explanatory paragraphs from the old design.

### Mandatory attachment ordering and geometry

1. Note text first.
2. All audio recordings next, each with its own player, stacked vertically.
3. All images below audio in a two-column grid.

Within audio and within images, preserve the order each was added. Global grouping overrides interleaving: an audio file added after an image still displays in the audio section above the images. Use existing stable attachment ordering metadata and draft insertion order; never reorder storage or mutate saved attachment identities merely for display. Combine existing and pending attachments consistently and preserve that order across save/reopen. Verify how the existing capture source is represented to avoid showing original media twice or dropping it.

**A single image is one grid cell, never full width.** An odd last image also stays one-cell wide with an empty second position. At available inner width W and grid gap G, each image cell is `(W - G) / 2`. Two, three, and many images follow the same rule. Use a consistent thumbnail frame, starting around square, matching the reference. Opening an image must preserve existing full-image access; do not distort or destructively crop originals.

Audio players use the sketched compact outlined waveform/progress treatment. Playback, pause, seek if already supported, progress, and duration must correspond to the real recording. A stylized waveform must not falsely imply measured sample data or fake playback progress. Use existing playback resources, clean up on navigation, and avoid creating active players for every offscreen item unnecessarily.

### Preserve editing behavior

Keep title/body editing, autosave/save state, local draft recovery, upload errors/retries, conflict handling, attachment removal/undo, unsaved changes, and originals intact. Do not automatically transcribe or OCR attachments simply because their display changed. Preserve the existing optional review-before-append processing. Presentation ordering does not decide transcription insertion behavior.

Existing source/context/related/reflection controls should remain accessible through compact existing detail/menu paths rather than being expanded onto the main writing surface. Do not remove capabilities to make a screenshot simpler, and do not introduce rich-text authoring the app does not already support.

Completion: verify 0/1/2/3+ images, 1/multiple audio files, mixed saved/new attachments, media-only notes, reopened order, actual playback, removal and recovery, long body text, and keyboard/safe-area fit. The editor may scroll.

## 15. Stage 6 — Bursts deck

Render the sketch's top-left Reading Tray bookmark, top-right profile icon, “Meet a thought, again.” heading, layered paper-card stack, and compact Forget action. The card should feel tactile, with subtle stable offsets/rotation on the paper behind it. Keep the front card upright and readable. Do not render arbitrary upcoming private passages solely as decoration; blank background paper layers suffice.

The page itself does not scroll vertically. Preserve the existing stable card height for a given viewport/text setting and use valid shorter preview variants/full-original access when needed. Do not rewrite or inaccurately shorten a quotation to fit. Existing internal large-text passage scrolling can remain as an accessibility fallback; it must not become page scrolling or interfere with horizontal gestures.

### Existing behavior is authoritative

| Interaction | Required existing result |
| --- | --- |
| Swipe right | Set aside in Reading Tray |
| Swipe left | Pass for now, retaining existing cooldown |
| Tap front card | Open complete original without advancing the deck |
| Forget | Hide the source from future Bursts; keep the note in Notes |
| Reading Tray bookmark | Open existing tray view |
| Profile | Open Settings |

Consult `docs/BURSTS.md`, `burst-swipe.tsx`, `bursts-screen.tsx`, and the Bursts libraries before touching this screen. Preserve the existing 50-eligible-note unlock, per-source eligibility, seven-day pass behavior, tray holds, resume rules, Undo, source invalidation, gesture thresholds, accessibility actions, idempotent decisions, and cross-device reconciliation. Do not lower the unlock threshold or alter selection algorithms to make the makeover appear populated.

Keep the new visual stack bound to the existing current-card identity. Animate successful actions once; prevent rapid input from producing duplicate decisions. Cancelled gestures return smoothly, vertical reading does not trigger a horizontal decision, and a failed save leaves a recoverable real state. Keep Forget distinct from deletion. Existing restoration access in Settings must remain available through an appropriate compact path.

Locked/empty/exhausted/offline states are not drawn in full in the board. Restyle the existing states quietly rather than inventing new product rules or extra coaching. Keep essential existing continuation/recovery controls without expanding the default card experience into an action dashboard.

Completion: swipe directions, tap/return, cancelled drag, failed action, Forget, Undo, locked/exhausted states, and current-card restoration work; no page scrolling or hidden controls on compact displays.

## 16. Stage 7 — Reading Tray

Open the existing tray from Bursts' bookmark; do not create a separate saved-notes data model. In the inspected code, the tray is a view under `/vibe` rather than a separate top-level tab. Preserve that arrangement if suitable.

Match the reference's back control, Reading Tray heading, full-width note/excerpt rows, handwritten titles/previews, and horizontal pencil separators. The tray is a normal scrollable list, not a second swipe deck or Notes masonry grid. Opening it must not mark items complete or clear it.

Preserve existing entry ordering, original-note navigation, swipe removal semantics, cooldowns, and changed/deleted-source handling. Right-swiping a Burst creates the entry. Removing an entry never deletes the note. Keep the changed-source placeholder truthful and concise rather than rendering a stale quote.

Completion: right-swipe → tray → original note → back preserves the entry and deck context; existing removal works; overflow scrolls; empty/error/source-changed states are coherent.

## 17. Stage 8 — Settings and supporting screens

Match the board's compact Settings header/close control, three outlined groups, row labels and chevrons, Sign Out, and understated footer. Use the profile icon consistently as the Settings entry throughout the app.

### Group mapping

| Group | Reference rows and wiring rule |
| --- | --- |
| Personalize | Appearance; Twin (AI) Context; Flashbacks; Integrations. Wire existing AI context/flashback preferences. Appearance and integrations remain inactive if absent; dark mode is deferred. Do not equate AI context preferences with a nonexistent Twin chatbot. |
| Account | Subscription; General; Privacy & Data; Notifications. Enable only existing matching destinations/actions. Do not fabricate a subscription status or account-management feature from the sketch. |
| Useful | Feedback; Import notes; Review; Share; Onboarding; social links as shown. Keep Import connected to the working importer; other rows inactive unless corresponding implementation exists. |

Verify exact displayed labels against the board. Preserve existing Hidden from Bursts restoration, Themes, and other working detail/preference access through the most appropriate existing compact settings path. Do not hide a working feature permanently because it was omitted from this high-level sketch. If a placement is genuinely ambiguous, document the mismatch and retain the current access until resolved rather than building a new settings architecture.

Disabled rows stay visible, have no navigation/action handler, do not pretend to be links, and expose their disabled state to assistive technology. Use muted pencil styling without unnecessary “Coming soon” banners or toasts. Sign Out retains the actual existing auth/device cleanup and error handling. Use the real configured version; do not hardcode the sketch's example version or nonfunctional Terms/Privacy links as working destinations.

After these main screens, apply the same typography, paper, controls, and restrained copy to supporting live routes: connection explorer, import, context/flashback preferences, themes/reflection details, sign-in, and relevant dialogs. Keep their working flows and only restyle them; the board does not authorize new layouts/features for them. The existing connection explorer remains the destination for Home's Explore Connection, not a newly added fourth bottom tab.

Completion: all real settings paths and sign-out work, unfinished entries remain disabled, restoration/privacy controls are reachable, and supporting routes no longer abruptly switch to the old visual identity.

## 18. Motion, accessibility, and rendering rules

Motion should be expressive enough to make the paper/cards feel physical while remaining fast. Proposed starting values:

| Interaction | Initial treatment |
| --- | --- |
| Press feedback | 90–130 ms, subtle paper fill or approximately 0.98 scale |
| Capture-menu expansion | 160–220 ms, short translation and fade |
| Tab selection/underline | 140–180 ms, restrained fade/translation |
| Successful Bursts swipe | Track the finger, noticeable translation/rotation, roughly 180–260 ms release |
| Cancelled swipe / next card | Short damped settle, approximately 200–300 ms |

Tune against existing gesture thresholds and animation completion behavior. Avoid slow entrances, bouncing every element, repeated background movement, typewriter effects, or unrelated haptics/sounds. Reuse the existing animation/gesture stack when adequate. Keep transforms/opacity efficient, and do not animate large layout trees, fetch data, or regenerate sketch paths per animation frame.

Honor reduced-motion preferences with immediate state changes or minimal fades; never make animation necessary to understand or complete an action. Keep TalkBack/VoiceOver actions, focus order, selected tab states, disabled states, and meaningful media labels. Decorative texture/stack layers stay out of the accessibility tree. Hidden icon labels do not violate the no-visible-tab-words rule.

## 19. Verification and completion gates

At each stage, compare the live implementation with the corresponding board view at a comparable viewport. Check composition first, then typography, outlines, icons, spacing, texture, and motion. Do not treat a successful web screenshot as proof of native keyboard, media, or gesture behavior.

Run the required project checks before declaring a stage complete:

```bash
npm run lint
npm run typecheck
```

Run relevant existing tests when touching navigation state, attachment ordering, search presentation/data binding, or gestures. Use `npm test` for final integration when appropriate. Add focused tests only for consequential new presentation transformations or interaction regressions; do not create tests that simply repeat style constants. If dependencies/config change, run Expo Doctor and relevant platform bundling checks. Do not fix unrelated dependency issues or make native builds without a task-related reason.

### Visual/device review matrix

- Compact Android phone and a normal/tall Android phone.
- At least one iOS safe-area/keyboard review where available.
- Default and enlarged system text; reduced motion.
- Home: empty account, individual snippet, actual qualified connection, loading/error.
- Notes: tile/list, short/long content, capped varying heights, real media filters, long collection/pagination.
- Search: focused keyboard, live results, empty query, no results, failure, rapid typing and return navigation.
- Editor: text-only, media-only, 1/2/3+ images, multiple audio, interleaved additions grouped correctly after save/reopen.
- Bursts: locked/unlocked/exhausted, swipes, cancellation, tap/return, Forget/Undo, source edits, actual tray entry.
- Settings: working destinations, inactive rows, sign-out, retained restoration access.

Use synthetic/disposable fixture data where possible. Do not fill a real account with test notes, force paid analysis, or change live eligibility/cooldown timestamps merely to obtain a screenshot. Report unavailable native checks accurately.

### Git and delivery

Follow AGENTS.md: after an implementation is confirmed and relevant checks pass, create a clear commit and push to `main` on the connected repository, without force-pushing or overwriting remote work. Check status/diffs, stage only task-owned files, and preserve unrelated changes. Keep credentials/local environment files out of commits. If remote work has advanced, integrate safely; do not overwrite it. If an operation is blocked, report the blocker instead of claiming success. A planning-only document is not evidence that implementation has been confirmed.

After each implemented stage, report: the screen changed, the visual match achieved, reused behavior, checks performed, and any actual unresolved integration. Keep an implementation checklist in this plan or a linked short progress note so another Codex session can resume without reconstructing the interview.

## 20. Final acceptance checklist

- [x] Board and supplied assets actually inspected before implementation.
- [x] New live screens follow the board rather than the old Still Notes direction.
- [x] Warm lightly textured paper and neutral pencil palette are consistent.
- [ ] Virgil is used throughout app-authored UI; native/glyph fallback limitations handled honestly.
- [x] Agreed margins, card padding, gaps, and type scale are centralized.
- [x] Supplied icons are bundled, optimized, and centrally mapped; placeholders are tracked.
- [x] Home → Notes → Bursts stays icon-only with active dark/heavier icon and drawn underline.
- [ ] Home and primary Bursts fit without page scrolling; essential controls remain visible.
- [x] Home state depends on actual content, with no fabricated snippets/connections.
- [x] Home field and Notes share ordinary search; Twin remains a distinct action.
- [x] Notes defaults to bounded variable-height tiles and remembers list preference.
- [x] Image/Text/Audio plus menu matches the compact reference.
- [x] Editor renders text → all audio → two-column images, preserving order within type.
- [x] Single/odd images never expand to full width.
- [ ] Existing Bursts, tray, note saving, privacy, capture, and connection logic remains intact.
- [x] Unfinished settings and unavailable integrations are visibly inactive, not fake working features.
- [ ] Rich/quick motion works and reduced-motion/accessibility alternatives remain usable.
- [x] Unnecessary UI commentary is removed without breaking essential safeguards.
- [x] Supporting routes share the visual language and working features remain accessible.
- [x] Required lint/typecheck and relevant behavioral/native checks are reported accurately.
- [ ] Authorized implementation changes are reviewed, committed, and pushed under AGENTS.md.

The measure of success is a real working Twinkle app that closely resembles the supplied sketch in every main screen, feels personal and calm, and retains the dependable behavior already built.
