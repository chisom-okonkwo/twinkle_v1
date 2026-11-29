# Home, Notes, auto-save and Bursts corrections

Current visual presentation is documented in [Sketch UI implementation](SKETCH-UI-IMPLEMENTATION.md). The original functional behavior below remains the reference except where that makeover explicitly consolidates presentation.

Implemented November 27, 2026, following the approved focused correction plan. The V1 technical reference and Phase 2 product philosophy remain applicable. This changes existing experiences, with no additional roadmap requirement or broad visual redesign. No `PROGRESS.md` exists.

## What changed

Home no longer requests or shows the recent-note collection (“Right where you left off”), its subtitle or its recent-note cards. The “Your mind, a little clearer” and “Let’s see what’s been on your mind” captions are removed. The greeting, existing connection card and working discovery interactions remain.

Home, Notes and Bursts now use one Expo Router `(tabs)` layout with the existing custom bottom bar. Their public URLs remain `/`, `/notes` and `/vibe`; `/discover` redirects to the same Bursts tab. Note editors and other detail screens remain in the protected root stack. The shared bar uses the current design, with a short fade unless reduced motion is enabled. Visited tab state and scroll position stay mounted. Notes retains loaded pages on ordinary short tab returns; refreshes are quiet, and existing in-flight page reads can finish while another tab is active. Auth ownership changes still reset screen state.

Notes automatically requests the next existing 30-note page near the bottom. It reuses collection/search APIs, filters, result limits, virtualized rendering, request cancellation and ID deduplication. An error stops automatic retry loops; Retry resumes the failed page. Exhaustion stops requests. There is no repeated-note feed.

Press-and-hold starts selection. A normal tap still opens a note; taps during selection toggle cards. The three-dot card controls are removed. A top bar shows the count, Delete and Cancel, with accessible selection actions. Delete asks once for the selected count, then performs at most three version-checked owner deletions concurrently. Each failure is isolated, changed notes stay selected, and successful deletions retain existing attachment cleanup and cascade behavior. No unused future action buttons are introduced.

## Auto-save

The editor no longer has a save checkmark or the ordinary “Leave without saving?” dialog. Valid title/body/media snapshots save after approximately 900 ms without editing. Text remains editable during the request. Confirmed responses update the save version without replacing newer writing or moving the cursor. Media mutations briefly wait for an in-flight save, preserving the atomic attachment flow. Photo/audio review remains explicit: extracted text is appended only after Add to note.

The existing atomic `save_note_with_attachments` RPC also accepts text notes without media. A client UUID identifies the first save; the existing exact-match/idempotent server behavior acknowledges retries without another insert. One small queue serializes saves, coalesces newer snapshots and retries an uncertain payload before submitting a later edit. Explicit reload resets a failed queue. Version checks continue protecting changes/deletions from other sessions. Writes use the original account's access token, even if sign-out overlaps a pending save; tokens are never stored in recovery files.

A private per-account recovery copy is written after about 150 ms and immediately before Back/backgrounding. Native storage uses Expo FileSystem's application documents directory, temporary-file replacement and UUID filenames. It contains note/capture draft data, no privileged credentials. The web preview uses account-scoped local storage. A cloud acknowledgment only clears an exactly matching recovery copy, and never clears an unreviewed media draft or newer writing.

Back protects the latest draft, starts/continues the queued save and returns without waiting on network latency. Failures pause automatic retries and show Retry saving. Recovery entries appear in Notes only while unfinished changes exist, so an interrupted new note remains accessible. Opening a recovery copy bounds cloud verification to three seconds before using the local copy. Conflicting or deleted cloud versions are shown conservatively for review/copy rather than silently recreated or overwritten.

AI context does not start on every autosave. The editor uses the existing consent-checked analysis path after roughly three settled seconds or on leaving with a confirmed latest version. Hidden context panels no longer start analysis or repeated metadata refreshes on each autosave. Existing server-side background budgets and scheduling remain unchanged.

Existing validity rules remain: blank/title-only drafts need body text or an attachment before cloud storage. Such drafts stay recoverable on the device, with explanatory text. This is recovery, not a general offline synchronization system. App data clearing/uninstalling removes unsynced local copies; temporary unreviewed media can also become unavailable if its cache is evicted. Added source/context fields retain their own existing Save/Cancel controls, and active recording/upload/detail edits must be finished before leaving. Ordinary note writing has no save confirmation.

## Bursts reliability

The installed Supabase client returns an existing channel for the same topic, and throws if another Postgres change callback is attached after subscription. The old effect could recreate its `bursts:<owner>` binding while asynchronous removal was still finishing. `listenForBurstChanges` gives each mount a separate channel lease, registers before subscribing, ignores callbacks after disposal and catches transport setup failures. The existing polling fallback remains. View changes use a current callback reference instead of rebinding the subscription.

