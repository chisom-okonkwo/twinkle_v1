import {
  AudioModule,
  RecordingPresets,
  setAudioModeAsync,
  useAudioRecorder,
} from "expo-audio";
import { openSettings } from "expo-linking";
import { useEffect, useRef, useState } from "react";
import { AppState, Platform, Text, View } from "react-native";
import { IconButton } from "./design/primitives";
import { TextAction } from "./note-ui";
import { useAppearance } from "./design/appearance";
import {
  type CaptureDraft,
  discardDraft,
  localAsset,
  processCapture,
  removeLocalAsset,
  stageCapture,
} from "../lib/captures";
import { twinStatus } from "../lib/twin";

/** Explicit, short question recording. It never enters notes or the attachment-save flow. */
export function TwinVoiceQuestion(
  { userId, disabled, onTranscript, onBusy }: {
    userId: string;
    disabled: boolean;
    onTranscript: (value: string) => void;
    onBusy: (busy: boolean) => void;
  },
) {
  const { colors, fonts } = useAppearance();
  const [recording, setRecording] = useState(false),
    [working, setWorking] = useState(false),
    [error, setError] = useState<string | null>(null),
    [permissionBlocked, setPermissionBlocked] = useState(false);
  const alive = useRef(true),
    inFlight = useRef(false),
    handled = useRef<string | null>(null),
    cancel = useRef<AbortController | null>(null),
    temporary = useRef<CaptureDraft | null>(null),
    recordingRef = useRef(false);
  const finish = useRef<(uri: string) => Promise<void>>(async () => {});
  const recorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    bitRate: 96000,
    numberOfChannels: 1,
  }, (state) => {
    if (state.isFinished && state.url) void finish.current(state.url);
  });
  useEffect(() => {
    finish.current = async (uri) => {
      if (handled.current === uri) return;
      handled.current = uri;
      recordingRef.current = false;
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      let draft: CaptureDraft | undefined;
      try {
        const asset = await localAsset(
          uri,
          "audio",
          Platform.OS === "web" ? "audio/webm" : "audio/mp4",
          true,
        );
        draft = {
          asset,
          processed: false,
          warnings: [],
          remoteAttempted: true,
        };
        temporary.current = draft;
        if (!alive.current || !inFlight.current) {
          removeLocalAsset(asset);
          return;
        }
        setRecording(false);
        setWorking(true);
        const settings = await twinStatus();
        if (!settings.enabled || !settings.ai_enabled) {
          throw new Error("AI processing is off.");
        }
        const controller = new AbortController();
        cancel.current = controller;
        draft.record = await stageCapture(userId, draft, {
          signal: controller.signal,
        });
        const result = await processCapture(draft.record.id, controller.signal);
        if (alive.current && !controller.signal.aborted) {
          onTranscript(result.text.slice(0, 600));
          if (result.text.length > 600) {
            setError(
              "The first 600 characters are in the question. Review before asking Twin.",
            );
          }
        }
      } catch {
        if (alive.current) {
          setError(
            "The question could not be transcribed. You can type it instead.",
          );
        }
      } finally {
        if (draft) {
          await discardDraft(draft).catch(() => {
            removeLocalAsset(draft!.asset);
          });
        }
        temporary.current = null;
        inFlight.current = false;
        if (alive.current) {
          setRecording(false);
          setWorking(false);
          onBusy(false);
        }
      }
    };
  }, [userId, onTranscript, onBusy]);
  useEffect(() => {
    alive.current = true;
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        inFlight.current = false;
        cancel.current?.abort();
        if (recordingRef.current) void recorder.stop().catch(() => {});
      }
    });
    return () => {
      alive.current = false;
      inFlight.current = false;
      cancel.current?.abort();
      listener.remove();
      if (recordingRef.current) void recorder.stop().catch(() => {});
      if (temporary.current) {
        void discardDraft(temporary.current).catch(() => {});
      }
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    };
  }, [recorder]);
  async function start() {
    if (disabled || inFlight.current) return;
    inFlight.current = true;
    onBusy(true);
    setError(null);
    setPermissionBlocked(false);
    handled.current = null;
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setPermissionBlocked(!permission.canAskAgain);
        throw new Error(
          "Microphone access is off. Allow it in device settings, or type your question.",
        );
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldPlayInBackground: false,
      });
      await recorder.prepareToRecordAsync();
      recordingRef.current = true;
      recorder.record({ forDuration: 60 });
      setRecording(true);
    } catch (cause) {
      inFlight.current = false;
      onBusy(false);
      setError(
        cause instanceof Error ? cause.message : "Recording could not start.",
      );
    }
  }
  async function stop() {
    try {
      await recorder.stop();
      if (recorder.uri) await finish.current(recorder.uri);
    } catch {
      inFlight.current = false;
      onBusy(false);
      setRecording(false);
      setError("Recording was interrupted. Please try again.");
    }
  }
  return (
    <View style={{ gap: 6, maxWidth: 260 }}>
      <IconButton
        name={recording ? "stop" : "mic"}
        label={recording
          ? "Stop and transcribe question"
          : working
          ? "Transcribing question"
          : "Record a question, up to one minute"}
        disabled={!recording && (disabled || working)}
        onPress={() => void (recording ? stop() : start())}
      />
      {recording || working
        ? (
          <Text
            accessibilityLiveRegion="polite"
            style={{
              fontFamily: fonts.clean,
              fontSize: 12,
              color: colors.muted,
            }}
          >
            {recording
              ? "Tap stop when finished"
              : "Preparing transcript to review…"}
          </Text>
        )
        : null}
      {error
        ? (
          <Text
            style={{
              fontFamily: fonts.clean,
              fontSize: 12,
              color: colors.muted,
            }}
          >
            {error}
          </Text>
        )
        : null}
      {permissionBlocked
        ? (
          <TextAction
            title="Microphone settings"
            onPress={() => void openSettings()}
          />
        )
        : null}
    </View>
  );
}
