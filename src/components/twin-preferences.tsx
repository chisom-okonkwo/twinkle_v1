import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Text, View } from "react-native";
import { setTwinConsent, type TwinStatus, twinStatus } from "../lib/twin";
import { useAppearance } from "./design/appearance";
import { Action, errorMessage, Message } from "./ui";
export function TwinPreferences() {
  const [status, setStatus] = useState<TwinStatus | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  const active = useRef(false);
  const { colors, fonts } = useAppearance();
  const load = useCallback(async () => {
    try {
      const s = await twinStatus();
      if (active.current) setStatus(s);
    } catch (cause) {
      if (active.current) setError(errorMessage(cause));
    }
  }, []);
  useFocusEffect(useCallback(() => {
    active.current = true;
    void load();
    return () => {
      active.current = false;
    };
  }, [load]));
  async function change(enabled: boolean, history: boolean) {
    setBusy(true);
    setError(null);
    try {
      await setTwinConsent(enabled, history);
      await load();
    } catch (cause) {
      if (active.current) setError(errorMessage(cause));
    } finally {
      if (active.current) setBusy(false);
    }
  }
  return (
    <View style={{ gap: 10, paddingVertical: 12 }}>
      <Text style={{ fontFamily: fonts.sans, fontSize: 17, color: colors.ink }}>
        Twin · {status ? status.enabled ? "On" : "Off" : "Checking…"}
      </Text>
      <Text
        style={{
          fontFamily: fonts.clean,
          fontSize: 13,
          lineHeight: 20,
          color: colors.muted,
        }}
      >
        Twin sends source text for search embeddings and selected passages for
        answers through OpenAI. It never edits your notes. Including saved notes
        prepares them gradually; disabling Twin removes its passage index.
        Ordinary notes and search stay available.
      </Text>
      {status && !status.ai_enabled
        ? (
          <Text
            style={{
              fontFamily: fonts.clean,
              fontSize: 13,
              color: colors.muted,
            }}
          >
            Enable AI context above before enabling Twin.
          </Text>
        )
        : null}
      <Action
        secondary
        title={status?.enabled ? "Disable Twin" : "Enable Twin for new notes"}
        disabled={busy || !status || !status.ai_enabled}
        onPress={() => void change(!status?.enabled, false)}
      />
      {status?.enabled && !status.history_enabled
        ? (
          <Action
            secondary
            title="Include saved notes"
            disabled={busy}
            onPress={() => void change(true, true)}
          />
        )
        : null}
      <Message text={error} error />
    </View>
  );
}