The old swipe reset effect depended on `disabled`: starting a save changed that prop and moved the outgoing card back to zero while awaiting the next response. Reset now follows card identity/completed action reconciliation. A completed card stays offscreen, with a small fixed-area loading indicator until the next server-confirmed card arrives. Reduced-motion handling remains immediate. Feedback remains serialized and idempotent; own-action signals do not unnecessarily start another read when the response already contains that same current card. Cross-device/source invalidations still revalidate. Known invalidation signals also prevent showing an invalid cached card on return.

No new prefetch endpoint or optimistic action queue was needed for this correction. Existing server reservations remain unchanged. Actual network latency can still produce a brief next-card loading state. Unlock, cooldowns, tray holds, exclusions, rounds, Undo and original-note ownership checks are preserved.

## Setup and verification

The usability corrections add no dependency, database schema, Edge Function, secret or environment variable, and work in the installed SDK 58 build. The subsequent microphone correction changes native permission configuration and requires a refreshed standalone development APK; see the microphone section below. Expo Router and FileSystem APIs were checked against SDK 58, and the installed Supabase channel behavior was inspected directly.

Checks:

- `npm run typecheck` and `npm run lint` pass.
- `npm test`: 168 tests, 163 passed and five existing opt-in/live tests skipped, including the save/retry/recovery/account-binding/bulk-delete/subscription and microphone checks.
- Android production bundle export passes.
- `supabase/tests/autosave_bulk_lifecycle.sql` passes on the hosted project using synthetic rolled-back fixtures: first-write retry, duplicate prevention, original creation dates, stale/newer version protection, consent, cross-user denial and confirmed-delete no-resurrection.
- Existing hosted `note_collection_security`, `notes_security`, `raw_attachments_security`, `search_security`, `bursts_security`, `bursts_lifecycle` and `home_discovery_security` suites pass.
- No evaluation of real note content or new model requests was used for these checks. Database fixtures use disabled AI consent.

Android review:

1. Open Home: check that the two captions and recent-notes section are absent, with the connection card intact.
2. Switch Home/Notes/Bursts repeatedly. Check tab state, Notes scroll position, search focus and absence of full-page loading flashes on short unchanged returns.
3. Scroll past 30 notes without a More button. Test filters and search; try an interrupted page request and Retry.
4. Hold one card, tap another and cancel. Repeat with disposable notes and confirm deletion. Normal taps outside selection should open notes.
5. Create a title/body note, immediately go Back, then reopen it. Continue typing during a save and verify the latest words remain. Try an existing imported title and a media attachment.
6. Temporarily disconnect the device, edit, go Back and open the recovery entry. Reconnect and Retry saving. Check that the note is not duplicated. Test a remote version conflict with disposable notes.
7. Swipe Bursts in both directions, open/return from an original note, visit the tray and return repeatedly. Check no subscription render error, no old-card snapback, and working Undo/cooldowns.

The user confirmed the Android emulator usability review on November 27. Relevant checks pass; unrelated local design exports remain outside these changes.

References: [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/), [Expo Router tabs](https://docs.expo.dev/router/advanced/tabs/), [SDK 58 FileSystem](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/), [React Native FlatList](https://reactnative.dev/docs/flatlist), [Supabase channel cleanup](https://supabase.com/docs/reference/javascript/removechannel).

## Microphone correction after Android review

The user confirmed the usability corrections on the Pixel 10 Pro emulator, then reported that Start recording said microphone access was off and Settings had no usable option. Native config introspection found `android.permission.RECORD_AUDIO` with `tools:node="remove"`: `expo-image-picker` had `microphonePermission: false`, which globally blocks other plugins from declaring that permission. The audio plugin's permission therefore could not survive the merged manifest.

Both plugins now use the same microphone usage description and `expo-audio.recordAudioAndroid` is explicitly true. An integration test inspects the final merged manifest, verifies exactly one unblocked RECORD_AUDIO declaration, and checks the iOS usage string. No native directories are edited.

The recorder distinguishes retryable denial from access that requires Settings. The latter provides an Open microphone settings action, identifies Expo Go when it is the host app, and explains that a standalone build must be updated if Microphone is absent from Settings. It never starts recording automatically after permission changes.

For Expo Go, reload the project and allow its microphone prompt; Android permission belongs to Expo Go. For standalone Twinkle, install the rebuilt development APK before testing. Changing app.json cannot repair the already-installed APK through a JavaScript reload. Build: [702f34b7-1610-4dd0-8c11-bdf210055982](https://expo.dev/accounts/chisom-okonkwo/projects/twinkle_v1/builds/702f34b7-1610-4dd0-8c11-bdf210055982).

The emulator was restarted with audio enabled and host microphone input available, in coordination with the user. The rebuilt APK completed successfully. The user downloaded and installed the update and confirmed that recording now works; APK installation and recording were left to the user. A temporary synthetic backend account prepared for automated UI testing was removed without being used. No real notes or flashback decisions were changed by automated taps.
