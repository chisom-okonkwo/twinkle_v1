import { createThemedStyles, useAppearance } from './design/appearance';
import { createCollectionFilterCache, collectionScope, collectionEmptyState } from "../lib/collection-filter-cache";
import { FlashList } from "@shopify/flash-list";
import { router, useFocusEffect } from "expo-router";
import {
  type ComponentRef,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { AppBottomNav, ProfileAvatar, NoteCaptureMenu } from "./app-chrome";
import { Icon } from "./design/icons";
import { useDesign, IconButton, Page } from "./design/primitives";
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
import { clearNoteRecovery } from "../lib/note-recovery";
import { noteSaveCoordinator } from "../lib/note-save-coordinator";
import { deleteNoteSelection } from "../lib/bulk-note-actions";
import { sessionStorage } from "../lib/session-storage";
import { SketchOutline } from "./design/sketch";
import { TAB_HEIGHT } from "./design/tokens";

const filters: { key: MediaFilter; label: string }[] = [
  { key: "all", label: "All Notes" },
  { key: "text", label: "Text" },
  { key: "image", label: "Photos" },
  { key: "audio", label: "Audio" },
];
export function NotesHome(
  { userId, searchFocus, searchScreen=false, initialQuery='' }: { userId: string; searchFocus?: string; searchScreen?:boolean;initialQuery?:string },
) {
  const design = useDesign();
  const s = useStyles();
  const { colors, pencil } = useAppearance();

  const viewChosen=useRef(false);
  const searchInput = useRef<ComponentRef<typeof TextInput> | null>(null);
  const consumedSearchFocus = useRef<string | undefined>(undefined);
  useFocusEffect(useCallback(() => {
    if ((searchScreen && !consumedSearchFocus.current) || searchFocus && consumedSearchFocus.current !== searchFocus) {
      consumedSearchFocus.current = searchFocus || "search";
      searchInput.current?.focus();
    }
  }, [searchFocus,searchScreen]));
  const { saved, collectionVersion, notesChanged } = useCaptureConnections();
  const [text, setText] = useState(initialQuery),
    [query, setQuery] = useState(initialQuery),
    [filter, setFilter] = useState<MediaFilter>("all");
  const [notes, setNotes] = useState<NoteSummary[]>([]),
    [hasMore, setHasMore] = useState(false);
  const [loadingNext, setLoadingNext] = useState(false);
  const [list, setList] = useState(false),
    [loading, setLoading] = useState(true),
    [resultScope, setResultScope] = useState<string | null>(null),
    [error, setError] = useState<string | null>(null);
  useEffect(()=>{
    let active=true;
    void sessionStorage.getItem('notes-view.'+userId).then(value=>{if(active&&!viewChosen.current)setList(value==='list');}).catch(()=>{});
    return ()=>{active=false;};
  },[userId]);
  function switchView(){viewChosen.current=true;setList(!list);void sessionStorage.setItem('notes-view.'+userId,list?'grid':'list').catch(()=>{});}
  const [menuOpen,setMenuOpen]=useState(false);
  const failedOffset = useRef(0);
  const [selected, setSelected] = useState<Map<string, NoteSummary>>(new Map());
  const [confirmDelete, setConfirmDelete] = useState(false), [busy, setBusy] = useState(false);
  const deletingNow = useRef(false);
  const selectedRef = useRef(selected);
  useEffect(() => { selectedRef.current = selected; }, [selected]);
  const [filterCache]=useState(createCollectionFilterCache);
  const scope=collectionScope(userId,collectionVersion,filter,query);
  const confirmed=resultScope===scope;
  const focused = useRef(false), generation = useRef(0), inFlight = useRef(false), next = useRef(0),
    controller = useRef<AbortController | null>(null), loadedAt = useRef(0), loadedScope = useRef('');
  const cancel = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    inFlight.current = false;
  }, []);
  const load = useCallback(async (offset = 0, quiet = false) => {
    cancel();
    filterCache.activate(userId,collectionVersion);
    if(searchScreen&&!query){setNotes([]);setHasMore(false);setResultScope(scope);setLoading(false);setError(null);loadedScope.current=scope;loadedAt.current=Date.now();return;}
    const version = generation.current;
    controller.current = new AbortController();
    inFlight.current = true;
    setLoadingNext(offset > 0);
    setLoading(!(quiet&&loadedScope.current===scope));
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
      setHasMore(page.hasMore);
      next.current = page.nextOffset;
      const receivedAt=Date.now();
      setResultScope(scope);
      loadedAt.current = receivedAt; loadedScope.current = scope;
      if(!offset&&!query&&!searchScreen)filterCache.remember(userId,collectionVersion,filter,page,receivedAt);
    } catch (cause) {
      if (version === generation.current) {
        failedOffset.current = offset;
        setError(errorMessage(cause));
      }
    } finally {
      if (version === generation.current) {
        inFlight.current = false;
        setLoading(false);
        setLoadingNext(false);
      }
    }
  }, [filter, query, cancel, collectionVersion,searchScreen,filterCache,userId,scope]);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    if (loadedScope.current !== scope || Date.now() - loadedAt.current >= 30000) void load(0, loadedScope.current===scope);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void load(0, loadedScope.current===scope);
      else { loadedAt.current = 0; cancel(); }
    });
    return () => {
      focused.current = false;
      listener.remove();
    };
  }, [load, cancel, scope]));
  useEffect(() => () => { controller.current?.abort(); generation.current++; filterCache.clear(); }, [filterCache]);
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
    setResultScope(null);
    setHasMore(false);
    setLoading(true);
    setError(null);
  }
  const open = useCallback(
    (id: string) => router.push({ pathname: "/note", params: { id } }),
    [],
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
      const release=noteSaveCoordinator.hold(userId,target.id);
      try {
        await noteSaveCoordinator.wait(userId,target.id);
        const current = await getNote(userId, target.id);
        if (current.updated_at !== target.updated_at) throw new NoteConflictError();
        await deleteNote(userId, current);
        try {clearNoteRecovery(userId,target.id);}catch{/* Report local cleanup separately below. */}
      } finally {release();}
    });
    let localCleanupFailed = false;
    if (result.deleted.length) { for (const id of result.deleted) { try { clearNoteRecovery(userId,id); } catch { localCleanupFailed = true; } } notesChanged(); }
    setNotes(old => old.filter(note => !result.deleted.includes(note.id)));
    next.current = Math.max(0, next.current - result.deleted.length);
    setSelected(old => new Map([...old].filter(([id]) => result.failed.includes(id))));
    if (result.failed.length) setError(`${result.failed.length} ${result.failed.length===1?'note could':'notes could'} not be deleted. Pull down to refresh, then select the notes again to try.`);
    if (localCleanupFailed && !result.failed.length) setError('The notes were deleted, but a recovery copy on this device could not be cleared.');
    deletingNow.current = false; setBusy(false);
    if(result.failed.length){setSelected(new Map());loadedAt.current=0;}
  }
  const waiting = normalizeSearch(text) !== query;
  const emptyState=collectionEmptyState({confirmed,loading,waiting,error:!!error,idle:searchScreen&&!query&&!waiting});
  return (
    <Page background={colors.library}>
      <View style={{flex:1}} aria-hidden={menuOpen} accessibilityElementsHidden={menuOpen} importantForAccessibility={menuOpen?'no-hide-descendants':'auto'}>
      {selected.size && !pencil ? <View style={[design.row, { padding: 18, gap: 18, flexWrap: 'wrap' }]}>
        <Text style={design.muted} accessibilityLiveRegion="polite">{selected.size} selected</Text>
        <TextAction title={busy ? 'Deleting…' : 'Delete'} destructive disabled={busy} onPress={() => setConfirmDelete(true)} />
        <TextAction title="Cancel" disabled={busy} onPress={() => setSelected(new Map())} />
      </View> : null}
      <View style={s.controls}>
        {pencil&&selected.size?<View style={[design.row,{minHeight:52,marginBottom:12,paddingHorizontal:8,gap:8}]}><SketchOutline radius={10}/><IconButton name="close" label="Cancel selection" disabled={busy} onPress={()=>setSelected(new Map())}/><Text accessibilityLiveRegion="polite" style={[design.muted,{flex:1}]}>{selected.size} selected</Text><IconButton name="trash" label="Delete selected notes" disabled={busy} onPress={()=>setConfirmDelete(true)}/></View>:null}
        <View style={[design.row,{gap:8},pencil&&selected.size>0&&{display:"none"}]}>
          {searchScreen?<IconButton name="back" label="Back from search" onPress={()=>router.back()}/>:null}
          <View style={[s.search,{flex:1}]}><SketchOutline radius={10}/>
            <Icon name="search" color={colors.muted} size={19}/>
            {searchScreen?<TextInput ref={searchInput} autoFocus accessibilityLabel="Search notes" placeholder="Find a thought…" placeholderTextColor={colors.muted} value={text} onChangeText={change} maxLength={MAX_SEARCH_LENGTH} style={s.searchInput} returnKeyType="search" onSubmitEditing={()=>{setQuery(normalizeSearch(text));if(!waiting)void load();}}/>
            :<Pressable accessibilityRole="button" accessibilityLabel="Find a thought" onPress={()=>router.push('/search')} style={{flex:1,minHeight:48,justifyContent:'center'}}><Text style={s.searchInput}>Search…</Text></Pressable>}
            {pencil&&searchScreen&&!text?<View style={{borderLeftWidth:1,borderColor:colors.line}}><IconButton name="mic" label="Voice search unavailable" disabled onPress={()=>{}}/></View>:null}
            {text?<IconButton name="close" label="Clear search" size={16} onPress={()=>change('')}/>:null}
          </View>
          {!searchScreen?<ProfileAvatar onPress={()=>router.push('/settings')}/>:null}
        </View>
        {!searchScreen&&(!pencil||selected.size===0)?<><View style={[design.row,{justifyContent:'space-between'},pencil&&{display:'none'}]}>
          <IconButton name={list?'grid':'list'} label={list?'Show note grid':'Show note list'} onPress={switchView}/>
          <IconButton name="calendar" label="Date filter unavailable" disabled onPress={()=>{}}/>
        </View>
        <View style={pencil?{flexDirection:"row",alignItems:"center"}:undefined}><ScrollView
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
                  const cached=filterCache.read(userId,collectionVersion,item.key);
                  const selectedScope=collectionScope(userId,collectionVersion,item.key,query);
                  setNotes(cached?.page.items??[]);
                  setHasMore(cached?.page.hasMore??false);
                  next.current=cached?.page.nextOffset??0;
                  failedOffset.current=0;
                  loadedAt.current=cached?.fresh?cached.receivedAt:0;
                  loadedScope.current=cached?selectedScope:'';
                  setResultScope(cached?selectedScope:null);
                  setLoading(!cached);
                  setLoadingNext(false);
                  setError(null);
                  setFilter(item.key);
                }
              }}
              style={[design.chip,{borderWidth:0},filter === item.key && design.chipActive,pencil&&{backgroundColor:"transparent"}]}
            ><View pointerEvents="none" style={pencil?{position:"absolute",left:0,right:0,top:9,bottom:9,backgroundColor:filter===item.key?colors.soft:colors.white,borderRadius:5}:StyleSheet.absoluteFill}><SketchOutline radius={pencil?5:18}/></View>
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
          {!pencil?<Pressable disabled accessibilityRole="button" accessibilityLabel="Favorites unavailable" accessibilityState={{disabled:true}} style={[design.chip,{opacity:.55,borderWidth:0}]}><SketchOutline radius={18}/><Text style={design.chipText}>Favorites</Text></Pressable>:null}
        </ScrollView>{pencil?<IconButton name={list?"grid":"list"} label={list?"Show note grid":"Show note list"} onPress={switchView}/>:null}</View></>:null}
      </View>
      <FlashList
        key={`${list?'list':'tiles'}:${filter}`}
        data={confirmed?notes:[]}
        extraData={pencil ? [selected,pencil] : selected}
        masonry={!list}
        numColumns={list?1:2}
        optimizeItemArrangement={false}
        onEndReachedThreshold={0.7}
        onEndReached={()=>{if(confirmed&&hasMore&&!loading&&!inFlight.current&&!busy&&!waiting&&!error)void load(next.current);}}
        keyExtractor={note=>note.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[s.scroll,!list&&{paddingHorizontal:14},searchScreen&&{paddingBottom:24},pencil&&!list&&{paddingHorizontal:12}]}
        refreshing={loading&&confirmed&&notes.length>0&&!waiting&&!loadingNext}
        onRefresh={()=>{if(!inFlight.current&&!waiting)void load();}}
        renderItem={({item:note})=><View style={!list?{paddingHorizontal:3}:undefined}>
          <SavedNoteCard note={note} onOpen={open} onSelect={select} selecting={selected.size>0} selected={selected.has(note.id)} wide={list} searching={Boolean(query)}/>
        </View>}
        ListHeaderComponent={
          <>
            {!searchScreen && !query && !waiting && filter === "all" && saved?.userId === userId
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

          </>
        }
        ListEmptyComponent={emptyState==="loading"
          ? (
            <View style={s.empty}>
              <ActivityIndicator
                accessibilityLabel={text ? "Searching notes" : "Loading notes"}
                color={colors.green}
              />
            </View>
          )
          : emptyState==="empty"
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
        ListFooterComponent={<View style={s.footer}>{confirmed&&hasMore&&loadingNext&&loading?<ActivityIndicator accessibilityLabel="Loading more notes" color={colors.ink}/>:null}</View>}

      />
      </View>
      {searchScreen&&pencil?<AppBottomNav active="Notes"/>:null}
      {!searchScreen?<NoteCaptureMenu onOpenChange={setMenuOpen}/>:null}
      <Confirmation
        visible={confirmDelete}
        title={`Delete ${selected.size} ${selected.size === 1 ? 'note' : 'notes'}?`}
        description="This permanently deletes the selected notes and their attachments."
        confirmLabel="Delete" onCancel={() => setConfirmDelete(false)} onConfirm={() => void remove()}
      />
    </Page>
  );
}
const useStyles = createThemedStyles(({ colors, fonts, pencil }) => StyleSheet.create({
  controls: { paddingHorizontal: 20, paddingTop: 8 },
  heading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    marginTop: 19,
    marginBottom: 15,
    paddingLeft: 4,
  },
  count: {fontFamily: fonts.sans,  fontSize: 13, color: colors.muted, marginTop: 5 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    backgroundColor: colors.white,
    borderRadius: 9,
    minHeight: 48,
    paddingHorizontal: 15,
  },
  searchInput: {
    flex: 1,
    fontSize: 17,
    fontFamily: fonts.sans,
    color: colors.ink,
    paddingVertical: 10,
    minWidth: 0,
    outlineWidth: 0,
  },
  filters: { gap: 8, paddingTop: 0, paddingBottom: pencil?20:16 },
  scroll: { paddingHorizontal: 20, paddingBottom: TAB_HEIGHT + 90 },
  columns: { flexDirection: "row", gap: 12 },
  column: { flex: 1, minWidth: 0 },
  empty: { paddingVertical: 65, alignItems: "center", gap: 15 },
  emptyTitle: {fontFamily: fonts.sans,  fontSize: 18,  color: colors.ink },
  footer: { paddingVertical: 18, gap: 12 },
  end: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 12,
  },
  line: { height: 1, width: 28, backgroundColor: colors.soft },
  endText: {fontFamily: fonts.sans,  textAlign: "center", fontSize: 11, color: colors.muted },
}));
