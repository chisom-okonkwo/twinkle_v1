import { router, useFocusEffect } from "expo-router";
import {
  type ComponentRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AppHeader } from "./app-chrome";
import { Icon } from "./design/icons";
import {
  colors,
  design,
  IconButton,
  Page,
} from "./design/primitives";
import { SavedNoteCard } from "./saved-note-card";
import { RelatedNotesPanel } from "./related-notes-panel";
import { Confirmation, TextAction } from "./note-ui";
import { errorMessage, Message } from "./ui";
import {
  type MediaFilter,
  type NoteSummary,
  readCollection,
} from "../lib/collection";
import { MAX_SEARCH_LENGTH, normalizeSearch } from "../lib/search";
import { deleteNote, getNote, NoteConflictError } from "../lib/notes";
import { getContextPreference, resumePendingContexts } from "../lib/context";
import { useCaptureConnections } from "../providers/capture-connections-provider";
import { listNoteRecoveries, clearNoteRecovery, type NoteRecovery } from "../lib/note-recovery";
import { deleteNoteSelection } from "../lib/bulk-note-actions";
import { fonts } from "./design/tokens";

const filters: { key: MediaFilter; label: string }[] = [
  { key: "all", label: "All notes" },
  { key: "text", label: "Text" },
  { key: "image", label: "Photos" },
  { key: "audio", label: "Audio" },
];
export function NotesHome(
  { userId, searchFocus }: { userId: string; searchFocus?: string },
) {
  const searchInput = useRef<ComponentRef<typeof TextInput> | null>(null);
  const consumedSearchFocus = useRef<string | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    if (searchFocus && consumedSearchFocus.current !== searchFocus) {
      consumedSearchFocus.current = searchFocus;
      searchInput.current?.focus();
    }
  }, [searchFocus]));
  const { saved, collectionVersion, notesChanged } = useCaptureConnections();
  const [text, setText] = useState(""),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState<MediaFilter>("all");
  const [notes, setNotes] = useState<NoteSummary[]>([]),
    [total, setTotal] = useState<number | null>(null),
    [hasMore, setHasMore] = useState(false);
  const [loadingNext, setLoadingNext] = useState(false);
  const [list, setList] = useState(false),
    [loading, setLoading] = useState(true),
    [loaded, setLoaded] = useState(false),
    [error, setError] = useState<string | null>(null);
  const [recoveries, setRecoveries] = useState<NoteRecovery[]>([]);
  const failedOffset = useRef(0);
  const [selected, setSelected] = useState<Map<string, NoteSummary>>(new Map());
  const [confirmDelete, setConfirmDelete] = useState(false), [busy, setBusy] = useState(false);
  const deletingNow = useRef(false);
  const selectedRef = useRef(selected);
  useEffect(() => { selectedRef.current = selected; }, [selected]);
  const focused = useRef(false), generation = useRef(0), inFlight = useRef(false), next = useRef(0),
    controller = useRef<AbortController | null>(null), loadedAt = useRef(0), loadedScope = useRef(''),
    seenVersion = useRef(collectionVersion);
  const cancel = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    inFlight.current = false; setLoading(false);
  }, []);
  const load = useCallback(async (offset = 0, quiet = false) => {
    cancel();
    const version = generation.current;
    controller.current = new AbortController();
    inFlight.current = true;
    setLoadingNext(offset > 0);
    if (!quiet) setLoading(true);
    setError(null);
    try {
      const page = await readCollection(
        filter,
        query,
        offset,
        controller.current.signal,
      );
      if (version !== generation.current) return;
      setNotes((previous) =>
        offset
          ? [
            ...previous,
            ...page.items.filter((note) =>
              !previous.some((n) => n.id === note.id)
            ),
          ]
          : page.items
      );
      setTotal(page.total);
      setHasMore(page.hasMore);
      next.current = page.nextOffset;
      setLoaded(true);
      loadedAt.current = Date.now(); loadedScope.current = filter + ":" + query;
      if (!offset) { seenVersion.current = collectionVersion; }
    } catch (cause) {
      if (version === generation.current) {
        failedOffset.current = offset;
        setError(errorMessage(cause));
      }
    } finally {
      if (version === generation.current) {
        inFlight.current = false;
        setLoading(false);
      }
    }
  }, [filter, query, cancel, collectionVersion]);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    try { setRecoveries(listNoteRecoveries(userId)); } catch { setError("Unfinished changes on this device could not be read. Please retry."); }
    if (loadedScope.current !== filter + ':' + query || seenVersion.current !== collectionVersion || Date.now() - loadedAt.current > 30000) void load(0, loadedAt.current > 0);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void load(0, loadedAt.current > 0);
      else { loadedAt.current = 0; cancel(); }
    });
    return () => {
      focused.current = false;
      listener.remove();
    };
  }, [load, cancel, filter, query, collectionVersion, userId]));
  useEffect(() => () => { controller.current?.abort(); generation.current++; }, []);
  // Resume at most once per actual screen focus, not on every search keystroke
  // or media-filter change. The preference and bounded backend flow are reused.
  useFocusEffect(useCallback(() => {
    let active = true;
    void getContextPreference(userId).then((enabled) => {
      if (enabled && active) {
        void resumePendingContexts(userId).catch(() => {});
      }
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [userId]));
  useEffect(() => {
    const timer = setTimeout(() => setQuery(normalizeSearch(text)), 350);
    return () => clearTimeout(timer);
  }, [text]);
  function change(value: string) {
    setText(value);
    if (normalizeSearch(value) === query) {
      if (normalizeSearch(text) !== query) void load();
      return;
    }
    cancel();
    setNotes([]);
    setHasMore(false);
    setLoading(true);
    setError(null);
  }
  const open = useCallback(
    (id: string) => router.push({ pathname: "/note", params: { id } }),
    [],
  );
  const blocks = useMemo(
    () =>
      Array.from(
        { length: Math.ceil(notes.length / 6) },
        (_, i) => notes.slice(i * 6, (i + 1) * 6),
      ),
    [notes],
  );
  function select(note: NoteSummary) {
    if (busy) return;
    setSelected(old => { const next = new Map(old); if (next.has(note.id)) next.delete(note.id); else next.set(note.id, note); return next; });
  }
  async function remove() {
    if (!selectedRef.current.size || deletingNow.current) return;
    deletingNow.current = true;
    const targets = [...selectedRef.current.values()];
    setConfirmDelete(false); setBusy(true); cancel(); setLoading(false); setError(null);
    const result = await deleteNoteSelection(targets, async target => {
      const current = await getNote(userId, target.id);
      if (current.updated_at !== target.updated_at) throw new NoteConflictError();
      await deleteNote(userId, current);
    });
    let localCleanupFailed = false;
    if (result.deleted.length) { for (const id of result.deleted) { try { clearNoteRecovery(userId,id); } catch { localCleanupFailed = true; } } notesChanged(); }
    setNotes(old => old.filter(note => !result.deleted.includes(note.id)));
    setTotal(old => old === null ? null : Math.max(0, old - result.deleted.length));
    next.current = Math.max(0, next.current - result.deleted.length);
    setSelected(old => new Map([...old].filter(([id]) => result.failed.includes(id))));
    if (result.failed.length) setError(`${result.deleted.length} deleted. ${result.failed.length} could not be deleted; they may have changed on another device. Review them before retrying.`);
    if (localCleanupFailed && !result.failed.length) setError('The notes were deleted, but a recovery copy on this device could not be cleared.');
    deletingNow.current = false; setBusy(false);
  }
  const waiting = normalizeSearch(text) !== query;
  return (
    <Page background={colors.library}>
      {selected.size ? <View style={[design.row, { padding: 18, gap: 18, flexWrap: 'wrap' }]}>
        <Text style={design.muted} accessibilityLiveRegion="polite">{selected.size} selected</Text>
        <TextAction title={busy ? 'Deleting…' : 'Delete'} destructive disabled={busy} onPress={() => setConfirmDelete(true)} />
        <TextAction title="Cancel" disabled={busy} onPress={() => setSelected(new Map())} />
      </View> : <AppHeader />}
      <View style={s.controls}>
        <View style={s.heading}>
          <View style={[design.row, { gap: 10 }]}>
            <Text accessibilityRole="header" style={design.title}>
              My Notes
            </Text>
            {total !== null ? <Text style={s.count}>{total}</Text> : null}
          </View>
          <IconButton
            name={list ? "grid" : "list"}
            style={{ position: "absolute", right: 0 }}
            label={list ? "Show note grid" : "Show note list"}
            onPress={() => setList(!list)}
          />
        </View>
        <View style={s.search}>
          <Icon name="search" color={colors.muted} size={20} />
          <TextInput
            ref={searchInput}
            accessibilityLabel="Search notes"
            placeholder="Search notes…"
            placeholderTextColor={colors.muted}
            value={text}
            onChangeText={change}
            maxLength={MAX_SEARCH_LENGTH}
            style={s.searchInput}
            returnKeyType="search"
            onSubmitEditing={() => {
              setQuery(normalizeSearch(text));
              if (!waiting) void load();
            }}
          />
          {text
            ? (
              <IconButton
                name="close"
                label="Clear search"
                size={16}
                onPress={() => change("")}
              />
            )
            : null}
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={s.filters}
        >
          {filters.map((item) => (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityState={{ selected: filter === item.key }}
              onPress={() => {
                if (item.key !== filter) {
                  cancel();
                  setNotes([]);
                  setHasMore(false);
                  setLoading(true);
                  setFilter(item.key);
                }
              }}
              style={[design.chip, filter === item.key && design.chipActive]}
            >
              <Text
                style={[
                  design.chipText,
                  filter === item.key && design.chipTextActive,
                ]}
              >
                {item.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      <FlatList
        data={blocks}
        extraData={selected}
        onEndReachedThreshold={0.7}
        onEndReached={() => { if (hasMore && !inFlight.current && !busy && !waiting && !error) void load(next.current); }}
        keyExtractor={(block) => block[0].id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
        initialNumToRender={1}
        maxToRenderPerBatch={1}
        windowSize={3}
        refreshing={loading && loaded && !waiting && !loadingNext}
        onRefresh={() => {
          if (!inFlight.current && !waiting) void load();
        }}
        renderItem={({ item: block }) =>
          list
            ? (
              <View>
                {block.map((note) => (
                  <SavedNoteCard
                    key={note.id}
                    note={note}
                    onOpen={open}
                    onSelect={select}
                    selecting={selected.size > 0}
                    selected={selected.has(note.id)}
                    wide
                    searching={Boolean(query)}
                  />
                ))}
              </View>
            )
            : (
              <View style={s.columns}>
                {[0, 1].map((column) => (
                  <View key={column} style={s.column}>
                    {block.filter((_, index) => index % 2 === column).map(
                      (note) => (
                        <SavedNoteCard
                          key={note.id}
                          note={note}
                          onOpen={open}
                          onSelect={select}
                    selecting={selected.size > 0}
                    selected={selected.has(note.id)}
                          searching={Boolean(query)}
                        />
                      ),
                    )}
                  </View>
                ))}
              </View>
            )}
        ListHeaderComponent={
          <>
            {recoveries.length ? <View style={{ gap: 12, paddingBottom: 18 }}>
              <Text style={design.muted}>Unfinished changes on this device</Text>
              {recoveries.map(item => <TextAction key={item.id} title={item.title.trim() || item.content.slice(0,65) || 'Continue your unfinished note'} onPress={() => open(item.id)} />)}
            </View> : null}
            {!query && !waiting && filter === "all" && saved?.userId === userId
              ? (
                <RelatedNotesPanel
                  key={`${saved.id}:${saved.updatedAt}`}
                  userId={userId}
                  noteId={saved.id}
                  capture
                />
              )
              : null}
            <Message text={error} error />
            {error
              ? (
                <TextAction
                  title="Try again"
                  disabled={loading || waiting}
                  onPress={() => void load(failedOffset.current)}
                />
              )
              : null}
            {query && notes.length
              ? (
                <Text style={[design.muted, { marginBottom: 12 }]}>
                  Closest matches first
                </Text>
              )
              : null}
          </>
        }
        ListEmptyComponent={loading || waiting
          ? (
            <View style={s.empty}>
              <ActivityIndicator
                accessibilityLabel={text ? "Searching notes" : "Loading notes"}
                color={colors.green}
              />
            </View>
          )
          : !error
          ? (
            <View style={s.empty}>
              <Icon name="text" color={colors.muted} size={32} />
              <Text style={s.emptyTitle}>
                {query
                  ? "No thoughts found"
                  : filter !== "all"
                  ? "No notes of this kind yet"
                  : "A little room for a thought"}
              </Text>
              <Text style={[design.muted, { textAlign: "center" }]}>
                {query
                  ? "Try a different word or another note type."
                  : "Tap + to keep something here."}
              </Text>
            </View>
          )
          : undefined}
        ListFooterComponent={
          <View style={s.footer}>
            {hasMore
              ? (loading ? <ActivityIndicator accessibilityLabel="Loading more notes" color={colors.green} /> : null)
              : notes.length
              ? (
                <>
                  <View style={s.end}>
                    <View style={s.line} />
                    <Icon name="sparkles" size={15} color={colors.faint} />
                    <View style={s.line} />
                  </View>
                  <Text style={s.endText}>
                    A little space for everything on your mind.
                  </Text>
                </>
              )
              : null}
          </View>
        }
      />
      <Confirmation
        visible={confirmDelete}
        title={`Delete ${selected.size} ${selected.size === 1 ? 'note' : 'notes'}?`}
        description="This permanently deletes the selected notes and their attachments."
        confirmLabel="Delete" onCancel={() => setConfirmDelete(false)} onConfirm={() => void remove()}
      />
    </Page>
  );
}
const s = StyleSheet.create({
  controls: { paddingHorizontal: 20, paddingTop: 12 },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    marginTop: 19,
    marginBottom: 15,
    paddingLeft: 4,
  },
  count: { fontSize: 13, color: colors.muted, marginTop: 5 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    backgroundColor: "#ededeb",
    borderRadius: 9,
    minHeight: 48,
    paddingHorizontal: 15,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    fontFamily: fonts.sans,
    color: colors.ink,
    paddingVertical: 14,
    minWidth: 0,
    outlineWidth: 0,
  },
  filters: { gap: 8, paddingVertical: 20 },
  scroll: { paddingHorizontal: 20, paddingBottom: 220 },
  columns: { flexDirection: "row", gap: 12 },
  column: { flex: 1, minWidth: 0 },
  empty: { paddingVertical: 65, alignItems: "center", gap: 15 },
  emptyTitle: { fontSize: 18, fontWeight: "500", color: colors.ink },
  footer: { paddingVertical: 18, gap: 12 },
  end: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  line: { height: 1, width: 28, backgroundColor: "#dce0d5" },
  endText: { textAlign: "center", fontSize: 11, color: colors.muted },
});
