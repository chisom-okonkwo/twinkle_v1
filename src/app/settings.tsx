import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { BackHeader } from "../components/app-chrome";
import {
  colors,
  design,
  Page,
  SheetRow,
} from "../components/design/primitives";
import { ContextPreferences } from "../components/context-preferences";
import { Action, errorMessage, Message, styles } from "../components/ui";
import { getSupabase } from "../lib/supabase";
import {
  clearRecallNotifications,
  unregisterRecallDevice,
} from "../lib/recall-notifications";
import { useAuth } from "../providers/auth-provider";
export default function SettingsRoute() {
  const { session } = useAuth();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  const active = useRef(false);
  useFocusEffect(useCallback(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []));
  async function signOut() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await unregisterRecallDevice();
      await clearRecallNotifications();
      const result = await getSupabase().auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
    } catch (cause) {
      if (active.current) {
        setError(errorMessage(cause));
        setBusy(false);
      }
    }
  }
  return session
    ? (
      <Page>
        <BackHeader title="Your little space" />
        <ScrollView
          contentContainerStyle={{ padding: 24, paddingBottom: 45, gap: 24 }}
        >
          <View style={{ gap: 8 }}>
            <Text style={design.eyebrow}>YOUR ACCOUNT</Text>
            <Text selectable style={styles.label}>
              {session.user.email ?? "Signed in"}
            </Text>
            <Text style={design.muted}>
              Your thoughts and original media stay private to your account.
            </Text>
          </View>
          <View style={styles.card}>
            <Text style={styles.label}>A little intelligence</Text>
            <ContextPreferences userId={session.user.id} />
          </View>
          <View style={styles.card}>
            <SheetRow
              icon="sparkles"
              title="Flashback preferences"
              onPress={() => router.push("/recall-settings")}
            />
            <Text style={design.muted}>
              Choose how often Twinkle invites you to revisit a thought.
            </Text>
          </View>
          <View style={styles.card}>
            <SheetRow
              icon="text"
              title="Import notes"
              onPress={() => router.push("/import")}
            />
            <Text style={design.muted}>
              Bring text, Markdown, and selected Google Keep files into your
              notes.
            </Text>
          </View>
          <View style={styles.card}>
            <SheetRow
              icon="bookmark"
              title="Reading tray"
              onPress={() =>
                router.navigate({ pathname: "/vibe", params: { view: "tray" } })}
            />
            <SheetRow
              icon="shuffle"
              title="Hidden from Bursts"
              onPress={() =>
                router.navigate({ pathname: "/vibe", params: { view: "hidden" } })}
            />
            <SheetRow
              icon="sparkles"
              title="Themes in your notes"
              onPress={() => router.push("/themes")}
            />
            <SheetRow
              icon="calendar"
              title="Flashbacks"
              onPress={() =>
                router.navigate({
                  pathname: "/vibe",
                  params: { view: "flashbacks" },
                })}
            />
          </View>
          <Message text={error} error />
          <Action
            title={busy ? "Signing out…" : "Sign out"}
            secondary
            disabled={busy}
            onPress={() => void signOut()}
          />
          <Text
            style={{ textAlign: "center", color: colors.muted, fontSize: 12 }}
          >
            twinkle · a little space for your thoughts
          </Text>
        </ScrollView>
      </Page>
    )
    : null;
}
