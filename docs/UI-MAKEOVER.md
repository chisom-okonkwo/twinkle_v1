# Live Twinkle makeover

The later [Still Notes design adaptation](STILL-DESIGN.md) supersedes this guide's screen names/layout: Home is now an overview, the collection is on Notes, and Vibe is labeled Serendipity. The collection backend and tests below remain applicable.

The November 7 screen direction now wraps real account notes. The separate `/preview` route remains an isolated sample; production screens never use its in-memory note provider or stock photos.

## Feature mapping

| Design area | Live functionality |
| --- | --- |
| Home / My notes | Private notes, two-column cards, list toggle, actual photo previews, recording indicators, imported checklist previews, dates, open/delete menu, loading/empty/error states and pull refresh. |
| Find a thought | Existing PostgreSQL keyword, phrase, partial-word and contextual search, debounced by 350 ms. Matching excerpts appear in cards. |
| All notes / Text / Photos / Audio | Server-side filters before pagination. A mixed photo/audio note appears in both media filters. Text contains text-only notes, including text imports. The heading count is the whole private collection. |
| Floating + | Keep a thought sheet with Text, Capture and Audio. These open the existing editor, camera flow or recording flow. |
| Editor | Optional separate title, original body, save checkmark, private inline attachments and compact real audio playback. The bottom toolbar offers Photo, Audio and More. Photo offers camera/library. Extraction/transcription remains optional and reviewed before appending. |
| More → Note details & context | Source attribution, added/generated context, related thoughts, flashback exclusion, import provenance, created/modified dates and reflection links. Hidden panels remain mounted so closing details does not discard unsaved source/context input. |
| Vibe | Existing Surprise me/topic discovery, skip/retry/round history, Themes in your notes, flashbacks and access to longitudinal reflections through themes or original notes. |
| Profile | Account email, existing AI consent and privacy explanation, flashback preferences/device registration, Import notes and sign out. |

Calendar, pinning, manual labels and rich-text/checklist authoring were sample design interactions, not completed product features. They are not presented as working live controls. Imported Markdown checklists have read-only card previews; the original Markdown remains editable text. Audio uses actual playback progress/duration, not the sample waveform. No new roadmap requirement, dependency, permission or native module was introduced.

## Data and privacy

Four applied migrations supply collection summaries and media filtering:

- `20261108031027_note_collection_media_filters.sql`: owner-scoped `read_note_collection`, a shared private search core and the compatible existing `search_notes` wrapper. Existing relevance logic is retained.
- `20261108032121_bound_note_thumbnail_metadata.sql`: resolve only a note's original/attached capture identifiers for card media.
- `20261108032404_bypass_unfiltered_media_checks.sql`: short-circuit unfiltered searches.
- `20261108032454_inline_collection_media_filters.sql`: plan media predicates inside the page query rather than calling a composite-row helper for every matching note; removes that helper.

There are no new tables, indexes, Edge Functions, credentials or environment variables. All query functions run with caller privileges and existing RLS. Anonymous execution is denied. Local migration versions match the connected project's applied history; do not rerun them on that project. New environments should apply all migrations in order.

Pages return 30 summaries plus a continuation sentinel. Search retains its existing 1,000-result cap. Only mounted photo cards request an existing signed private-source URL; original media stays in the private bucket. Notes, ownership, note saving, optimistic conflicts, attachment review, AI consent, notification navigation and backend analysis remain on their existing paths. Context resume occurs on screen focus, not on each search keystroke. No real notes were modified by database verification.

## Verification

- Expo lint and TypeScript passed.
- Local tests: **131 passed, 5 opt-in live-service tests skipped, 0 failed**. Three new tests cover collection filtering/page limits/cancellation arguments and checklist previews.
- Android and iOS production bundle exports passed. These are bundling checks, not native-device UI tests.
- Hosted rollback suites passed: `note_collection_security`, `search_security`, `note_titles_security`, `notes_security`, `raw_attachments_security`, `source_related_security`, `context_security`, `recall_security`, `discovery_security`, `keep_import_security`, `reflection_lifecycle` and `semantic_recent_view_security`.
- `search_performance.sql` passed after correcting per-row media checks: 1,000-note broad search approximately 337 ms; page 200 approximately 342 ms.
- New `note_collection_performance.sql` passed with 1,001 synthetic notes: All/Text/Photos/Audio first-page reads approximately 6/5/3/2 ms, filtered search page 200 approximately 240 ms. These are server timings on this project, not end-to-end phone latency guarantees.
- Security advisor: no new collection findings. Existing notices remain for intentionally closed private tables, three ownership-checked recall SECURITY DEFINER functions, and disabled leaked-password protection. See [closed-table notice](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), [definer review guidance](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable), and [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

The saved browser permission policy blocked local browser access, so no rendered-layout browser review was performed for the live makeover. Android review is requested; iOS keyboard, safe-area and modal sequencing still require physical-device verification. The preview guide's older screenshots/tests describe the sample design only.

## Android review

Use the installed Twinkle development app. No new APK is needed for this change. Start `npx expo start --dev-client --tunnel` and use that session's current URL; tunnel URLs expire when the server stops. Save any draft before reloading.

1. Check Home's grid/list layouts, scroll and pull refresh. Open both a text note and a photo/audio note. Cancel a card-menu deletion; delete a disposable note and confirm it disappears.
2. Search a title, a phrase, and a word late in a long note. Confirm matching excerpts and original-note navigation. Clear quickly while typing, switch filters, and confirm there are no stuck loading states. Mixed attachments should appear in Photos and Audio.
3. Tap + and try Text, Capture and Audio. Save/reopen title/body changes and a media-only note. Play a saved recording. Optionally extract/transcribe, review and append without replacing existing words.
4. Open editor More → Note details & context. Check saved sources/context, related thoughts, reflection links and unsaved-change protection. Return to the normal writing view.
5. Open Vibe. Try Surprise me, topic discovery, skip, original notes and themes. Existing exclusions/consent still apply; no eligible result is a valid state.
6. Open the profile. Verify AI consent, flashback preferences/device registration and the existing import review/results flow. Test sign out and sign in again; only that user's notes should be visible.

## Limits

Photo cards currently use signed original images; native resizing and bounded mounting reduce decoded-image memory but do not provide a separate small-image download pipeline. Network failure shows a photo indicator, and the original note retains its existing source-retry controls. Native layout/playback/keyboard behavior needs device review. Offset-based collection paging is refreshed on focus/foreground; simultaneous changes on another device may shift page boundaries until refresh. The app still has no offline draft persistence.

## Official references checked

- [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/)
- [Expo documentation index](https://docs.expo.dev/llms.txt)
- [Expo Router](https://docs.expo.dev/router/introduction/)
- [Expo Audio SDK 58](https://docs.expo.dev/versions/v58.0.0/sdk/audio/)
- [React Native FlatList](https://reactnative.dev/docs/flatlist) and [Modal](https://reactnative.dev/docs/modal)
- [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security)
