# Optional Pencil appearance

Implemented December 2–3, 2026 from the approved [appearance plan](TWINKLE-PENCIL-APPEARANCE-PLAN.md). Available checks pass. The user confirmed that the updated Android build works well on December 3, 2026; detailed device-testing limits remain recorded below.

## Using the appearance

Open **Settings → Appearance → Pencil (preview)**. Changes apply immediately; **Current** restores the existing presentation. Current remains the default for an account without a saved choice.

The choice is stored per account on this installation, using the existing storage adapter: SecureStore on native, per-tab session storage in the web development app. Native choices survive restarts. Appearance does not sync between devices. Invalid, unavailable, or stalled preference reads fall back to Current; a read is bounded to two seconds so it cannot indefinitely block notes. Writes are serialized per account, and a failed write does not poison a later choice. Settings reports an actual persistence failure rather than claiming the choice was saved.

The provider changes presentation context without a mode-dependent navigator/provider key. Authentication, note drafts, list state, Bursts actions, consent and processing hooks retain their existing owners. No note content, creation dates, capture records, AI consent, flashback rules, notification registration or selection algorithms are changed by choosing an appearance.

## Presentation changes

- White paper, dark pencil strokes, larger rounded silhouettes, source illustrations and mixed reference typography.
- Excalifont for handwriting, Lilita One for note/tray titles, and Nunito for the selected Bursts heading/metadata roles. All fonts and license notices are bundled. Nunito is bundled as a static Regular instance for native compatibility.
- Two stable, seeded vector passes around complete measured outlines, including their vertical edges. Paths are memoized by bounds/radius and are not regenerated during swipe animation. Current retains the original raster outlines and texture.
- Home keeps its actual welcome/snippet/connection states with a rounded card and compact outlined actions. On compact displays or enlarged text, the capture area can scroll rather than compressing text or hiding controls. The card's text budget accounts for its actual font, insets and measured action height.
- Notes retains real masonry, paging, filters, list mode, long-press selection and bulk deletion. Pencil uses stronger titles, compact filter drawings, rounded tiles and a selection strip. Untitled notes remain untitled; dates and recovery commentary remain absent. Recording indicators remain plain microphone icons.
- The editor keeps separate title/body fields and autosave. Pencil places photo/audio in a compact pill, retains details/context through the real options action, and keeps actual photos side by side. Original photos, removal, real recording progress, and optional extraction still use their existing components.
- Bursts keeps a fixed readable front paper and actual validated upcoming cards. Pencil fans the rear layers and de-rotates the next card during a completed swipe. Locked/exhausted states reuse the rounded paper silhouette. No new deck generation or AI requests are introduced.
- Reading Tray uses strong titles, concise previews and pencil row dividers. It retains its existing source links, holds and clear behavior.
- Settings, supported secondary screens and shared sheets consume runtime theme styles. Editor/search/settings footer navigation uses the existing Expo Router actions; editor departure still goes through its existing save/leave protection.

Current's pre-existing local font/spacing adjustments were preserved. A comparison of **20 style factories** against the captured working baseline found no changed Current values (new explicit zero defaults were treated as their equivalent omitted defaults). The Appearance entry is the intended new control in Current.

## Reference decisions

All fifteen supplied screenshots were inspected. The editable drawings confirmed the font-family mappings and drawing settings. Images outside the drawn app viewport—device frames, captions, annotation arrows, Android system controls and the drawn keyboard—are not reproduced as app content.

Functional adaptations remain intentional:

- Bursts still unlocks permanently at **50 distinct readable notes**, not the illustration's 25.
- Keep wandering appears only when existing round rules allow continuation. Genuine exhaustion retains Finish/normal navigation instead of breaking cooldowns.
- Photos and player progress are real private media, not crossed-image placeholders or invented sample waveforms. Existing removal/options controls remain accessible.
- Twin, unsupported integrations and other unfinished settings remain visibly unavailable. Pencil's empty search field can show an inactive voice-search icon; it requests no microphone permission and is replaced by the existing clear control while typing.
- No pinning, voice search, chat, subscription facts, legal links, dark mode, backend theme service or roadmap feature was added.

