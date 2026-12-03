# Twinkle — optional Pencil appearance

Status: approved on December 2, 2026. Implementation and available checks are complete. The user confirmed the updated Android app works well on December 3, 2026; the approved changes follow the repository commit/push workflow. See [PENCIL-APPEARANCE.md](PENCIL-APPEARANCE.md) for the implementation record.

## 1. Assignment and source of truth

Add a second appearance selectable from **Settings → Appearance**, preserving the current appearance and all working functionality. Provisional choice names: **Current** and **Pencil (preview)**. Current remains the default. Switching back must restore the present UI, not a historical design from an earlier commit.

The user-supplied screenshots are the visual target for Pencil:

`/Users/dream/Desktop/projects/Excalidraw/Twinkle/screens`

All fifteen PNGs were inspected during planning. Use the individual references below before editing each screen and again during verification. The adjacent editable drawings, including `twin-ui-120126.excalidraw` and `ui-ver2.excalidraw`, help recover typography and drawing parameters; match their elements against the particular screenshot before borrowing geometry. These files contain different sets of states and are not interchangeable versions of every screenshot.

Reference precedence:

1. Current user instructions and established functional/privacy rules.
2. These screenshots for the new appearance's composition, shapes, typography, and visual hierarchy.
3. Corresponding editable Excalidraw elements for exact drawing/font details.
4. `AGENTS.md`, the V1 and Phase 2 product references, and current feature documentation for architecture and behavior.

Read `Twinkle V1 — Product & Technical Reference.md`, `Twinkle — Phase 2 Functional Requirements Specification.md`, `docs/TWINKLE-SKETCH-UI-PLAN.md`, `docs/SKETCH-UI-IMPLEMENTATION.md`, and the relevant Bursts, Home discovery, search, media, capture, and UX-correction guides. No separate Scenario Spec was found. The old makeover plan's single-theme/Virgil-only decisions do not override this newly requested, optional screenshot-based appearance.

This is presentation work, not permission to build unfinished roadmap features. No note-schema, AI-selection, import, notification, consent, or backend changes are expected.

## 2. What needs to change visually

### Pencil outlines and rounded shapes

The current shared outline reuses raster corners and stretches horizontal edge strips; its vertical edges are straight solid views. Increasing its border radius alone will not reproduce the drawings.

Pencil needs a continuous, gently irregular outline around the entire shape, including vertical edges. Preserve the reference's overlapping pencil strokes, rounded joins, generous corners, and small asymmetries. Home cards, note tiles, settings groups, small controls, and Burst papers have different silhouettes; do not apply one generic perfect rounded rectangle everywhere. Strokes must remain stable while scrolling, typing, or swiping.

### Surface and typography

The supplied drawings have a white canvas and predominantly dark ink, substantially less warm/visibly textured than the current appearance. Begin Pencil with white/near-white paper and very restrained or absent texture; calibrate against the screenshots rather than carrying across the existing grain opacity.

The editable drawings use multiple font families. Excalidraw's official font mapping identifies family 5 as **Excalifont**, 6 as **Nunito**, and 7 as **Lilita One**. Matching elements use Excalifont for handwriting, Lilita One for heavy note-card/list titles, and Nunito for some Bursts headings and subordinate labels. Family 8 also occurs in the board; do not load it unless a matched, visible app element needs it. Confirm each role against its screenshot, bundle the genuine mobile-compatible font files and licenses, and preserve appropriate Unicode/emoji fallback. Do not simulate these differences by making every handwritten label bold.

Current has uncommitted font/spacing adjustments in the workspace. Freeze the actual working appearance before implementation and preserve those adjustments. Do not reset it to the earlier committed Virgil theme.

### Composition and depth

- Home: quiet greeting, large welcoming rounded card, illustrated Scan/Speak/Write row, compact search, icon-only navigation.
- Notes: tightly composed two-column masonry, rounded irregular tiles, stronger title/body contrast; list mode uses rows and pencil dividers.
- Editor: separate title/body, understated media dividers, slim real audio player, photos in rows of two.
- Bursts: an upright readable front card and noticeably angled papers visible behind it, with a generous rounded silhouette. The stack should visibly rise into place during a swipe.

## 3. Screenshot-by-screenshot implementation map

All filenames below are relative to the screenshot directory above. Screenshot captions outside the phone, arrows, device frames, and Android system-navigation drawings are not application UI.

