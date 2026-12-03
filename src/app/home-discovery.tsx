import { createThemedStyles, useAppearance } from '../components/design/appearance';
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { BackHeader } from "../components/app-chrome";
import { useDesign, Page } from "../components/design/primitives";

import { TextAction } from "../components/note-ui";
import { Message } from "../components/ui";
import {
  type HomeDiscovery,
  readHomeDiscovery,
  respondHomeDiscovery,
} from "../lib/home-discovery";
import { useAuth } from "../providers/auth-provider";

export default function HomeDiscoveryRoute() {
  const design = useDesign();
  const s = useStyles();
  const { colors } = useAppearance();

  const { id } = useLocalSearchParams<{ id?: string }>();
  const { session } = useAuth();
  const [item, setItem] = useState<HomeDiscovery | null>(null);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null),
    [retry, setRetry] = useState(0);
  const active = useRef(false);
  useFocusEffect(useCallback(() => {
    void retry;
    let generation = 0, controller = new AbortController();
    active.current = true;
    const load = async () => {
      controller.abort();
      controller = new AbortController();
      const signal = controller.signal, version = ++generation;
      setItem(null);
      setLoading(true);
      setError(null);
      try {
        if (!id || !session?.user.id) return;
        const result = await readHomeDiscovery(id, signal);
        if (!active.current || version !== generation) return;
        setItem(result.discovery);
        if (result.discovery) {
          void respondHomeDiscovery(result.discovery.id, "viewed", signal)
            .catch(() => {});
        }
      } catch {
        if (active.current && version === generation) {
          setError("This connection could not be loaded. Please retry.");
        }
      } finally {
        if (active.current && version === generation) setLoading(false);
      }
    };
    void load();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
      else {
        generation++;
        controller.abort();
        setItem(null);
      }
    });
    return () => {
      active.current = false;
      generation++;
      controller.abort();
      listener.remove();
    };
  }, [id, session, retry]));
  async function feedback(action: "dismissed" | "not_useful") {
    if (!item || busy) return;
    setBusy(true);
    setError(null);
    try {
      await respondHomeDiscovery(item.id, action);
      if (active.current) router.replace("/");
    } catch {
      if (active.current) {
        setError("Your feedback could not be saved. Please retry.");
      }
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return (
    <Page>
      <BackHeader title="A connection" />
      <ScrollView contentContainerStyle={s.content}>
        {loading
          ? (
            <ActivityIndicator
              accessibilityLabel="Opening this connection"
              color={colors.green}
            />
          )
          : item
          ? (
            <>
              <Text style={design.eyebrow}>A THREAD WORTH FOLLOWING</Text>
              <Text accessibilityRole="header" style={s.title}>
                {item.card_text}
              </Text>
              <Text style={s.body}>{item.explanation}</Text>
              {item.why_now ? <Text style={s.body}>{item.why_now}</Text> : null}
              {item.uncertainty
                ? <Text style={s.caution}>{item.uncertainty}</Text>
                : null}
              <Text style={s.section}>In your own words</Text>
              {item.sources.map((source) => (
                <View key={source.note_id} style={s.source}>
                  <Text style={s.noteTitle}>{source.title}</Text>
                  <Text style={s.date}>
                    {source.captured_at
                      ? new Date(source.captured_at).toLocaleDateString(
                        undefined,
                        { year: "numeric", month: "short", day: "numeric" },
                      )
                      : "Original date unknown"}
                  </Text>
                  <Text selectable style={s.quote}>“{source.quote}”</Text>
                  {source.field !== "content"
                    ? (
                      <Text style={s.date}>
                        {({
                          title: "From the title",
                          user_context: "Context you added",
                          answer: "Your contextual answer",
                          source_name: "Confirmed source",
                          source_description: "Confirmed source description",
                        } as Record<string, string>)[source.field]}
                      </Text>
                    )
                    : null}
                  <TextAction
                    title="Open original note"
                    onPress={() =>
                      router.push({
                        pathname: "/note",
                        params: { id: source.note_id },
                      })}
                  />
                </View>
              ))}
              <Text style={s.caution}>
                A suggested reading of these notes. Their original words remain
                unchanged.
              </Text>
              <TextAction
                title="Dismiss this connection"
                disabled={busy}
                onPress={() => void feedback("dismissed")}
              />
              <TextAction
                title="This wasn’t useful"
                disabled={busy}
                onPress={() => void feedback("not_useful")}
              />
            </>
          )
          : !error
          ? (
            <>
              <Text style={s.title}>A little space for another thought.</Text>
              <Text style={s.body}>
                This connection is no longer available. Its notes may have
                changed, or it may have been hidden.
              </Text>
              <TextAction
                title="Back to Home"
                onPress={() => router.replace("/")}
              />
            </>
          )
          : null}
        <Message text={error} error />
        {error
          ? (
            <TextAction
              title="Try again"
              disabled={busy}
              onPress={() => setRetry((n) => n + 1)}
            />
          )
          : null}
      </ScrollView>
    </Page>
  );
}
const useStyles = createThemedStyles(({ colors, fonts }) => StyleSheet.create({
  content: { padding: 20, paddingBottom: 70, gap: 18 },
  title: {
    fontFamily: fonts.serif,
    fontSize: 28,
    lineHeight: 36,
    color: colors.ink,
  },
  body: {
    fontFamily: fonts.sans,
    fontSize: 17,
    lineHeight: 25,
    color: colors.muted,
  },
  caution: {
    fontFamily: fonts.sans,
    fontSize: 14,
    lineHeight: 21,
    color: colors.muted,
  },
  section: {
    fontFamily: fonts.serif,
    fontSize: 22,
    color: colors.ink,
    marginTop: 10,
  },
  source: {
    backgroundColor: colors.white,
    padding: 16,
    borderRadius: 24,
    gap: 10,
    borderWidth: 1,
    borderColor: colors.line,
  },
  noteTitle: { fontFamily: fonts.medium, fontSize: 16, color: colors.ink },
  date: { fontFamily: fonts.sans, fontSize: 14, color: colors.muted },
  quote: {
    fontFamily: fonts.sans,
    fontSize: 17,
    lineHeight: 26,
    color: colors.ink,
  },
}));
