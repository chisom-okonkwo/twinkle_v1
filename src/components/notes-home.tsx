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
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AppBottomNav, AppHeader } from "./app-chrome";
import { Icon } from "./design/icons";
import {
  colors,
  design,
  IconButton,
  Page,
  Sheet,
  SheetRow,
} from "./design/primitives";
import { SavedNoteCard } from "./saved-note-card";
import { RelatedNotesPanel } from "./related-notes-panel";
import { Confirmation, TextAction } from "./note-ui";
import { Action, errorMessage, Message } from "./ui";
import {
  type MediaFilter,
  type NoteSummary,
  readCollection,
} from "../lib/collection";
import { MAX_SEARCH_LENGTH, normalizeSearch } from "../lib/search";
import { deleteNote, getNote, NoteConflictError } from "../lib/notes";
import { getContextPreference, resumePendingContexts } from "../lib/context";
import { useCaptureConnections } from "../providers/capture-connections-provider";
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
  const { saved } = useCaptureConnections();
  const [text, setText] = useState(""),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState<MediaFilter>("all");
  const [notes, setNotes] = useState<NoteSummary[]>([]),
    [total, setTotal] = useState<number | null>(null),
    [hasMore, setHasMore] = useState(false);
  const [list, setList] = useState(false),
    [loading, setLoading] = useState(true),
    [loaded, setLoaded] = useState(false),
    [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<NoteSummary | null>(null),
    [deleting, setDeleting] = useState<NoteSummary | null>(null),
    [busy, setBusy] = useState(false);
  const focused = useRef(false),
    generation = useRef(0),
    inFlight = useRef(false),
    next = useRef(0),
    controller = useRef<AbortController | null>(null);
  const afterMenu = useRef<(() => void) | null>(null);
  function closeMenuThen(action: () => void) {
    if (Platform.OS === "ios") afterMenu.current = action;
    setMenu(null);
    if (Platform.OS !== "ios") action();
  }
  const cancel = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    inFlight.current = false;
  }, []);
  const load = useCallback(async (offset = 0) => {
    cancel();
    const version = generation.current;
    controller.current = new AbortController();
    inFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      const page = await readCollection(
        filter,
        query,
        offset,
        controller.current.signal,
      );
      if (!focused.current || version !== generation.current) return;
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
    } catch (cause) {
      if (focused.current && version === generation.current) {
        setError(errorMessage(cause));
      }
    } finally {
      if (version === generation.current) {
        inFlight.current = false;
        if (focused.current) setLoading(false);
      }
    }
  }, [filter, query, cancel]);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    void load();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
      else cancel();
    });
    return () => {
      focused.current = false;
      cancel();
      listener.remove();
    };
  }, [load, cancel]));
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
  async function remove() {
    if (!deleting || busy) return;
    const target = deleting;
    setDeleting(null);
    setBusy(true);
    setError(null);
    try {
      const current = await getNote(userId, target.id);
      if (current.updated_at !== target.updated_at) {
        throw new NoteConflictError();
      }
      await deleteNote(userId, current);
      if (focused.current) await load();
    } catch (cause) {
      if (focused.current) setError(errorMessage(cause));
    } finally {
      if (focused.current) setBusy(false);
    }
  }
  const waiting = normalizeSearch(text) !== query;
  return (
    <Page background={colors.library}>
      <AppHeader />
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
        keyExtractor={(block) => block[0].id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
        initialNumToRender={1}
        maxToRenderPerBatch={1}
        windowSize={3}
        refreshing={loading && loaded && !waiting}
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
                    onMenu={setMenu}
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
                          onMenu={setMenu}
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
                  onPress={() => void load()}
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
              ? (
                <Action
                  title={loading
                    ? "Loading…"
                    : query
                    ? "More matches"
                    : "More notes"}
                  secondary
                  disabled={loading || busy || waiting}
                  onPress={() => {
                    if (!inFlight.current) void load(next.current);
                  }}
                />
              )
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
      <AppBottomNav
        active="Notes"
        onSearch={() => searchInput.current?.focus()}
      />
      <Sheet
        visible={Boolean(menu)}
        onClose={() => setMenu(null)}
        onDismiss={() => {
          const action = afterMenu.current;
          afterMenu.current = null;
          action?.();
        }}
        title="Your note"
      >
        <SheetRow
          icon="text"
          title="Open note"
          onPress={() => {
            if (menu) closeMenuThen(() => open(menu.id));
          }}
        />
        <SheetRow
          icon="trash"
          title="Delete note"
          destructive
          onPress={() => {
            const target = menu;
            closeMenuThen(() => setDeleting(target));
          }}
        />
      </Sheet>
      <Confirmation
        visible={Boolean(deleting)}
        title="Let this thought go?"
        description="This permanently deletes the saved note and its attachments."
        confirmLabel="Delete note"
        onCancel={() => setDeleting(null)}
        onConfirm={() => void remove()}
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