This is a responsive translation of the drawings. It does not claim identical raster pixels at every phone size, system font scale, or platform keyboard configuration.

## Storage, dependency and build changes

`react-native-svg` **15.16.0** was installed with the Expo SDK-compatible installer. It is the only new application rendering dependency. No database migration, RLS change, Edge Function, scheduled job or environment variable is required.

Implementation points:

- `src/components/design/appearance.tsx`: account-aware presentation provider and bounded, cached style variants.
- `src/lib/appearance-preference.ts`: validation, account keys, ordered writes and bounded reads.
- `src/lib/pencil-path.ts`: deterministic, size-aware pencil contours.
- Shared design primitives/chrome and real routed screens now use theme hooks instead of captured module-level palette values.
- `assets/pencil/`: original supplied Scan/Speak/Write artwork, preserving white paper independently of Current's warm versions.
- `assets/sketch/fonts/`: native fonts and their separate license notices. The existing Excalifont file is retained; no font is fetched from a provider during ordinary installed use.

Official references checked: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/), [Expo documentation index](https://docs.expo.dev/llms.txt), [SDK 58 SVG](https://docs.expo.dev/versions/v58.0.0/sdk/svg/), [SDK 58 Font](https://docs.expo.dev/versions/v58.0.0/sdk/font/), [React Native 0.88 Image](https://reactnative.dev/docs/image), and [Excalidraw's font mapping](https://github.com/excalidraw/excalidraw/blob/master/packages/common/src/constants.ts). Font files/licenses come from the official Excalidraw and Google Fonts sources. No Expo/RN SDK upgrade was performed.

## Verification performed

| Check | Result |
| --- | --- |
| Lint | Passed, no warnings |
| TypeScript | Passed |
| Automated suite | 199 tests: 194 passed, 5 existing opt-in/live suites skipped, 0 failures |
| Added coverage | Preference defaults/corruption, account isolation, ordered writes/failure recovery, stalled reads, stable bounded drawing paths |
| Current style baseline | 20 factories compared; no changed values |
| Android and iOS Hermes exports | Both passed, including new renderer and bundled fonts |
| Android development build | Completed successfully; not installed by the agent |
| Database rollback checks | `note_collection_security`, `autosave_bulk_lifecycle`, `bursts_previews`, `bursts_lifecycle` passed |
| Cross-owner live checks | Another disposable owner could not read the test note/capture or download its private source |
| Expo Doctor | 19/20 checks; existing SDK package-version recommendations remain. SVG passes compatibility resolution |
| Dependency audit comparison | Same 15 findings before/after: 10 moderate, 4 high, 1 critical. Existing CLI/transitive advisories were not changed in this presentation task |

Browser review used the real routed application, authenticated APIs and isolated synthetic accounts at **390×844** and **320×568**. It covered:

- Switching Current/Pencil without advancing the active Burst, correct radio accessibility state, account-default isolation, and restoration after reload.
- Empty Home, real literal-thought Home, grid/list, selection of two notes, delete confirmation/cancellation, the in-place rotating capture menu, empty-query search and real keyword results.
- A mixed-media note with two privately stored photos and an actual five-second audio fixture: side-by-side layout, full-photo access, successful player start and progress to the end.
- Creating an untitled one-letter note and immediately navigating away through the new footer. Supabase confirmed it saved; zero empty notes were present.
- Six-note locked Bursts; fifty readable notes unlocking with AI off; a real right swipe saving its specific excerpt to the tray; preloaded next-card handoff; Current/Pencil reversal preserving the current note; fixed compact card reading; source deletion invalidation; genuine exhaustion after the collection fell to zero while unlock remained earned.
- Settings, disabled rows and sign-out. A clean reload produced no new runtime errors. Development-time intermediate compile/attribute issues were fixed before final checks.

The 52-note first collection, six-note second collection, three private files and both disposable users were removed; cleanup verified zero remaining fixture users, notes or files. Capture AI attempts were zero, consent stayed off for these accounts, and no live model evaluation or paid provider call was needed. Real-account notes were not populated or processed.

Review captures contain synthetic data only and are stored under [appearance-review](appearance-review/). Some UI branches share the same presenter: a new qualified Home connection was not generated through a live model in this review. No native keyboard or camera was simulated by drawing a mock control.

## Screenshot review checklist

| Supplied reference | Review outcome |
| --- | --- |
| Home first use | Real empty state reviewed; reference paper/card/capture/search composition applied |
| Home after first note | Real literal-thought presenter reviewed |
| Home regular/connection | Same rounded presenter and real connection action retained; no new paid connection generated |
| Notes tiles | Real six-note grid plus paged larger collection reviewed |
| Notes list | Real content rows and dividers reviewed |
| Notes selection | Two-note selection, confirmation and cancel reviewed |
| Search without results | Empty-query layout reviewed; real OS keyboard remains a native-device check |
| Search with results | Live keyword results rendered with actual note links |
| Notes plus expanded | In-place plus/X and three actual capture actions reviewed |
| Editor | Real text, two private photos and actual audio fixture reviewed |
| Bursts first use | Six of fifty readable notes, correctly locked |
| Bursts regular | Actual preloaded stack/swipe/tray behavior reviewed |
| Bursts empty | Actual exhausted state; earned unlock retained after deletion |
| Reading Tray | Saved specific excerpt rendered; existing lifecycle/security suite also passed |
| Settings | Both choices, unavailable controls, persistence and account isolation reviewed |

## Android review

1. Save any draft. Install/update the [development build](https://expo.dev/accounts/chisom-okonkwo/projects/twinkle_v1/builds/6346279b-10ab-4672-b5bd-b253f07635d7). No uninstall is needed. The updated native build supplies SVG; the development connection supplies the latest app code.
2. Connect the installed development app to `https://c-chisomokonkwo-4k1zd1-mx7rguggfnkbueet.on.expo.app` while the development server is running. The tunnel status was checked successfully. Use the development app rather than assuming an older installed native binary contains the renderer.
3. Open Settings → Appearance → Pencil (preview). Check Home, Notes tiles/list, filters, search, long-press selection/cancel and the rotating plus menu.
4. Create a short note and immediately go Back or use the footer. Reopen it. Add photos/audio to a disposable note, play/open them, and check the options/context access.
5. In Bursts, slowly drag/cancel, swipe, tap/read/return, visit the tray, and check that text is already present in the next card. Existing unlock/cooldown rules still determine availability.
6. Switch back to Current, then select Pencil and restart. Confirm the choice is remembered. Check enlarged system text, reduced motion and TalkBack.

Not physically verified in this turn: native Android touch timing/gesture cancellation, TalkBack/VoiceOver, system font scaling, keyboard/safe-area behavior, camera/microphone permission prompts, real-device recording interruptions, and iOS hardware rendering. Browser pointer playback/gestures and Hermes exports do not establish those behaviors. No APK was installed or emulator restarted. Cross-device appearance synchronization is intentionally absent; existing application-data ownership and Bursts synchronization remain in use.

## Commit workflow

The user confirmed the updated app works well on December 3, 2026, authorizing the verified implementation's commit and push to `main` under `AGENTS.md`. Unrelated `.codex-sites/`, `overview.png`, private environments and credentials are excluded. No `PROGRESS.md` exists; this document and the existing implementation record track completion.

### Development-build recovery — December 3, 2026

The user reported an Android missing-view-manager / SurfaceMountingManager failure after opening Pencil before the new build finished, and confirmed the earlier APK was still installed. That binary cannot supply the new native SVG views; JavaScript reloads cannot add them. The completed build above is the required update. Install it over the existing app, fully close/reopen Twinkle, then use the current development URL rather than the cached old connection. Do not uninstall or clear app data as a first step. The user subsequently confirmed the app works well after receiving these recovery steps. This is user-reported Android confirmation; the agent did not install the APK or independently observe the device.

The old development tunnel had also exited with a WebSocket 409 response. A new server was started; its public status endpoint reports `packager-status:running`, and its Android manifest identifies `twinkle_v1`, SDK 58, with a launch bundle. No app-code, native-config, dependency or user-data change was needed for this recovery. Lint and TypeScript pass.
