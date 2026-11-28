import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useAuth } from "../providers/auth-provider";
import { useCaptureConnections } from "../providers/capture-connections-provider";
import { type NoteSummary, readCollection } from "../lib/collection";
import {
  type HomeDiscovery,
  readHomeDiscovery,
  respondHomeDiscovery,
} from "../lib/home-discovery";
import { notePresentation } from "../lib/note-title";
import { accountName, AppBottomNav, AppHeader, Bloom } from "./app-chrome";
import { Icon } from "./design/icons";
import { colors, design, Page } from "./design/primitives";
import { fonts } from "./design/tokens";
import { Message } from "./ui";
import { TextAction } from "./note-ui";
import { RelatedNotesPanel } from "./related-notes-panel";

export function HomeOverview({ userId }: { userId: string }) {
  const { session } = useAuth();
  const { saved } = useCaptureConnections();
  const [notes, setNotes] = useState<NoteSummary[]>([]),
    [discovery, setDiscovery] = useState<HomeDiscovery | null>(null);
  const [loading, setLoading] = useState(true),
    [notesError, setNotesError] = useState<string | null>(null),
    [themeError, setThemeError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null),
    generation = useRef(0),
    active = useRef(false);
  const load = useCallback(async () => {
    controller.current?.abort();
    const version = ++generation.current;
    const abort = new AbortController();
    controller.current = abort;
    setLoading(true);
    setDiscovery(null);
    const current = () => active.current && version === generation.current;
    // A slow or failed connection snapshot must not hold up ordinary notes.
    const collection = readCollection("all", "", 0, abort.signal).then(
      (result) => {
        if (!current()) return;
        setNotes(result.items.slice(0, 4));
        setNotesError(null);
      },
    ).catch(() => {
      if (current()) {
        setNotesError(
          "Your recent notes could not be loaded. Please retry.",
        );
      }
    }).finally(() => {
      if (current()) setLoading(false);
    });
    const discoveries = readHomeDiscovery(undefined, abort.signal).then(
      (result) => {
        if (!current()) return;
        setDiscovery(
          result.discovery,
        );
        setThemeError(null);
      },
    ).catch(() => {
      if (!current()) return;
      setDiscovery(null);
      setThemeError(
        "Saved connections could not be loaded. Your notes still work.",
      );
    });
    await Promise.allSettled([collection, discoveries]);
  }, []);
  useFocusEffect(useCallback(() => {
    active.current = true;
    void load();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
      else {
        generation.current++;
        controller.current?.abort();
      }
    });
    return () => {
      active.current = false;
      generation.current++;
      controller.current?.abort();
      listener.remove();
    };
  }, [load]));
  useEffect(() => {
    if (!discovery || !active.current || AppState.currentState !== "active") {
      return;
    }
    // Presentation history never starts AI processing or blocks ordinary notes.
    const abort = new AbortController();
    void respondHomeDiscovery(discovery.id, "shown", abort.signal).catch(
      () => {},
    );
    return () => abort.abort();
  }, [discovery]);
  const name = accountName(session?.user.user_metadata);
  return (
    <Page>
      <AppHeader />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.content}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() => void load()}
            tintColor={colors.green}
          />
        }
      >
        <View style={s.heading}>
          <Text style={design.eyebrow}>YOUR MIND, A LITTLE CLEARER</Text>
          <Text style={s.greeting} accessibilityRole="header">
            Hello{name ? `, ${name}` : ", there"}
            <Text style={{ color: "#929c7a" }}>.</Text>
          </Text>
          <Text style={s.subtitle}>Let’s see what’s been on your mind.</Text>
        </View>
        <View style={s.insight}>
          <Image
            source={require("../../assets/still/room-to-grow.png")}
            style={s.art}
            accessible={false}
          />
          <View style={[design.row, { gap: 8 }]}>
            <Bloom size={20} color="#81778d" />
            <Text style={s.insightLabel}>
              {discovery
                ? "A THREAD WORTH FOLLOWING"
                : "A LITTLE SPACE FOR YOUR THOUGHTS"}
            </Text>
          </View>
          <Text
            style={[s.insightTitle, s.compactTitle]}
            numberOfLines={discovery ? 4 : 3}
          >
            {discovery
              ? discovery.card_text
              : "A little room for what’s on your mind."}
          </Text>
          {!discovery
            ? (
              <Text style={s.insightBody}>
                Save a thought or revisit an old one.
              </Text>
            )
            : null}
          {discovery
            ? (
              <View style={[design.row, { gap: 8, marginTop: 18 }]}>
                <Icon name="notes" size={18} color="#8e8597" />
                <Text style={s.sourceCount}>
                  Connected across {discovery.sources.length} of your notes
                </Text>
              </View>
            )
            : null}
          <Pressable
            accessibilityRole="button"
            style={(
              { pressed },
            ) => [s.insightAction, pressed && design.pressed]}
            onPress={() =>
              router.push(
                discovery
                  ? {
                    pathname: "/home-discovery",
                    params: { id: discovery.id },
                  }
                  : "/vibe",
              )}
          >
            <Text style={s.insightActionText}>
              {discovery ? "Explore the connection" : "Explore your thoughts"}
            </Text>
            <Icon name="arrow" size={18} color="#675975" />
          </Pressable>
        </View>
        {themeError
          ? (
            <>
              <Message text={themeError} />
              <TextAction
                title="Retry saved connections"
                onPress={() => void load()}
                disabled={loading}
              />
            </>
          )
          : null}
        {saved?.userId === userId
          ? (
            <RelatedNotesPanel
              key={`${saved.id}:${saved.updatedAt}`}
              userId={userId}
              noteId={saved.id}
              capture
            />
          )
          : null}
        <View style={s.recentHeading}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={s.sectionTitle}>Right where you left off</Text>
            <Text style={s.small}>A few thoughts, still unfolding.</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.navigate("/notes")}
            style={s.allNotes}
          >
            <Text style={s.allText}>All notes</Text>
            <Icon name="arrow" size={17} color={colors.green} />
          </Pressable>
        </View>
        <Message text={notesError} error />
        {notesError
          ? (
            <TextAction
              title="Retry recent notes"
              onPress={() => void load()}
              disabled={loading}
            />
          )
          : null}
        {loading && !notes.length
          ? (
            <ActivityIndicator
              color={colors.green}
              accessibilityLabel="Loading your recent notes"
            />
          )
          : notes.map((note) => {
            const presentation = notePresentation(note);
            return (
              <Pressable
                key={note.id}
                accessibilityRole="button"
                accessibilityLabel={`Open note: ${presentation.title}`}
                onPress={() =>
                  router.push({ pathname: "/note", params: { id: note.id } })}
                style={(
                  { pressed },
                ) => [s.recentRow, pressed && design.pressed]}
              >
                <View
                  style={[s.noteIcon, {
                    backgroundColor: note.has_photo
                      ? "#e7ecdf"
                      : note.has_audio
                      ? "#f0e5e9"
                      : "#f2eddf",
                  }]}
                >
                  <Icon
                    name={note.has_photo
                      ? "image"
                      : note.has_audio
                      ? "mic"
                      : "text"}
                    size={19}
                    color={colors.green}
                  />
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <Text style={s.noteTitle} numberOfLines={1}>
                    {presentation.title}
                  </Text>
                  <Text style={s.preview} numberOfLines={1}>
                    {presentation.preview || (note.has_photo || note.has_audio
                      ? "An attached moment worth keeping."
                      : note.content)}
                  </Text>
                  <Text style={s.small}>
                    {new Date(note.updated_at).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}
                  </Text>
                </View>
                <Icon name="chevron" size={16} color={colors.faint} />
              </Pressable>
            );
          })}
        {!loading && !notesError && !notes.length
          ? (
            <Text style={s.subtitle}>
              A little quiet here. Tap + to keep your first thought.
            </Text>
          )
          : null}
        <Text style={s.footer}>
          You don’t have to hold it all in your head.
        </Text>
      </ScrollView>
      <AppBottomNav active="Home" />
    </Page>
  );
}
const s = StyleSheet.create({
  content: { paddingHorizontal: 22, paddingTop: 30, paddingBottom: 215 },
  heading: { gap: 10, marginBottom: 25 },
  greeting: {
    fontFamily: fonts.serif,
    fontSize: 38,
    lineHeight: 49,
    letterSpacing: -1.6,
    color: colors.ink,
  },
  subtitle: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 23,
    color: colors.muted,
  },
  insight: {
    backgroundColor: colors.lilac,
    borderWidth: 1,
    borderColor: "#e4deec",
    borderRadius: 12,
    padding: 24,
    height: 345,
    overflow: "hidden",
  },
  art: {
    position: "absolute",
    width: 210,
    height: 198,
    right: -80,
    top: 125,
    opacity: 0.29,
  },
  insightLabel: {
    fontFamily: fonts.medium,
    fontSize: 9,
    letterSpacing: 1.1,
    color: "#81778d",
  },
  insightTitle: {
    fontFamily: fonts.serif,
    fontSize: 28,
    lineHeight: 40,
    letterSpacing: -0.65,
    color: colors.lilacInk,
    marginTop: 18,
  },
  compactTitle: { flex: 1, fontSize: 26, lineHeight: 34 },
  insightBody: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 24,
    color: "#766d80",
    marginTop: 14,
    maxWidth: 350,
  },
  sourceCount: {
    fontFamily: fonts.sans,
    fontSize: 12,
    color: "#81758d",
    flexShrink: 1,
  },
  insightAction: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
    backgroundColor: "#fffdfa",
    borderWidth: 1,
    borderColor: "#e0d9e7",
    borderRadius: 7,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 20,
  },
  insightActionText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: "#675975",
  },
  recentHeading: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    marginTop: 30,
    marginBottom: 18,
  },
  sectionTitle: {
    fontFamily: fonts.serif,
    fontSize: 21,
    color: colors.ink,
    letterSpacing: -0.4,
  },
  small: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted },
  allNotes: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    minHeight: 44,
  },
  allText: { fontFamily: fonts.medium, fontSize: 12, color: colors.green },
  recentRow: {
    borderTopWidth: 1,
    borderColor: colors.line,
    paddingVertical: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
  },
  noteIcon: {
    width: 43,
    height: 47,
    borderRadius: 10,
    justifyContent: "center",
    alignItems: "center",
  },
  noteTitle: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
  preview: { fontFamily: fonts.sans, fontSize: 12, color: colors.muted },
  footer: {
    textAlign: "center",
    fontFamily: fonts.italic,
    fontSize: 12,
    color: colors.muted,
    marginTop: 35,
    lineHeight: 21,
  },
});
