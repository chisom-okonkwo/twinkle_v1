import { randomUUID } from "expo-crypto";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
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
import { AppBottomNav, AppHeader, Bloom } from "../components/app-chrome";
import { fonts } from "../components/design/tokens";
import { Icon } from "../components/design/icons";
import {
  colors,
  design,
  IconButton,
  Page,
} from "../components/design/primitives";
import { FlashbackCard } from "../components/flashback-card";
import { Action, Message, styles } from "../components/ui";
import { TextAction } from "../components/note-ui";
import {
  type DiscoveryItem,
  type DiscoveryRequest,
  dismissDiscovery,
  nextDiscovery,
} from "../lib/discovery";
import { useAuth } from "../providers/auth-provider";
export default function VibeRoute() {
  const { session } = useAuth();
  return session
    ? <Vibe key={session.user.id} userId={session.user.id} />
    : null;
}
function Vibe({ userId }: { userId: string }) {
  const [sessionId, setSessionId] = useState(() => randomUUID()),
    [topic, setTopic] = useState("");
  const [item, setItem] = useState<DiscoveryItem | null>(null),
    [loading, setLoading] = useState(false),
    [finished, setFinished] = useState(false);
  const [seen, setSeen] = useState<string[]>([]),
    [mode, setMode] = useState<DiscoveryRequest["mode"]>("surprise"),
    [error, setError] = useState<string | null>(null);
  const last = useRef<DiscoveryRequest | null>(null),
    active = useRef(false),
    busy = useRef(false),
    generation = useRef(0),
    controller = useRef<AbortController | null>(null);
  const cancel = useCallback(() => {
    generation.current++;
    controller.current?.abort();
    busy.current = false;
  }, []);
  const run = useCallback(async (request: DiscoveryRequest) => {
    cancel();
    const current = generation.current, abort = new AbortController();
    controller.current = abort;
    busy.current = true;
    setLoading(true);
    setItem(null);
    setError(null);
    setMode(request.mode);
    try {
      const result = await nextDiscovery(request, abort.signal);
      if (active.current && current === generation.current) {
        setItem(result);
        setFinished(true);
        if (result) {
          setSeen((previous) =>
            previous.includes(result.note_id)
              ? previous
              : [...previous, result.note_id]
          );
        }
      }
    } catch {
      if (active.current && current === generation.current) {
        setError(
          "Couldn’t discover a thought. Check your connection and try again.",
        );
      }
    } finally {
      if (active.current && current === generation.current) {
        busy.current = false;
        setLoading(false);
      }
    }
  }, [cancel]);
  useFocusEffect(useCallback(() => {
    active.current = true;
    if (last.current) void run(last.current);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active" && last.current) void run(last.current);
      else if (state !== "active") cancel();
    });
    return () => {
      active.current = false;
      cancel();
      listener.remove();
    };
  }, [run, cancel]));
  function start(
    nextMode: DiscoveryRequest["mode"],
    value = topic,
    round = sessionId,
  ) {
    if (busy.current) return;
    const request = {
      mode: nextMode,
      topic: nextMode === "topic" ? value.trim() : "",
      sessionId: round,
      requestId: randomUUID(),
    };
    last.current = request;
    void run(request);
  }
  async function dismiss() {
    if (!item || busy.current) return;
    busy.current = true;
    setLoading(true);
    const current = generation.current;
    try {
      await dismissDiscovery(userId, item.request_id);
      if (!active.current || current !== generation.current) return;
      busy.current = false;
      setLoading(false);
      start(last.current?.mode ?? "surprise", last.current?.topic ?? "");
    } catch {
      if (active.current && current === generation.current) {
        busy.current = false;
        setLoading(false);
        setError("This thought could not be skipped. Please retry.");
      }
    }
  }
  const exhausted = finished && !item && !loading && !error &&
    mode === "surprise" && seen.length > 0;
  function anotherRound() {
    const round = randomUUID();
    setSessionId(round);
    setSeen([]);
    start("surprise", "", round);
  }
  return (
    <Page>
      <AppHeader />
      <ScrollView
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={s.intro}>
          <Text style={[design.eyebrow, { textAlign: "center" }]}>
            A LITTLE WANDER THROUGH YOUR MIND
          </Text>
          <Text style={s.heading}>
            Meet a thought, again<Text style={{ color: "#929c7a" }}>.</Text>
          </Text>
          <Text style={[design.muted, { textAlign: "center" }]}>
            Something you weren’t looking for. Maybe just what you needed.
          </Text>
        </View>
        {item
          ? (
            <>
              <View style={s.stack}>
                <View style={s.backPaper} />
                <View style={s.middlePaper} />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Revisit ${item.title}`}
                  onPress={() =>
                    router.push({
                      pathname: "/note",
                      params: { id: item.note_id },
                    })}
                  style={({ pressed }) => [s.card, pressed && design.pressed]}
                >
                  <View
                    style={{ alignItems: "center", gap: 18, marginBottom: 6 }}
                  >
                    <Bloom size={37} color="#9a9e7c" />
                    <Text style={s.deckLabel}>A THOUGHT TO MEET AGAIN</Text>
                  </View>
                  <Text style={s.date}>
                    {new Date(item.created_at).toLocaleDateString(undefined, {
                      month: "long",
                      day: "numeric",
                      year: "numeric",
                    })}
                    {item.capture_method === "image"
                      ? " · Photo"
                      : item.capture_method === "audio"
                      ? " · Audio"
                      : ""}
                  </Text>
                  <Text style={s.noteTitle} numberOfLines={4}>
                    {item.title}
                  </Text>
                  <Text style={s.noteBody} numberOfLines={6}>
                    {item.preview}
                  </Text>
                  <View style={s.revisit}>
                    <Text style={s.revisitText}>Open original note</Text>
                    <Icon name="arrow" size={18} color={colors.green} />
                  </View>
                </Pressable>
              </View>
              <View
                style={[design.row, {
                  justifyContent: "space-between",
                  marginVertical: 10,
                }]}
              >
                <TextAction
                  title="Pass for now"
                  disabled={loading}
                  onPress={() => void dismiss()}
                />
                <IconButton
                  name="shuffle"
                  label="Discover another thought"
                  disabled={loading}
                  onPress={() =>
                    start(
                      last.current?.mode ?? "surprise",
                      last.current?.topic ?? "",
                    )}
                  style={{
                    backgroundColor: colors.accent,
                    borderWidth: 1,
                    borderColor: "#dee4d1",
                  }}
                />
              </View>
            </>
          )
          : loading
          ? (
            <ActivityIndicator
              accessibilityLabel="Finding a thought to rediscover"
              color={colors.green}
            />
          )
          : finished && !error
          ? (
            <View style={styles.card}>
              <Text style={styles.label}>
                {mode === "topic"
                  ? "No more thoughts for this topic"
                  : exhausted
                  ? "You’ve explored this round"
                  : "Nothing to rediscover just yet"}
              </Text>
              <Text style={design.muted}>
                {mode === "topic"
                  ? "Try another idea or source name. Recently seen and excluded notes get some space."
                  : exhausted
                  ? "Start another round, or explore a topic."
                  : "Try a topic, or come back after capturing a little more."}
              </Text>
            </View>
          )
          : null}
        <Message text={error} error />
        {error
          ? (
            <TextAction
              title="Try again"
              disabled={loading}
              onPress={() => {
                if (!busy.current && last.current) void run(last.current);
              }}
            />
          )
          : null}
        {!item
          ? (
            <Action
              title={exhausted ? "Start another round" : "Surprise me"}
              disabled={loading}
              onPress={() => exhausted ? anotherRound() : start("surprise")}
            />
          )
          : null}
        <View style={s.topic}>
          <Icon name="search" size={19} color={colors.muted} />
          <TextInput
            accessibilityLabel="Optional topic to explore"
            placeholder="Explore a topic, source, or idea"
            placeholderTextColor={colors.muted}
            value={topic}
            onChangeText={setTopic}
            maxLength={200}
            editable={!loading}
            style={s.topicInput}
            returnKeyType="search"
            onSubmitEditing={() => {
              if (/[\p{L}\p{N}]/u.test(topic)) start("topic");
            }}
          />
        </View>
        <Action
          secondary
          title="Explore this topic"
          disabled={loading || !/[\p{L}\p{N}]/u.test(topic)}
          onPress={() => start("topic")}
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/themes")}
          style={(
            { pressed },
          ) => [styles.card, s.themeCard, pressed && design.pressed]}
        >
          <View style={design.row}>
            <Icon name="sparkles" color={colors.green} />
            <Text style={[styles.label, { marginLeft: 12, flex: 1 }]}>
              Themes in your notes
            </Text>
            <Icon name="chevron" color={colors.muted} size={16} />
          </View>
          <Text style={design.muted}>
            Explore shared ideas and revisit your thinking across time.
          </Text>
        </Pressable>
        <FlashbackCard userId={userId} showPreferences={false} />
      </ScrollView>
      <AppBottomNav active="Serendipity" />
    </Page>
  );
}
const s = StyleSheet.create({
  scroll: { paddingHorizontal: 24, paddingBottom: 220, gap: 16 },
  intro: { paddingTop: 32, paddingBottom: 22, gap: 14 },
  heading: {
    fontFamily: fonts.serif,
    fontSize: 34,
    lineHeight: 44,
    letterSpacing: -1.1,
    textAlign: "center",
    color: colors.ink,
  },
  stack: { marginHorizontal: 4, marginTop: 7 },
  backPaper: {
    position: "absolute",
    top: -13,
    bottom: 10,
    left: 16,
    right: 16,
    borderRadius: 13,
    backgroundColor: "#eeece0",
    transform: [{ rotate: "-4deg" }],
  },
  middlePaper: {
    position: "absolute",
    top: -5,
    bottom: 4,
    left: 6,
    right: 5,
    borderRadius: 13,
    backgroundColor: "#e9edde",
    transform: [{ rotate: "3deg" }],
  },
  card: {
    borderRadius: 13,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: "#e6dfcd",
    padding: 27,
    gap: 16,
  },
  date: {
    fontFamily: fonts.sans,
    textAlign: "center",
    fontSize: 11,
    color: "#8a826e",
  },
  deckLabel: {
    fontFamily: fonts.medium,
    fontSize: 9,
    letterSpacing: 1.4,
    color: "#8b806b",
    textAlign: "center",
  },
  noteTitle: {
    color: "#575c46",
    fontFamily: fonts.serif,
    textAlign: "center",
    fontSize: 27,
    lineHeight: 38,
    letterSpacing: -0.6,
  },
  noteBody: {
    fontFamily: fonts.sans,
    textAlign: "center",
    color: "#817966",
    fontSize: 14,
    lineHeight: 24,
  },
  revisit: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderColor: colors.line,
    paddingTop: 19,
    marginTop: 6,
  },
  revisitText: { fontFamily: fonts.medium, color: colors.green, fontSize: 13 },
  topic: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#fffefa",
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
    borderRadius: 14,
  },
  topicInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    fontSize: 14,
    fontFamily: fonts.sans,
    color: colors.ink,
    outlineWidth: 0,
  },
  themeCard: { marginTop: 14, gap: 12 },
});
