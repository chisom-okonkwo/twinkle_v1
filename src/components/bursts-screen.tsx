import { createThemedStyles, useAppearance } from './design/appearance';
import { randomUUID } from "expo-crypto";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { AppHeader, Bloom } from "./app-chrome";
import { useDesign, IconButton, Page } from "./design/primitives";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SketchBox, SketchOutline, PencilLine } from "./design/sketch";
import { TAB_HEIGHT } from "./design/tokens";
import { TextAction } from "./note-ui";
import { Action, Message } from "./ui";
import { BurstSwipe } from "./burst-swipe";
import { FlashbackCard } from "./flashback-card";
import { burstLayout } from "../lib/burst-gesture";
import {
  type BurstCard,
  type BurstRequest,
  type BurstSaved,
  type BurstsSnapshot,
  readBursts,
  readBurstSaved,
} from "../lib/bursts";
import { listenForBurstChanges } from "../lib/burst-subscription";
import { getSupabase } from "../lib/supabase";

export function BurstsScreen({ userId }: { userId: string }) {
  const design = useDesign();
  const s = useStyles();
  const { colors, pencil, fonts } = useAppearance();

  const { view: parameter } = useLocalSearchParams<{ view?: string }>();
  const view = ["tray", "hidden", "flashbacks"].includes(parameter ?? "")
    ? parameter!
    : "deck";
  const [snapshot, setSnapshot] = useState<BurstsSnapshot | null>(null),
    [items, setItems] = useState<BurstSaved[]>([]),
    [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null),
    [notice, setNotice] = useState<string | null>(null);
  const [undo, setUndo] = useState<
    { id: string; until: string; message: string } | null
  >(null);
  const [gestureVersion, setGestureVersion] = useState(0);
  const [handoff,setHandoff]=useState<BurstCard|null>(null);
  const loadedView = useRef<string | null>(null);
  const visibleCard = useRef<string | null>(null);
  const signalCard = useRef<string | null | undefined>(undefined);
  const [hasPending, setHasPending] = useState(false);
  const [scrollPosition, setScrollPosition] = useState<{ id: string; y: number } | null>(null);
  const active = useRef(false),
    working = useRef(false),
    dirty = useRef(false),
    generation = useRef(0),
    controller = useRef<AbortController | null>(null),
    pending = useRef<BurstRequest | null>(null);
  const insets=useSafeAreaInsets();
  const [bodyHeight,setBodyHeight]=useState(0);
  const reserved=TAB_HEIGHT+insets.bottom+16;
  const dimensions = useWindowDimensions(),
    measuredLayout = burstLayout(
      dimensions.width,
      dimensions.height,
      dimensions.fontScale,
      (bodyHeight || dimensions.height-120)-reserved,
    );
  const layout=pencil?{...measuredLayout,cardHeight:Math.min(Math.max(80,measuredLayout.cardHeight-44),Math.max(120,(Math.min(dimensions.width,600)-104)*1.27))}:measuredLayout;
  const setView = (value: string) => router.setParams({ view: value });
  const load = useCallback(async (quiet = false) => {
    if (!active.current || working.current) {
      dirty.current = true;
      return;
    }
    setHandoff(null);
    setHasPending(!!pending.current);
    setBusy(false);
    if (pending.current) {
      setError("An action needs to be checked. Tap Retry to safely finish it.");
      setLoading(false);
      return;
    }
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const version = ++generation.current;
    if (!quiet) setLoading(true);
    setError(null);
    try {
      if (view === "deck") {
        const data = await readBursts({ command: "read" }, abort.signal);
        if (
          active.current && version === generation.current && "status" in data
        ) { visibleCard.current = data.card?.id ?? null; setSnapshot(data); loadedView.current = view; }
      } else if (view !== "flashbacks") {
        const data = await readBurstSaved(view === "hidden", 0, abort.signal);
        if (active.current && version === generation.current) {
          setItems(data.items);
          setTotal(data.total); loadedView.current = view;
        }
      }
    } catch {
      if (active.current && version === generation.current) {
        setError(
          "Bursts couldn’t connect. Your notes and saved thoughts are safe.",
        );
      }
    } finally {
      if (active.current && version === generation.current) setLoading(false);
    }
  }, [view]);
  useFocusEffect(useCallback(() => {
    active.current = true;
    setSnapshot(old=>old?{...old,upcoming:[]}:old);
    void load(loadedView.current === view && !(visibleCard.current && signalCard.current !== undefined && signalCard.current !== visibleCard.current));
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {setSnapshot(old=>old?{...old,upcoming:[]}:old);void load(loadedView.current === view);}
      else {
        generation.current++;
        controller.current?.abort();
      }
    });
    return () => {
      active.current = false;
      generation.current++;
      controller.current?.abort();
      sub.remove();
    };
  }, [load, view]));
  const liveLoad = useRef(load);
  useLayoutEffect(() => { liveLoad.current = load; }, [load]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (!active.current || AppState.currentState !== 'active') return;
      if (working.current) { dirty.current = true; return; }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void liveLoad.current(true), 200);
    };
    const stop = listenForBurstChanges(getSupabase(), userId, signal => {
      signalCard.current = signal.current_card_id;
      // Even a change to an upcoming source must discard its preview at once.
      if (!working.current) setSnapshot(old=>old?{...old,upcoming:[]}:old);
      if (active.current && !working.current && visibleCard.current && signal.current_card_id !== visibleCard.current) setLoading(true);
      refresh();
    });
    const poll = setInterval(refresh, 30000);
    return () => { if (timer) clearTimeout(timer); clearInterval(poll); stop(); };
  }, [userId]);
  useEffect(() => {
    if (!undo) return;
    const timeout = setTimeout(
      () => setUndo(null),
      Math.max(0, Math.min(12000, Date.parse(undo.until) - Date.now())),
    );
    return () => clearTimeout(timeout);
  }, [undo]);
  useEffect(() => {
    if (
      view !== "deck" || snapshot?.status !== "preparing" || loading || error
    ) return;
    const t = setTimeout(() => void load(), 2000);
    return () => clearTimeout(t);
  }, [snapshot, view, loading, error, load]);
  async function perform(request: BurstRequest) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    setUndo(null);
    pending.current = request;
    setHasPending(true);
    // An older quiet read must not overwrite or report an error over this action.
    controller.current?.abort();
    const version = ++generation.current;
    setLoading(false);
    try {
      const result = await readBursts(request);
      pending.current = null;
      if (!active.current || version !== generation.current) return;
      setHasPending(false);
      if ("finished" in result) {
        router.navigate("/notes");
        return;
      }
      if ("status" in result) {
        setHandoff(null);
        visibleCard.current = result.card?.id ?? null;
        setSnapshot(result);
        setGestureVersion(v => v + 1);
        if (result.conflict) {
          setNotice(
            "Your place changed on another device. This is the current thought.",
          );
        }
        if (result.undo_expired) {
          setNotice("That action can no longer be undone.");
        }
      }
      if (result.action_id && result.undo_until) {
        setUndo({
          id: result.action_id,
          until: result.undo_until,
          message: request.command === "pass"
            ? "Passed for now."
            : request.command === "save"
            ? "Set aside in your reading tray."
            : request.command === "forget"
            ? "Hidden from Bursts. Your note is still in Notes."
            : "Removed from the tray. Your note stays in Notes.",
        });
      }
      if (view === "tray" || view === "hidden") {
        const saved = await readBurstSaved(view === "hidden");
        if (active.current && version === generation.current) {
          setItems(saved.items);
          setTotal(saved.total);
        }
      }
    } catch {
      if (active.current && version === generation.current) {
        setHandoff(null);
        setError(
          "That action couldn’t be confirmed. Retry to safely check and finish it.",
        );
      }
    } finally {
      working.current = false;
      if (active.current) {
        setBusy(false);
        if (dirty.current) {
          dirty.current = false;
          void load(true);
        }
      }
    }
  }
  function act(command: BurstRequest["command"], targetId?: string) {
    if(working.current || pending.current)return;
    if((command==='pass'||command==='save') && targetId===snapshot?.card?.id) setHandoff(snapshot?.upcoming?.[0]??null);
    void perform({
      command,
      actionId: randomUUID(),
      targetId,
      revision: snapshot?.revision,
    });
  }
  function open(noteId: string) {
    if (!working.current && !pending.current) {
      router.push({ pathname: "/note", params: { id: noteId } });
    }
  }
  async function more() {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    try {
      const data = await readBurstSaved(view === "hidden", items.length);
      if (active.current) {
        setItems((old) => [
          ...old,
          ...data.items.filter((n) => !old.some((x) => x.id === n.id)),
        ]);
        setTotal(data.total);
      }
    } catch {
      if (active.current) {
        setError("More saved thoughts couldn’t be loaded. Please retry.");
      }
    } finally {
      working.current = false;
      if (active.current) setBusy(false);
    }
  }
  const Body=view==="deck"?View:ScrollView;
  const card = handoff ?? snapshot?.card;
  const upcoming=snapshot?.upcoming??[];
  const nextCard=upcoming[handoff?1:0], rearCard=handoff?undefined:upcoming[1];
  const quote = card &&
    (card.quote.length > layout.characters && card.short_quote
      ? card.short_quote
      : card.quote);
  const date = card?.captured_at
    ? new Date(card.captured_at).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    })
    : "Original date unknown";
  const stateActions=<>
              {snapshot?.status === "paused"
                ? (
                  <Action
                    title="Keep wandering"
                    disabled={busy}
                    onPress={() => act("continue")}
                  />
                )
                : snapshot?.status === "preparing"
                ? (
                  <TextAction
                    title="Check available thoughts"
                    onPress={() => void load()}
                  />
                )
                : null}
              <TextAction title="Finish" disabled={busy} onPress={()=>act("finish")}/>

  </>;
  return (
    <Page>
      {view==='deck'?<AppHeader tray={()=>{if(!busy)setView('tray');}}/>:<View style={{flexDirection:'row',alignItems:'center',paddingHorizontal:20,paddingVertical:4}}><IconButton name="back" label="Back to Bursts" onPress={()=>setView('deck')}/><Text style={[s.heading,{marginBottom:0,marginTop:0,textAlign:'left',fontFamily:fonts.sans,fontSize:pencil?26:22}]} accessibilityRole="header">{view==='tray'?'Reading Tray':view==='hidden'?'Hidden from Bursts':'Flashbacks'}</Text></View>}
      <Body style={view==='deck'?{flex:1}:undefined} onLayout={event=>{if(view==='deck')setBodyHeight(event.nativeEvent.layout.height);}}
        {...(view==='deck'?{}:{showsVerticalScrollIndicator:false,contentContainerStyle:[s.page,{paddingTop:pencil?24:0,paddingBottom:reserved}]})}>
        <View style={view==='deck'?[s.page,{flex:1,paddingBottom:reserved}]:undefined}>
        {view==='deck'&&(!pencil||!!card)?<Text style={[s.heading,pencil&&dimensions.height<700&&{marginTop:8,marginBottom:12}]} accessibilityRole="header">Meet a thought, again.</Text>:null}
        {view === "flashbacks"
          ? <FlashbackCard userId={userId} showPreferences={false} />
          : loading
          ? (
            <ActivityIndicator
              accessibilityLabel="Opening Bursts"
              color={colors.green}
            />
          )
          : error
          ? null
          : view !== "deck"
          ? (
            <>
              {view==='hidden'?<Text style={[design.muted,pencil&&{textAlign:"center",fontSize:15,lineHeight:22}]}>Restore a note to allow its thoughts in Bursts again.</Text>:null}
              {items.map((item) =>
                view === "hidden"
                  ? (
                    <View key={item.id} style={s.tile}><PencilLine/>
                      <Text style={s.tileTitle} numberOfLines={2}>{item.title}</Text>
                      <TextAction
                        title="Restore to Bursts"
                        disabled={busy}
                        onPress={() => act("restore", item.note_id)}
                      />
                    </View>
                  )
                  : (
                    <BurstSwipe
                      key={item.id}
                      identity={item.id + ":" + (error ?? "")}
                      label={item.title + ". " + (item.source_changed
                        ? "Source changed. Open the current original."
                        : item.quote)}
                      tile
                      width={Math.min(dimensions.width - 40, 560)}
                      disabled={busy || hasPending}
                      onOpen={() => open(item.note_id)}
                      onSwipe={() => act("clear", item.id)}
                    >
                      <View style={s.tile}>{!pencil?<PencilLine/>:null}
                        <Text style={s.tileTitle} numberOfLines={2}>{item.title}</Text>
                        <Text style={s.tileBody} numberOfLines={pencil?2:3}>
                          {item.source_changed
                            ? "This thought changed in its original note. Tap to read the current version."
                            : item.quote}
                        </Text>{pencil?<PencilLine/>:null}
                      </View>
                    </BurstSwipe>
                  )
              )}
              {!items.length
                ? (
                  <Text style={s.empty}>
                    {view === "tray"
                      ? "Nothing set aside yet. A right swipe in Bursts saves a thought here."
                      : "No notes hidden from Bursts."}
                  </Text>
                )
                : null}
              {items.length < total
                ? (
                  <TextAction
                    title="Load more"
                    onPress={() => void more()}
                    disabled={busy}
                  />
                )
                : null}
            </>
          )
          : snapshot?.status === "locked"
          ? (
            <><StatePaper height={layout.cardHeight}>
              {!pencil?<Bloom size={38} />:null}
              <Text style={s.lockTitle}>
                {pencil?"A little more to wander through":"A few thoughts, then a little perspective."}
              </Text>{pencil?<PencilLine quiet/>:null}
              <Text style={[design.muted,pencil&&{textAlign:"center",fontSize:15,lineHeight:22}]}>
                {pencil?"Bursts brings pieces of your past thoughts back into view — one card at a time.\n\nAvailable once you’ve saved 50 readable notes.":"Meet your saved thoughts again. Bursts opens at 50 readable notes."}
              </Text>
              {!pencil?<Text
                accessibilityLabel={snapshot.eligible_count +
                  " of 50 eligible notes"}
                style={s.progress}
              >
                {snapshot.eligible_count} / 50 notes
              </Text>:null}
            </StatePaper>{pencil?<Text style={s.progress}>{snapshot.eligible_count} of 50 readable notes</Text>:null}</>
          )
          : card
          ? (
            <>
              <View style={{ height: layout.cardHeight,marginHorizontal:pencil?32:4,marginTop:pencil?16:0 }}>
              {busy && !handoff ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator accessibilityLabel="Opening the next thought" color={colors.green} /></View> : null}
              <BurstSwipe
                underlay={nextCard?<BurstPaperCard card={nextCard} height={layout.cardHeight} fontScale={dimensions.fontScale} characters={layout.characters}/>:undefined}
                rear={rearCard?<BurstPaperCard card={rearCard} height={layout.cardHeight} fontScale={dimensions.fontScale} characters={layout.characters}/>:undefined}
                identity={card.id + ":" + gestureVersion + ":" + (error ?? "")}
                label={date + ". " + quote + ". " + card.title}
                width={Math.min(dimensions.width - (pencil?104:40), pencil?456:560)}
                disabled={busy || hasPending}
                onOpen={() => open(card.note_id)}
                onSwipe={(direction) => act(direction, card.id)}
              >
                <BurstPaperCard card={card} height={layout.cardHeight} fontScale={dimensions.fontScale} characters={layout.characters} scrollPosition={scrollPosition} setScrollPosition={setScrollPosition}/>
              </BurstSwipe>
              </View>
              <View style={s.forget}>{pencil?<View pointerEvents="none" style={{position:"absolute",top:9,bottom:9,width:86}}><SketchOutline radius={5}/></View>:null}
                <TextAction
                  title="Forget"
                  disabled={busy || hasPending}
                  onPress={() => act("forget", card.id)}
                />
              </View>
            </>
          )
          : (
            <><StatePaper height={layout.cardHeight}>
              {!pencil?<Bloom size={36} />:null}
              <Text style={s.lockTitle}>
                {snapshot?.status === "paused"
                  ? "A little pause."
                  : snapshot?.status === "preparing"
                  ? "A few thoughts are getting ready."
                  : "Room to let things settle."}
              </Text>{pencil?<PencilLine quiet/>:null}
              <Text style={[design.muted,pencil&&{textAlign:"center",fontSize:15,lineHeight:22}]}>
                {snapshot?.status === "paused"
                  ? "You’ve met ten thoughts. Stay a little longer, or leave it here."
                  : snapshot?.status === "preparing"
                  ? "Your available thoughts will appear here. Nothing needs to wait on AI."
                  : "There aren’t more eligible thoughts for this round. Your reading tray is here whenever you’re ready."}
              </Text>
              {!pencil?stateActions:null}
            </StatePaper>{pencil?<View style={{alignItems:"center",alignSelf:"center",marginTop:20,maxWidth:260}}>{stateActions}</View>:null}</>
          )}
        <Message text={error} error />
        {error
          ? (
            <TextAction
              title="Retry"
              disabled={busy}
              onPress={() =>
                pending.current ? void perform(pending.current) : void load()}
            />
          )
          : null}
        <Message text={notice} />
        {undo
          ? (
            <View style={[s.undo,view==="deck"&&{position:"absolute",bottom:reserved+52,left:20,right:20}]} accessibilityLiveRegion="polite">
              <Text style={s.undoMessage}>{undo.message}</Text>
              <TextAction
                title="Undo"
                disabled={busy}
                onPress={() => act("undo", undo.id)}
              />
            </View>
          )
          : null}
        </View>
      </Body>
    </Page>
  );
}
type BurstScrollPosition={id:string;y:number}|null;
function BurstPaperCard({card,height,fontScale,characters,scrollPosition=null,setScrollPosition=()=>{}}:{card:BurstCard;height:number;fontScale:number;characters:number;scrollPosition?:BurstScrollPosition;setScrollPosition?:(position:BurstScrollPosition)=>void}) {
  const s = useStyles();
  const { colors, pencil } = useAppearance();

 const Paper=fontScale>1.5?ScrollView:View;
 const quote=card.quote.length>characters&&card.short_quote?card.short_quote:card.quote;
 const date=card.captured_at?new Date(card.captured_at).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):'Original date unknown';
 return (<View style={{height:height,backgroundColor:colors.paper,borderRadius:pencil?42:28,overflow:'hidden'}}>
<Paper style={{flex:1}} {...(fontScale>1.5?{nestedScrollEnabled:true,contentOffset:scrollPosition?.id===card.id?{x:0,y:scrollPosition.y}:undefined,onScrollEndDrag:(event:import('react-native').NativeSyntheticEvent<import('react-native').NativeScrollEvent>)=>setScrollPosition({id:card.id,y:event.nativeEvent.contentOffset.y}),contentContainerStyle:{padding:16,gap:8}}:{style:[s.paper,{flex:1}]})}>
  <Text style={s.context} numberOfLines={2}>
    {date}
    {card.source ? " · " + card.source : ""}
  </Text>
  <PencilLine quiet={pencil}/>
  {fontScale>1.5?<Text style={s.quote}>{quote}</Text>:<ScrollView
    key={card.excerpt_id}
    contentOffset={scrollPosition?.id === card.id ? {x:0,y:scrollPosition.y} : undefined}
    onScrollEndDrag={event=>setScrollPosition({id:card.id,y:event.nativeEvent.contentOffset.y})}
    onMomentumScrollEnd={event=>setScrollPosition({id:card.id,y:event.nativeEvent.contentOffset.y})}
    nestedScrollEnabled
    showsVerticalScrollIndicator
    contentContainerStyle={{ paddingVertical: 4 }}
    style={s.passage}
  >
    <Text style={s.quote}>{quote}</Text>
  </ScrollView>}
  <PencilLine quiet={pencil}/>
  <View style={s.cardFooter}>
    <Text style={s.secondary} numberOfLines={2}>
      {card.title}
    </Text>
    {card.media
      ? (
        <Text style={s.context}>
          {card.media === "photo"
            ? "Photo attached"
            : "Audio attached"}
        </Text>
      )
      : null}
  </View>
</Paper><SketchOutline radius={28}/></View>);
}
function StatePaper({height,children}:{height:number;children:import('react').ReactNode}) {
 const {pencil,colors}=useAppearance();
 const dimensions=useWindowDimensions();
 const top=pencil?Math.max(24,Math.min(132,(dimensions.height-height-190)/2)):0;
 return <View style={{height,marginHorizontal:pencil?32:0,marginTop:top}}>
   {pencil?[-5,5].map(angle=><View key={angle} pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill,{backgroundColor:colors.white,borderRadius:42,transform:[{rotate:angle+'deg'},{translateX:angle>0?7:-7}]}]}><SketchOutline radius={28}/></View>):null}
   <SketchBox style={{height}} radius={28}><ScrollView nestedScrollEnabled contentContainerStyle={{padding:pencil?24:16,gap:pencil?20:8,flexGrow:1,justifyContent:pencil?'center':undefined}}>{children}</ScrollView></SketchBox>
 </View>;
}
const useStyles = createThemedStyles(({ colors, fonts, pencil }) => StyleSheet.create({
  page: { paddingHorizontal: 20, gap: 12 },
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heading: {
    fontFamily: pencil?fonts.clean:fonts.serif,
    fontSize: 22,
    lineHeight: 29,
    textAlign:"center",
    marginBottom:pencil?30:12,marginTop:pencil?26:0,
    color: colors.ink,
  },
  paper: {
    backgroundColor: colors.paper,
    borderRadius: pencil?42:28,
    padding: pencil?22:16,
    gap: 8,
    overflow: "hidden",
  },
  passage: { flex: 1 },
  quote: {
    fontFamily: fonts.serif,
    fontSize: pencil?20:18,
    lineHeight: pencil?27:26,
    color: colors.ink,
  },
  context: {
    fontFamily: pencil?fonts.clean:fonts.sans,
    fontSize: pencil?12:14,
    lineHeight: 20,
    color: colors.muted,
  },
  cardFooter: { gap: 5 },
  secondary: {
    fontFamily: pencil?fonts.clean:fonts.medium,
    fontSize: 14,
    lineHeight: 21,
    color: colors.ink,
  },
  progress: {
    textAlign:pencil?"center":undefined,marginTop:pencil?24:undefined,
    fontFamily: fonts.medium,
    fontSize: pencil?14:12,
    lineHeight: 18,
    color: colors.muted,
  },
  forget: { alignItems: "center",marginTop:pencil?8:0 },
  lockTitle: {
    textAlign:pencil?"center":undefined,
    fontFamily: fonts.serif,
    fontSize: 22,
    lineHeight: 29,
    color: colors.ink,
  },
  tileTitle:{fontFamily:fonts.display,fontSize:pencil?17:20,lineHeight:pencil?24:26,color:colors.ink},
  tile: {paddingVertical:pencil?10:16,gap:pencil?5:8,backgroundColor:'transparent'},
  tileBody: {
    fontFamily: fonts.sans,
    fontSize: pencil?14:16,
    lineHeight: pencil?20:23,
    color: colors.ink,
  },
  empty: {
    fontFamily: fonts.sans,
    fontSize: 16,
    lineHeight: 23,
    color: colors.muted,
    paddingVertical: 28,
  },
  undo: {
    backgroundColor: colors.soft,
    borderRadius: 12,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  undoMessage: {
    fontFamily: fonts.sans,
    fontSize: 13,
    lineHeight: 20,
    color: colors.ink,
    flex: 1,
  },
}));