| Reference | Apply to the real application | Behavior to preserve / adaptation |
| --- | --- | --- |
| `home-tab-first-time.png` | Header/profile, greeting, rounded welcome card, understated import link, illustrated capture row, search and bottom tabs. | Use the real empty-collection state and existing import/capture/search routes. Twin remains clearly unavailable. |
| `home-tab-after-first-note.png` | Same geometry with a readable literal thought and small outlined Open thought control. | Retain actual snippet selection, source validity, and original-note navigation. |
| `home-tab-regular.png` | Compact personalized connection text inside the same card; outlined Explore Connection control. | Keep Home discovery separate from Bursts and reuse existing live connection/fallback logic. No static sample connection or restored recent-notes section. |
| `notes-tab-tile-view.png` | Search/profile header, compact filter row, small view control, rounded masonry tiles, heavy titles/handwritten previews, floating plus. | Keep continuous infinite paging, confirmed-note data, untitled cards without invented titles, no tile dates, transparent mic-only indicators, current filters and truthful loading. |
| `notes-tab-list-view.png` | Plain title/preview rows with hand-drawn dividers rather than boxed cards. | Same notes, filters, ordering, paging, selection, and tile/list preference. |
| `notes-tab-tiles-select-view.png` | Compact top strip with close, selected count and delete; selected outlines use the reference treatment. | Preserve long-press multi-selection and confirmed bulk deletion. The illustrated pin is not permission to implement pinning; do not present a working pin action. |
| `notes-tab-search-view-without-results.png` | Circular back, compact search field and divider, focused-input spacing. | Use the actual OS keyboard and existing search/loading/empty states, not the drawn Keyboard placeholder. Search microphone functionality is unavailable; do not silently repurpose audio capture into voice search. |
| `notes-tab-search-view-with-results.png` | Same header with the matching tile treatment for real results. | Preserve debounce, relevance, query restoration, keyboard avoidance, scrolling and original-note links. |
| `notes-tab-plus-icon-tapped.png` | Anchored outlined X and Image/Text/Audio options rising immediately above it. | Keep the existing in-place plus rotation, outside/Back dismissal, reduced motion, and duplicate-navigation guards. Actual notes remain behind the menu; the sketch's blank background is not a new screen. |
| `notes-edit-page.png` | Circular back, separate handwritten title and pencil divider, natural body, slim audio rows, two-column photo layout, compact lower media controls. | Preserve autosave, private original media, actual playback/progress, optional extraction/review, removal/Undo, source/context access and genuine errors. No check-to-save, routine Saving label, recovery banners or manual Retry saving button. |
| `bursts-tab-first-time.png` | Bookmark/profile header, separator, visibly fanned rounded papers, centered locked-state copy and progress. | The actual unlock threshold is **50 distinct readable notes**, permanently earned. The screenshot's 25 is illustrative and must not change the rule. |
| `bursts-tab-regular.png` | Clean rounded-sans heading, fanned papers, quiet reliable date/source line, dominant literal excerpt, secondary title, outlined Forget. | Preserve real preloaded next cards, fixed front-card dimensions, full-note tap, accessibility actions, tray holds, cooldowns, Undo, and round history. No visible Pass/Revisit button row. |
| `bursts-tab-empty-screen.png` | Matching paper silhouette, short centered pause/exhaustion state. | Show Keep wandering only at the existing continuable round pause. Genuine exhaustion must not bypass cooldowns or manufacture cards. Decorative empty paper backs contain no fake note content. |
| `reading-tray.png` | Circular back, handwritten heading, strong entry titles and subtle excerpts separated by pencil rules. | Real saved excerpts remain until explicitly cleared; tapping does not clear them, and clearing never deletes a source note. Retain changed-source treatment and Undo. |
| `settings.png` | Centered heading, circular close, large rounded Personalize/Account/Useful groups, pencil row dividers and chevrons. | Activate Appearance; retain working consent, notifications, import, account, tray/hidden-note access and sign-out. Unsupported rows remain visibly inactive. Use actual app version; do not invent a subscription or legal links. |

For working screens without a screenshot—import/review/results, context/source details, themes, comparisons/reflections, connection detail, flashback preferences, hidden Bursts, sign-in, and error/loading sheets—apply Pencil's shared typography, surfaces, controls and spacing. Preserve their layout and interactions unless a small visual adjustment is needed for fit. Do not invent extra explanatory copy or new screens to fill reference gaps.

## 4. Measurement and comparison procedure

Do not use raw PNG dimensions as phone layout sizes: the exports include different margins, captions and device frames. Their native dimensions range from 374×1014 to 526×718, and several represent the same phone at different scales.

Before each screen stage:

