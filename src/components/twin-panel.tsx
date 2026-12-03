import { listenForBurstChanges } from "../lib/burst-subscription";
import { getSupabase } from "../lib/supabase";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router, useFocusEffect } from "expo-router";
import { createThemedStyles, useAppearance } from "./design/appearance";
import { SketchBox } from "./design/sketch";
import { Action, errorMessage, Message } from "./ui";
import { TextAction } from "./note-ui";
import {
  askTwin,
  retryTwinIndex,
  setTwinConsent,
  type TwinPassage,
  type TwinResult,
  type TwinStatus,
  twinStatus,
  validateTwinSources,
} from "../lib/twin";
import { TwinVoiceQuestion } from "./twin-voice-question";

type Props = {
  userId: string;
  initialQuery?: string;
  noteId?: string;
  draft?: { title: string; content: string };
  onOpenNote?: (id: string) => void;
  onSettings?: () => void;
  onReturnDraft?: () => void;
};
export function TwinPanel(
  {
    userId,
    initialQuery = "",
    noteId,
    draft,
    onOpenNote,
    onSettings,
    onReturnDraft,
  }: Props,
) {
  const s = useStyles(), { colors } = useAppearance();
  const [query, setQuery] = useState(initialQuery),
    [status, setStatus] = useState<TwinStatus | null>(null),
    [scope, setScope] = useState<"note" | "collection">(
      draft ? "note" : "collection",
    );
  const [result, setResult] = useState<TwinResult | null>(null),
    [kept, setKept] = useState<TwinPassage[]>([]),
    [error, setError] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [settingsBusy, setSettingsBusy] = useState(false),
    [voiceBusy, setVoiceBusy] = useState(false),
    [sourcesOpen, setSourcesOpen] = useState(false),
    [detailsOpen, setDetailsOpen] = useState(false);
  const cancel = useRef<AbortController | null>(null),
    generation = useRef(0),
    alive = useRef(true),
    lastQuery = useRef("");
  const invalidate = useCallback(() => {
    generation.current++;
    cancel.current?.abort();
  }, []);
  const reload = useCallback(async () => {
    try {
      const value = await twinStatus();
      if (alive.current) {
        setStatus(value);
        if (!value.enabled) {
          generation.current++;
          cancel.current?.abort();
          setResult(null);
          setKept([]);
          setBusy(false);
        }
      }
    } catch (cause) {
      if (alive.current) setError(errorMessage(cause));
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void reload();
      else {
        generation.current++;
        cancel.current?.abort();
        setBusy(false);
      }
    });
    return () => {
      alive.current = false;
      invalidate();
      listener.remove();
    };
  }, [reload, invalidate]);
  // Reuse the existing owner-scoped source-change signal without changing Bursts decisions.
  useFocusEffect(useCallback(() => {
    void reload();
    let focused = true, checking = false;
    const checkedGeneration = generation.current;
    const check = async () => {
      if (
        checking || !focused || AppState.currentState !== "active" || !result
      ) return;
      checking = true;
      try {
        const ok = await validateTwinSources([...result.passages, ...kept]);
        if (
          !ok && alive.current && focused &&
          checkedGeneration === generation.current
        ) {
          setResult(null);
          setKept([]);
          setError("A source changed. Ask again for current evidence.");
        }
      } catch {
        /* Source opening still requires a successful fresh check. */
      } finally {
        checking = false;
      }
    };
    void check();
    const stop = result
      ? listenForBurstChanges(getSupabase(), userId, () => {
        void check();
        void reload();
      })
      : () => {};
    const timer = setInterval(() => {
      void check();
      void reload();
    }, 15000);
    return () => {
      focused = false;
      stop();
      clearInterval(timer);
    };
  }, [reload, result, kept, userId]));
  async function enable(history: boolean) {
    setSettingsBusy(true);
    setError(null);
    try {
      await setTwinConsent(true, history);
      await reload();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      if (alive.current) setSettingsBusy(false);
    }
  }
  async function submit(
    options: {
      question?: string;
      refine?: boolean;
      next?: boolean;
      shape?: boolean;
      alternatives?: boolean;
    } = {},
  ) {
    const question = (options.question ?? query).trim();
    if (!question || busy || voiceBusy) return;
    const version = ++generation.current;
    cancel.current?.abort();
    const controller = new AbortController();
    cancel.current = controller;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const selected = options.shape ? kept.map((p) => p.id) : undefined;
      const refine = options.refine ||
        Boolean(result && !options.question && !options.next);
      const exclude = options.alternatives ? kept.map((p) => p.id) : undefined;
      const answer = await askTwin({
        query: question,
        previous_query: refine ? lastQuery.current : undefined,
        target_id: scope === "note" ? noteId : undefined,
        draft: scope === "note" ? draft : undefined,
        anchor_draft: scope === "collection" ? draft : undefined,
        anchor_id: scope === "collection" ? noteId : undefined,
        offset: options.next ? result?.coverage.next_offset ?? 0 : 0,
        selected,
        exclude,
      }, controller.signal);
      if (!alive.current || version !== generation.current) return;
      lastQuery.current = refine
        ? `${lastQuery.current} ${question}`.slice(0, 600)
        : question;
      setResult(answer);
      setSourcesOpen(
        answer.claims.length === 0 && answer.passages.length > 0 &&
          !answer.message,
      );
      setDetailsOpen(false);
      setQuery("");
      void reload();
    } catch (cause) {
      if (
        alive.current && version === generation.current &&
        !controller.signal.aborted
      ) setError(errorMessage(cause));
    } finally {
      if (alive.current && version === generation.current) setBusy(false);
    }
  }
  async function open(p: TwinPassage) {
    try {
      if (!p.id.startsWith("d_") && !await validateTwinSources([p])) {
        setResult(null);
        setKept([]);
        throw new Error(
          "This source changed or was deleted. Ask again for current evidence.",
        );
      }
      if (p.id.startsWith("d_")) {
        onReturnDraft?.();
        return;
      }
      if (onOpenNote) onOpenNote(p.note_id);
      else router.push({ pathname: "/note", params: { id: p.note_id } });
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }
  function keep(p: TwinPassage) {
    setKept((current) =>
      current.some((x) => x.id === p.id)
        ? current.filter((x) => x.id !== p.id)
        : current.length < 8
        ? [...current, p]
        : current
    );
  }
  function broaden() {
    generation.current++;
    cancel.current?.abort();
    setBusy(false);
    setScope("collection");
    setResult(null);
    setKept([]);
    lastQuery.current = "";
    setError(null);
  }
  const aiReady = status?.enabled && status.ai_enabled;
  return (
    <View style={s.panel}>
      <Text style={s.scope}>
        {scope === "note"
          ? "This note only · current draft"
          : "Across your notes"}
      </Text>
      {scope === "note"
        ? (
          <>
            <Text style={s.meta}>
              Twin reads the title and text currently in your editor. Asking
              never saves or changes it.
            </Text>
            <TextAction title="Look across my notes" onPress={broaden} />
          </>
        )
        : null}
      {!status
        ? (
          <ActivityIndicator
            accessibilityLabel="Checking Twin settings"
            color={colors.ink}
          />
        )
        : null}
      {status && !status.ai_enabled
        ? (
          <>
            <Text style={s.body}>
              AI context is off. Your notes and ordinary search still work.
            </Text>
            <Action
              secondary
              title="AI settings"
              onPress={() =>
                onSettings ? onSettings() : router.push("/settings")}
            />
          </>
        )
        : null}
      {status?.ai_enabled && !status.enabled
        ? (
          <View style={s.section}>
            <Text style={s.body}>
              Twin can find and connect your own thoughts.
            </Text>
            <Text style={s.meta}>
              Enabling it sends source text to OpenAI for private search
              embeddings and selected excerpts for answers. Your original notes
              stay unchanged. Including saved notes prepares them gradually. You
              can disable this in Settings.
            </Text>
            <Action
              title="Enable Twin for new notes"
              disabled={settingsBusy}
              onPress={() => void enable(false)}
            />
            <Action
              secondary
              title="Enable and include saved notes"
              disabled={settingsBusy}
              onPress={() => void enable(true)}
            />
          </View>
        )
        : null}
      {aiReady
        ? (
          <>
            {status.prepared_notes < status.readable_notes ||
                status.pending_passages > 0
              ? (
                <Text style={s.meta}>
                  {status.prepared_notes} of {status.readable_notes}{" "}
                  readable notes prepared. Semantic search is catching up;
                  current keyword matches remain available.
                </Text>
              )
              : null}
            {!status.history_enabled &&
                status.readable_notes > status.prepared_notes
              ? (
                <TextAction
                  title="Include my saved notes"
                  onPress={() => void enable(true)}
                />
              )
              : null}
            {status.failed_passages > 0
              ? (
                <View style={{ gap: 8 }}>
                  <Text style={s.meta}>
                    Some semantic passages could not be prepared. Keyword search
                    still works.
                  </Text>
                  <TextAction
                    title="Retry preparing search"
                    onPress={() =>
                      void retryTwinIndex().then(reload).catch((cause) =>
                        setError(errorMessage(cause))
                      )}
                  />
                </View>
              )
              : null}
            <TextInput
              accessibilityLabel="Ask Twin about your thoughts"
              style={s.input}
              placeholder={result
                ? "Ask a follow-up…"
                : scope === "note"
                ? "What was I considering?"
                : "Find, gather, or ask about your thoughts…"}
              placeholderTextColor={colors.muted}
              value={query}
              onChangeText={setQuery}
              multiline
              maxLength={600}
              editable={!busy}
            />
            <View style={s.row}>
              <View style={{ flex: 1 }}>
                <Action
                  title={busy
                    ? "Looking through your thoughts…"
                    : result
                    ? "Ask follow-up"
                    : "Ask Twin"}
                  onPress={() => void submit()}
                  disabled={busy || voiceBusy || !query.trim()}
                />
              </View>
              <TwinVoiceQuestion
                userId={userId}
                disabled={busy}
                onTranscript={setQuery}
                onBusy={setVoiceBusy}
              />
            </View>
            {busy
              ? (
                <TextAction
                  title="Cancel"
                  onPress={() => {
                    generation.current++;
                    cancel.current?.abort();
                    setBusy(false);
                  }}
                />
              )
              : null}
            {result
              ? (
                <View style={s.section}>
                  <Text style={s.meta}>
                    {result.effective_scope}
                    {result.filters.start
                      ? ` · From ${
                        new Date(result.filters.start).toLocaleDateString()
                      }`
                      : ""}
                    {result.filters.method
                      ? ` · ${
                        result.filters.method === "image"
                          ? "Notes with photos"
                          : result.filters.method === "audio"
                          ? "Notes with recordings"
                          : "Text"
                      }`
                      : ""}
                  </Text>
                  {result.message
                    ? <Text style={s.body}>{result.message}</Text>
                    : result.insufficient
                    ? (
                      <Text style={s.body}>
                        I couldn’t identify a matching thought. Try a detail you
                        remember.
                      </Text>
                    )
                    : null}
                  {result.claims.map((claim, index) => (
                    <View key={`${index}-${claim.text}`} style={{ gap: 5 }}>
                      {claim.kind === "suggestion" &&
                          (result.operation?.form === "ideas" || index === 0)
                        ? (
                          <Text style={s.label}>
                            {index + 1}. {result.operation?.form === "ideas"
                              ? "A possible approach"
                              : "Proposed outline"}
                          </Text>
                        )
                        : null}
                      <Text style={s.body}>{claim.text}</Text>
                      <Text style={s.meta}>
                        Sources {claim.evidence.map((id) =>
                          result.passages.findIndex((p) =>
                            p.id === id
                          ) + 1
                        ).join(", ")}
                      </Text>
                    </View>
                  ))}
                  {result.limitations?.map((message) => (
                    <Text key={message} style={s.meta}>{message}</Text>
                  ))}
                  <View style={s.row}>
                    {result.passages.length
                      ? (
                        <TextAction
                          title={sourcesOpen
                            ? "Hide sources"
                            : `View sources (${result.passages.length})`}
                          onPress={() => setSourcesOpen((v) => !v)}
                        />
                      )
                      : null}
                    <TextAction
                      title={detailsOpen ? "Hide details" : "Details"}
                      onPress={() => setDetailsOpen((v) => !v)}
                    />
                  </View>
                  {!sourcesOpen
                    ? (
                      <View style={s.row}>
                        {result.passages.filter((p, i, all) =>
                          all.findIndex((x) => x.note_id === p.note_id) === i
                        ).slice(0, 4).map((p) => (
                          <TextAction
                            key={p.id}
                            title={`${p.title || "Original thought"}${
                              p.date
                                ? " · " + new Date(p.date).toLocaleDateString()
                                : ""
                            }`}
                            onPress={() => void open(p)}
                          />
                        ))}
                      </View>
                    )
                    : null}
                  {detailsOpen
                    ? (
                      <>
                        <Text style={s.meta}>
                          {scope === "note"
                            ? "Reviewed the current draft."
                            : `Reviewed ${result.coverage.reviewed_notes} distinct saved notes. Search found ${result.coverage.matched_notes} candidate matches${
                              result.draft_hash
                                ? ", with the current draft alongside them"
                                : ""
                            }.`} {result.coverage.partial
                            ? "This is a partial selection."
                            : ""}
                          {result.coverage.unknown_dates && !result.draft_hash
                            ? ` ${result.coverage.unknown_dates} notes have unknown original dates${
                              result.filters.start || result.filters.end
                                ? " and are excluded from this period"
                                : ""
                            }.`
                            : ""}
                        </Text>
                        {result.passages.some((p) =>
                            p.capture_method !== "text"
                          )
                          ? (
                            <Text style={s.meta}>
                              Media sources use available extracted text or
                              transcripts, rather than a full inspection of the
                              original media.
                            </Text>
                          )
                          : null}
                      </>
                    )
                    : null}
                  {sourcesOpen
                    ? result.passages.map((p, i) => (
                      <SketchBox key={p.id} style={s.source}>
                        <Text style={s.label}>
                          {i + 1}. {p.title || "Untitled thought"}
                        </Text>
                        <Text style={s.meta}>
                          {p.id.startsWith("d_")
                            ? "Current draft"
                            : p.date
                            ? new Date(p.date).toLocaleDateString()
                            : p.imported
                            ? "Imported · original date unknown"
                            : "Date unavailable"} ·{" "}
                          {p.field === "confirmed_source"
                            ? "Confirmed source"
                            : p.field === "user_context" || p.field === "answer"
                            ? "Your added context"
                            : "Original text"}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Open source ${i + 1}`}
                          onPress={() =>
                            void open(p)}
                        >
                          <Text style={s.quote}>{p.text}</Text>
                          {p.complete === false
                            ? (
                              <Text style={s.meta}>
                                This passage continues in the original note.
                              </Text>
                            )
                            : null}
                        </Pressable>
                        <View style={s.row}>
                          <TextAction
                            title={p.id.startsWith("d_")
                              ? "Return to this thought"
                              : "Open original note"}
                            onPress={() =>
                              void open(p)}
                          />
                          {!p.id.startsWith("d_")
                            ? (
                              <TextAction
                                title={kept.some((x) => x.id === p.id)
                                  ? "Kept"
                                  : "Keep piece"}
                                onPress={() =>
                                  keep(p)}
                              />
                            )
                            : null}
                        </View>
                      </SketchBox>
                    ))
                    : null}
                  <View style={s.row}>
                    <TextAction
                      title="Start again"
                      onPress={() => {
                        setResult(null);
                        setKept([]);
                        lastQuery.current = "";
                        setQuery("");
                      }}
                    />
                    {result.coverage.has_more &&
                        result.coverage.next_offset !== null &&
                        result.coverage.next_offset <= 480
                      ? (
                        <TextAction
                          title="Find more material"
                          onPress={() =>
                            void submit({
                              question: lastQuery.current,
                              next: true,
                            })}
                        />
                      )
                      : null}
                  </View>
                </View>
              )
              : null}
            {kept.length
              ? (
                <View style={s.section}>
                  <Text style={s.label}>
                    {kept.length} pieces kept for this exploration
                  </Text>
                  {kept.map((p) => (
                    <TextAction
                      key={p.id}
                      title={`Remove ${p.title || "untitled piece"}`}
                      onPress={() => keep(p)}
                    />
                  ))}
                  <TextAction
                    title="Find alternatives"
                    onPress={() =>
                      void submit({
                        question: lastQuery.current,
                        alternatives: true,
                      })}
                  />
                  <Action
                    secondary
                    title="Suggest an outline from these pieces"
                    disabled={busy}
                    onPress={() =>
                      void submit({
                        question:
                          `Using only these selected excerpts, suggest a short outline for: ${lastQuery.current}`
                            .slice(0, 600),
                        shape: true,
                      })}
                  />
                </View>
              )
              : null}
          </>
        )
        : null}
      <Message text={error} error />
      {error
        ? (
          <TextAction
            title="Check Twin settings"
            onPress={() => void reload()}
          />
        )
        : null}
    </View>
  );
}
const useStyles = createThemedStyles(({ colors, fonts }) =>
  StyleSheet.create({
    panel: { gap: 16, paddingBottom: 24 },
    scope: { fontFamily: fonts.medium, fontSize: 17, color: colors.ink },
    section: { gap: 14 },
    body: {
      fontFamily: fonts.sans,
      fontSize: 18,
      lineHeight: 27,
      color: colors.ink,
    },
    meta: {
      fontFamily: fonts.clean,
      fontSize: 13,
      lineHeight: 20,
      color: colors.muted,
    },
    label: { fontFamily: fonts.medium, fontSize: 15, color: colors.ink },
    input: {
      fontFamily: fonts.sans,
      fontSize: 19,
      lineHeight: 27,
      color: colors.ink,
      minHeight: 80,
      borderWidth: 1,
      borderColor: colors.boundary,
      borderRadius: 14,
      padding: 14,
      textAlignVertical: "top",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 12,
    },
    source: { gap: 12, padding: 16 },
    quote: {
      fontFamily: fonts.sans,
      fontSize: 19,
      lineHeight: 28,
      color: colors.ink,
    },
  })
);
