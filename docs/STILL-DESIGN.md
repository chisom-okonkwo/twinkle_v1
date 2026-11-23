# Still Notes design applied to Twinkle

The November 9, 2026 update uses the user-supplied **Still Notes App** Figma Make export as its visual reference. It continues the existing makeover; the real application keeps the Twinkle name and Expo Router/Supabase architecture. The older isolated `/preview` route still contains its own sample design.

## Screen mapping

| Still design | Twinkle behavior |
| --- | --- |
| Home | Greeting using an optional account display name, lavender feature card, original botanical artwork and recent-note rows. The feature card reads existing saved themes; its label, description and distinct-note count come from the existing theme snapshot. Without a supported theme it shows a neutral invitation, not a manufactured insight. Opening it leads to existing themes or discovery. Home does not start AI analysis. |
| Notes | Separate `/notes` route: existing paged private collection, media filters, inline search, grid/list, private photo cards, audio indicators and imported checklist previews. Existing ranked search and matching snippets are retained. |
| Serendipity | Existing discovery at `/vibe` and compatibility route `/discover`, presented with the cream card deck, original bloom, serif headings, pass/next controls and original-note links. Existing topics, retry, history, exclusions, themes and flashbacks remain available. Wording is original note content; the UI does not manufacture the prototype's creative summaries. |
| Floating dock | The pill opens/focuses existing note search. The olive + opens a capture sheet with Write a thought, Capture a moment and Say it out loud, wired to text/photo/audio capture. Bottom navigation separates Home, Notes and Serendipity. |
| Editor | Muted paper background, account avatar, separate title/body, metadata/options row, save checkmark and rounded bottom toolbar. Actual photo, recording and context controls remain available. Camera/library selection, optional extraction/transcription review, media-only notes, original attachments, unsaved changes and stale-write protection are retained. |
| Profile | Existing settings: account email, AI consent/privacy explanation, flashback frequency/device registration, imports and sign out. |

The prototype's voice search, bookmark/keep collection, pinning, manual categories, block editing, tables and drawing are not live Twinkle capabilities. Their sample actions/data are not ported as pretend controls. This update does not implement another roadmap requirement, a chat assistant, recaps or a new AI pipeline. Buttons use existing meaningful actions, for example opening a discovery instead of claiming it was bookmarked.

## Assets and dependencies

Original DM Sans/Lora weights, bloom, botanical illustration and icon geometry live in `assets/still`; font licenses and asset provenance are included there. Prototype note photography stays dynamic in Twinkle: only the authenticated user's private attached photos appear on cards. No temporary Figma asset URL is used.

`expo-font` is now an explicit SDK 58-compatible dependency (`~58.0.11`), previously present transitively through Expo. Fonts load from bundled files at runtime with `useFonts`; no native embedding plugin/configuration is required. A font-loading error falls back to rendering the app, preserving note access. The installed development build is expected to already contain ExpoFont. If a particular older client reports a missing native module, rebuild the existing development profile; do not switch to a different app architecture.

The four collection-query migrations from the preceding makeover remain unchanged and applied; see [the collection/migration guide](UI-MAKEOVER.md). This Figma adaptation adds no database tables, migrations, Edge Functions, environment variables or changes to consent. Existing authentication, notes and analysis services are reused.

## Verification

- Expo lint and TypeScript passed.
- Automated suite: **131 passed, 5 opt-in live-service tests skipped, 0 failed**. These cover note validation/ownership, capture/recovery, import, search/collection filters and the existing analysis contracts.
- Android and iOS production bundle exports passed, including bundled fonts/icons/artwork. Bundling is not physical-device verification.
- All 26 generated PNGs were checked for valid signatures, non-zero geometry and non-empty image payloads. The original illustration was visually inspected. Source SVG viewboxes/paths are preserved; callsites keep their aspect ratios.
- No new model calls, historical backfill, notification sends or real note edits were made for verification.
- User review confirmed the update works well on November 23, 2026.

Rendered screen comparison and native keyboard/safe-area/playback checks were not independently verified here. The saved local-browser permission policy blocked browser-based app review; the user subsequently confirmed the update works well. The Make connector could list source files but could not read their resources or generate Make screenshots, so the user-provided source export supplied the authoritative component/CSS/font/artwork reference.

## Android review

Save any draft before reloading. Use the installed Twinkle development app and the current URL from `npx expo start --dev-client --tunnel`; previous tunnel URLs stop working when their server stops.

1. Open Home. Confirm recent notes belong to you, titles open the correct originals, and the feature card uses a supported saved theme or the neutral invitation. Pull to refresh.
2. Switch between Home, Notes and Serendipity. Tap the floating search pill from each screen; it should focus note search. Search a title, phrase and body word; clear rapidly, switch Text/Photos/Audio and verify originals open.
3. Tap + and try all three capture choices. Save/reopen a separately titled text note; add a photo and a short recording to an existing note. Verify originals play/open and existing writing remains. Extraction/transcription stays optional and reviewed.
4. In the editor, try the save check, back with unsaved changes, metadata More, and the bottom note-details control. View/edit source/context and open reflection links. Cancel deletion once before deleting a disposable note.
5. In Serendipity try Surprise me, Pass for now, another thought, topics, original links and Themes. A missing eligible result remains a valid state; there is no artificial five-card counter or fabricated insight.
6. Open the profile, check AI consent and flashback settings, and import a supported file through the existing review/confirm/results flow. Sign out/in and confirm correct account isolation.

Use a small phone and enlarged system text where possible. The mobile layout uses the design's colors/type/spacing with readable sizes and at least 44px icon targets; the existing tablet frame stays bounded. The global search pill uses real keyword/contextual retrieval and does not promise open-ended question answering or voice search.

Commit/push to `main` follows Android confirmation and passing checks, as specified by the project's Git workflow.