1. Open the specific PNG at native resolution and locate the app viewport inside the drawn device.
2. Record normalized anchors: content margins, header baseline, card bounds, inner text insets, column gap, corner shape, divider placement, bottom-navigation height, and icon artwork bounds.
3. Compare matching elements in the editable drawing for font, stroke width, roughness, roundness and rotations. Common rectangle settings are stroke width 2, roughness 1, roundness type 3, but individual controls differ. Those scene units are not final device pixels.
4. Build a reference-size capture using synthetic content with similar line lengths. Compare an app-area crop/overlay, then verify compact/tall phones and enlarged text. Keep text upright and respect safe areas.
5. Record remaining differences before moving to the next screen; do not accept a generic handwritten approximation as a match.

Initial visual anchors from the screenshots: Home's main card nearly spans the content area; Notes uses two near-equal columns with a narrow gap; tile corners are substantially rounder than the small controls; the Burst front card occupies roughly three-quarters of the inner screen width, with paper edges extending visibly beyond it. These are calibration cues, not substitute pixel specifications. Derive final values from the cropped reference and actual text metrics during the foundation stage.

Reference manifest for repeatable comparison (SHA-256 prefixes):

| File | Pixels | SHA-256 prefix |
| --- | --- | --- |
| home-tab-first-time.png | 526×718 | 8b3e6fb834e3 |
| home-tab-after-first-note.png | 408×716 | 14608bc98828 |
| home-tab-regular.png | 420×700 | b0bf6acb9fb9 |
| notes-tab-tile-view.png | 394×710 | 5b7d95a008fa |
| notes-tab-list-view.png | 448×710 | efaf9378533b |
| notes-tab-tiles-select-view.png | 410×710 | f08c285be067 |
| notes-tab-search-view-without-results.png | 402×692 | 297280c0eb59 |
| notes-tab-search-view-with-results.png | 406×722 | dde4a772010f |
| notes-tab-plus-icon-tapped.png | 404×734 | 1975fb098091 |
| notes-edit-page.png | 432×732 | 8663ef661b0c |
| bursts-tab-first-time.png | 422×724 | e1db64f5ba6e |
| bursts-tab-regular.png | 400×704 | 6c59de5c294a |
| bursts-tab-empty-screen.png | 514×760 | 8ec1f07491ee |
| reading-tray.png | 412×712 | 62ae16e53171 |
| settings.png | 374×1014 | 24f2c06d273b |

Keep implementation reference crops and comparison captures under documentation, not bundled as pretend app screens. Copy approved assets into the project; the running app must not depend on this machine's Desktop or Downloads folders.

## 5. Smallest maintainable architecture

### One app, two presentation choices

- Add one appearance provider with `current` and `pencil` variants, plus a small Settings appearance sheet with accessible single-choice rows. Apply immediately, remain in Settings, and allow reversal with one selection.
- Default to Current when no choice exists. Persist the small preference per signed-in account on this installation through the existing storage abstraction. Native persistence survives restarts; the current web adapter is per-tab session storage. Cross-device appearance sync and dark mode are outside this change.
- Handle corrupt/unavailable preference storage safely using Current, without blocking note access. Avoid a flash of the wrong signed-in appearance during preference restoration. Signed-out UI defaults to Current; do not leak one account's preference into another.
- Place the presentation provider around the shared routed interface, without mode-dependent navigator keys or remounting authentication/capture providers. A visual toggle must not discard drafts, restart playback, reset scroll/filter/selection state, advance Bursts, or trigger data writes/AI work beyond saving this preference.
- Existing module-level `StyleSheet.create` values cannot respond merely by mutating exported colors. Introduce a theme hook and memoized style factories/semantic variants, migrating shared primitives and screen styles deliberately. Keep data hooks and event handlers intact. Audit navigator scene colors, sheets, overlays, status bar and tab chrome as well as visible components.
- Preserve the current renderer/assets/metrics as the Current variant. Avoid parallel copies of entire screens or duplicated business logic.

### Faithful drawing primitives

Use size-aware vector pencil outlines for Pencil, with stable seeded paths and a small family of reference-matched shapes. Prefer reusable precomputed/source-derived paths and a bounded shape generator; do not ship the full Excalidraw editor or introduce a general drawing framework.

Recommend `react-native-svg` as the single focused rendering addition. It is documented for the installed Expo SDK 58 and supports native/web vector paths. After approval, install through `npx expo install react-native-svg` and verify the resolved version. This replaces stretched/straight decorative edges in Pencil without replacing React Native components or adding a backend. Keep Current's drawing intact.

