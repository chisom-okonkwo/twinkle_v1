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
import { colors, design, Page } from "./design/primitives";
import { fonts } from "./design/tokens";
import { TextAction } from "./note-ui";
import { Action, Message } from "./ui";
import { BurstSwipe } from "./burst-swipe";
import { FlashbackCard } from "./flashback-card";
import { burstLayout } from "../lib/burst-gesture";
import {
  type BurstRequest,
  type BurstSaved,
  type BurstsSnapshot,
  readBursts,
  readBurstSaved,
} from "../lib/bursts";
import { listenForBurstChanges } from "../lib/burst-subscription";
import { getSupabase } from "../lib/supabase";

export function BurstsScreen({ userId }: { userId: string }) {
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
  const dimensions = useWindowDimensions(),
    layout = burstLayout(
      dimensions.width,
      dimensions.height,
      dimensions.fontScale,
    );
  const setView = (value: string) => router.setParams({ view: value });
  const load = useCallback(async (quiet = false) => {
    if (!active.current || working.current) {
      dirty.current = true;
      return;
    }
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
    void load(loadedView.current === view && !(visibleCard.current && signalCard.current !== undefined && signalCard.current !== visibleCard.current));
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void load(loadedView.current === view);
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
    const version = generation.current;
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
          if (signalCard.current !== visibleCard.current) void load(true);
        }
      }
    }
  }
  function act(command: BurstRequest["command"], targetId?: string) {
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
  const card = snapshot?.card;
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
  return (
    <Page>
      <AppHeader />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.page}
      >
        <View style={s.toolbar}>
          {view === "deck"
            ? <Text style={s.heading} accessibilityRole="header">Bursts</Text>
            : <TextAction title="‹ Bursts" onPress={() => setView("deck")} />}
          {view === "deck"
            ? (
              <TextAction
                title={"Reading tray" +
                  (snapshot?.tray_count ? " · " + snapshot.tray_count : "")}
                onPress={() => setView("tray")}
                disabled={busy}
              />
            )
            : null}
          {view === "deck" && snapshot?.status !== "locked"
            ? (
              <TextAction
                title="Finish"
                onPress={() => act("finish")}
                disabled={busy || loading}
              />
            )
            : null}
        </View>
        {view === "deck"
          ? (
            <Text style={[design.muted, { marginBottom: 14 }]}>
              A little wander through your thoughts.
            </Text>
          )
          : (
            <Text style={s.heading} accessibilityRole="header">
              {view === "tray"
                ? "Reading tray"
                : view === "hidden"
                ? "Hidden from Bursts"
                : "Flashbacks"}
            </Text>
          )}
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
              <Text style={design.muted}>
                {view === "tray"
                  ? "A little attention, when you have room. Tap to read; swipe a tile away when you’re done for now."
                  : "These notes stay in Notes. Restore one to allow its thoughts in future Bursts."}
              </Text>
              {items.map((item) =>
                view === "hidden"
                  ? (
                    <View key={item.id} style={s.tile}>
                      <Text style={s.secondary}>{item.title}</Text>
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
                      width={Math.min(dimensions.width - 48, 552)}
                      disabled={busy || hasPending}
                      onOpen={() => open(item.note_id)}
                      onSwipe={() => act("clear", item.id)}
                    >
                      <View style={s.tile}>
                        <Text style={s.secondary}>{item.title}</Text>
                        <Text style={s.tileBody}>
                          {item.source_changed
                            ? "This thought changed in its original note. Tap to read the current version."
                            : item.quote}
                        </Text>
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
            <View style={[s.paper, { minHeight: layout.cardHeight }]}>
              <Bloom size={38} />
              <Text style={s.lockTitle}>
                A little perspective takes a few thoughts.
              </Text>
              <Text style={design.muted}>
                Bursts brings back individual thoughts you’ve saved. It opens
                once you have 50 notes with readable text.
              </Text>
              <Text
                accessibilityLabel={snapshot.eligible_count +
                  " of 50 eligible notes"}
                style={s.progress}
              >
                {snapshot.eligible_count} / 50 notes
              </Text>
            </View>
          )
          : card
          ? (
            <>
              <Text style={s.progress}>{snapshot?.position} of 10</Text>
              <View style={{ height: layout.cardHeight }}>
              {busy ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator accessibilityLabel="Opening the next thought" color={colors.green} /></View> : null}
              <BurstSwipe
                identity={card.id + ":" + gestureVersion + ":" + (error ?? "")}
                label={date + ". " + quote + ". " + card.title}
                width={Math.min(dimensions.width - 48, 552)}
                disabled={busy || hasPending}
                onOpen={() => open(card.note_id)}
                onSwipe={(direction) => act(direction, card.id)}
              >
                <View style={[s.paper, { height: layout.cardHeight }]}>
                  <Text style={s.context} numberOfLines={2}>
                    {date}
                    {card.source ? " · " + card.source : ""}
                  </Text>
                  <ScrollView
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
                  </ScrollView>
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
                </View>
              </BurstSwipe>
              </View>
              <View style={s.forget}>
                <TextAction
                  title="Forget"
                  disabled={busy || hasPending}
                  onPress={() => act("forget", card.id)}
                />
              </View>
            </>
          )
          : (
            <View style={[s.paper, { minHeight: layout.cardHeight }]}>
              <Bloom size={36} />
              <Text style={s.lockTitle}>
                {snapshot?.status === "paused"
                  ? "A little pause."
                  : snapshot?.status === "preparing"
                  ? "A few thoughts are getting ready."
                  : "Room to let things settle."}
              </Text>
              <Text style={design.muted}>
                {snapshot?.status === "paused"
                  ? "You’ve met ten thoughts. Stay a little longer, or leave it here."
                  : snapshot?.status === "preparing"
                  ? "Your available thoughts will appear here. Nothing needs to wait on AI."
                  : "There aren’t more eligible thoughts for this round. Your reading tray is here whenever you’re ready."}
              </Text>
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
              <TextAction
                title="Go to Notes"
                onPress={() => router.navigate("/notes")}
              />
            </View>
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
            <View style={s.undo} accessibilityLiveRegion="polite">
              <Text style={s.undoMessage}>{undo.message}</Text>
              <TextAction
                title="Undo"
                disabled={busy}
                onPress={() => act("undo", undo.id)}
              />
            </View>
          )
          : null}
      </ScrollView>
    </Page>
  );
}
const s = StyleSheet.create({
  page: { paddingHorizontal: 24, paddingBottom: 120, gap: 14 },
  toolbar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  heading: {
    fontFamily: fonts.serif,
    fontSize: 31,
    lineHeight: 43,
    color: colors.ink,
  },
  paper: {
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: "#e6dfcd",
    borderRadius: 14,
    padding: 24,
    gap: 18,
    overflow: "hidden",
  },
  passage: { flex: 1 },
  quote: {
    fontFamily: fonts.serif,
    fontSize: 22,
    lineHeight: 32,
    color: "#4c523f",
  },
  context: {
    fontFamily: fonts.sans,
    fontSize: 11,
    lineHeight: 18,
    color: colors.muted,
  },
  cardFooter: { gap: 5 },
  secondary: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 21,
    color: colors.ink,
  },
  progress: {
    fontFamily: fonts.medium,
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
  },
  forget: { alignItems: "center" },
  lockTitle: {
    fontFamily: fonts.serif,
    fontSize: 25,
    lineHeight: 35,
    color: colors.ink,
  },
  tile: {
    padding: 22,
    borderRadius: 12,
    gap: 12,
    backgroundColor: colors.paper,
    marginVertical: 8,
    borderWidth: 1,
    borderColor: colors.line,
  },
  tileBody: {
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 25,
    color: colors.ink,
  },
  empty: {
    fontFamily: fonts.sans,
    fontSize: 15,
    lineHeight: 25,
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
});