- Generate/cache paths when bounds or appearance change, never per animation frame or ordinary render. Keep strokes consistent at different heights; avoid uniformly stretching a complete raster card.
- Use overlapping rounded strokes and controlled irregularity matching the board; no random shaking, arbitrary distressing, heavy shadows or thick perfect black borders.
- Keep decorative drawing outside accessibility and touch handling. Real controls retain generous native hit areas, readable contrast, focus/pressed/disabled states, and stable text insets.
- Reuse the supplied icon/capture artwork after checking transparency and whitespace. Export exact additional artwork only when needed from the matching drawing. Do not substitute a new unrelated icon pack.
- Bundle verified font assets/licenses; load the small required font set once through the existing startup integration. Font failure must leave controls usable.

The installed custom development app may need a new build for a newly added native renderer. Verify this explicitly; provide a build link when required rather than assuming a reload works or installing an APK on the user's behalf.

### Bursts stack without a new engine

Extend the presentation of the existing `burst-swipe.tsx` layers only. Pencil supplies calibrated rear-card rotations, lateral offsets, corner shapes and depth; Current keeps its transforms. Use the actual already validated upcoming cards. As the front card moves, the next paper rises/de-rotates into its place, with the following layer behind it. Keep the front reading surface upright at rest.

Retain the existing optimistic visual handoff and authoritative action acknowledgement, duplicate-action guard, source validation and error retry. Back layers never receive taps or duplicate accessibility focus. Respect reduced motion; do not regenerate pencil paths during gestures. Reserve space for the fan so edges and hit targets are not clipped. At large text sizes, preserve the established readable/scrollable card behavior rather than shrinking the font.

### Existing route compatibility

Keep Expo Router routes and deep links. The sketches show bottom navigation on some screens currently outside the tab navigator, including editor/tray. Match the footer visually through shared chrome where applicable, without reparenting routes, mounting a second navigator, or bypassing the editor's existing leave/autosave/media guards. All footer navigation must use the same guarded route behavior as Back. If a safe exact placement conflicts with keyboard/compact-screen space, retain readable content and document the measured adaptation.

## 6. Implementation sequence and stage gates

Proceed through these stages only after the user approves this plan. Complete the visual and relevant functional check for each stage before moving on; no routine approval stop between screens is needed once implementation is authorized.

### Stage 0 — preserve the baseline

Record the current working tree and separate existing local changes from this implementation. Capture Current's Home, Notes grid/list/search/menu, editor/media, Bursts, tray and Settings at repeatable viewport sizes. Record the current check results. Preserve reference files/manifest and create a short comparison checklist for all fifteen views. Do not overwrite unrelated changes.

### Stage 1 — switchable foundation and visual proof

Implement appearance state, restoration/persistence and Settings selector, then responsive semantic tokens and runtime-aware shared primitives/chrome. Calibrate one Home card, one variable-height note tile and one fanned Burst stack against the exact screenshots before converting the rest. Confirm font identities, stroke/radius behavior at multiple sizes, and icon treatment. Check immediate reversal to Current and that toggling does not remount working flows.

Gate: the primitive examples closely match the reference; Current's baseline is unchanged; both choices persist/restore correctly. No broad screen restyling until this passes.

### Stage 2 — Home

Apply all three Home references to existing empty/snippet/connection states. Match greeting, card silhouette/insets, capture art, search, profile and tab alignment. Preserve real state selection, original-note links and unavailable controls. Check compact-screen fit and large text.

### Stage 3 — Notes and search

Apply all six Notes/search/menu references, including heavy title typography and list dividers. Keep masonry continuous and measured after font/appearance changes, infinite paging, correct cached filter transitions, long-press selection and bulk delete. Do not reintroduce recovery commentary, tile dates or generated titles. Verify menu rotation/rise without a screen swap and actual keyboard/search behavior.

### Stage 4 — editor and attachments

Match the editor reference using real title/body inputs, recording controls and private photos. Keep photos in two-column rows, real audio progress and transparent mic-only tile indicators. Recheck one-letter/title-only/media-only autosave, immediate Back, empty-new-note disposal, reopen, extraction review, private-source access and attachment ordering/removal. Maintain existing metadata/source/context/reflection access through secondary UI without expanding the reference into a cluttered form.

### Stage 5 — Bursts and Reading Tray

Match locked, active and pause/exhaustion screenshots plus tray. Calibrate visible fan angles/offsets against the drawings, then test real swipes and staged handoff. Preserve current card on note-open/return, cancel/Undo/Forget/restoration, active tray holds, cooldowns, 50-note permanent unlock, continuation rules and source invalidation. Use synthetic collections, not real-account AI processing to fill a deck.

### Stage 6 — Settings and secondary screens

Finish Settings against its screenshot, including the small working Appearance selector. Apply the shared appearance to existing sheets and supported secondary screens, keeping their behavior and unavailable states honest. Audit every route for leftover static palette/font references or an unintended mixture of appearances. Keep layout/navigation changes limited to those required by the supplied visual design.

### Stage 7 — complete verification and review

Compare all fifteen target states at matching app-area proportions. Repeat the baseline comparisons in Current; only the new Appearance entry should differ there. Verify actual state continuity while switching modes, not just fresh mounts. Record deviations with captures and reasons. Run required checks, offer practical Android review, and document native behaviors that could not be tested. After implementation is confirmed and checks pass, follow `AGENTS.md`: clear commit, push to `main`, no private/local environment files, no force push.

## 7. Verification requirements

- **Every stage:** inspect its screenshot reference, capture the real implementation with comparable synthetic text/media, check both appearances and relevant existing behavior. Match at a reference viewport and adapt intentionally to real device dimensions; do not promise identical pixel layouts at every aspect ratio.
- **Automated checks:** `npm run lint`, `npm run typecheck`, `npm test`; focused tests for preference defaults/restoration/account isolation, theme application without state resets, stable shape generation, and existing media/card/gesture behavior where meaningful. Run Android bundle export; add iOS export where available. Run Expo Doctor and compatibility checks after adding the renderer, documenting unrelated existing findings rather than upgrading the SDK opportunistically.
- **Layout:** compact and tall phones, portrait safe areas, enlarged system text, multiline/untitled/short/long notes, varying card heights, 1/2/3 photos, audio and imported checklists. Text remains readable; no reduced font sizing just to mimic a screenshot. Controls retain adequate touch targets and contrast.
- **Continuity:** change appearance with a draft, a scrolled/filtered collection, selected notes, an active Burst, and media mounted. No lost content, unnecessary route remount, new request storm or changed business decision. Cross-account preference isolation and restart restoration work.
- **Functional regression:** real save/open/delete/search/filter/paging, photo/audio capture and playback, import review/duplicates, Home connection/original links, context/source controls, themes/reflections, Bursts/tray/hidden restoration, preferences, notification navigation and sign-out. Appearance must not affect AI consent or private storage.
- **Native Android:** keyboard and Back behavior, gesture tap/drag/cancel/rapid input, fanned-card animation without blank text, TalkBack/accessibility actions, reduced motion and media permissions/playback. Browser captures and pure tests must not be reported as physical-device verification. Maintain iOS-compatible layout/APIs.
- **Performance:** measured list heights settle without masonry gaps after switching; vector paths are cached and do not run during swipes; no avoidable per-card expensive work, flashing theme restoration, duplicate subscriptions or tab-transition regressions.

No backend security-policy changes are planned. Existing authenticated data access and private-media behavior remain in use; rerun relevant existing security checks if implementation unexpectedly touches data code, rather than introducing unrelated database work.

## 8. Documentation, limitations and approval boundary

Update `docs/SKETCH-UI-IMPLEMENTATION.md` (and `PROGRESS.md` if present at implementation time) with the two appearance choices, actual asset/font sources and licenses, dependency/build requirements, reference comparisons, tests performed and remaining device checks. Preserve this plan as the approved visual checklist.

Known planning limits: screenshots are static designs, not specifications for every responsive dimension or motion curve; Appearance itself has no supplied screenshot; unsupported feature icons do not establish implemented functionality; current web preference storage is session-scoped. Proposed choices here resolve those gaps conservatively without new product features.

Official sources checked during planning:

- [Expo SDK 58 reference](https://docs.expo.dev/versions/v58.0.0/) and [documentation index](https://docs.expo.dev/llms.txt).
- [SDK 58 vector renderer documentation](https://docs.expo.dev/versions/v58.0.0/sdk/svg/).
- [Excalidraw font-family mapping](https://github.com/excalidraw/excalidraw/blob/master/packages/common/src/constants.ts).

Planning has not changed application code, installed dependencies, generated a build, migrated data, or exercised new UI behavior. Wait for the user's approval before Stage 0 implementation work.

Planning-time baseline: `npm run lint` and `npm run typecheck` passed on December 2, 2026. No new UI, runtime tests or native-device behavior were evaluated in this planning turn.
