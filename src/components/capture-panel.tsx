import { useAppearance } from './design/appearance';
import { AudioModule, RecordingPresets, setAudioModeAsync, setIsAudioActiveAsync, useAudioPlayer, useAudioPlayerStatus, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { openSettings } from 'expo-linking';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { loadThumbnailSource } from '../lib/preview-pool';
import { microphonePermissionIssue } from '../lib/microphone-permission';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, Pressable, Platform, Text, TextInput, View } from 'react-native';
import { type CaptureAsset, type CaptureDraft, type CaptureKind, type CaptureRecord, discardDraft, downloadSource, localAsset, MAX_RECORDING_SECONDS, processCapture, prepareCapture, removeLocalAsset, sourceUrl, stageCapture, unfinishedCaptures } from '../lib/captures';
import { Confirmation, useNoteStyles, TextAction } from './note-ui';
import { Action, errorMessage, Message, useUIStyles } from './ui';
import { SketchOutline } from './design/sketch';

import { IconButton } from './design/primitives';

export function AudioPreview({ uri, onRetry }: { uri: string; onRetry: () => void }) {
  const { colors, fonts } = useAppearance();

  const player = useAudioPlayer(uri, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    if (status.isLoaded) return;
    const timer = setTimeout(() => setError('Audio could not be loaded. Reload the source and try again.'), 15000);
    return () => clearTimeout(timer);
  }, [status.isLoaded]);
  async function togglePlayback() {
    setError(null); setStarting(true);
    try {
      if (status.playing) { player.pause(); return; }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true, shouldRouteThroughEarpiece: false, interruptionMode: 'doNotMix', shouldPlayInBackground: false });
      await setIsAudioActiveAsync(true);
      if (status.didJustFinish || (status.duration > 0 && status.currentTime >= status.duration - 0.1)) await player.seekTo(0);
      player.play();
    } catch { setError('Playback could not start. Reload the source and try again.'); }
    finally { setStarting(false); }
  }
  return <View style={{ gap: 8 }}>
    <View style={{ backgroundColor: colors.white, borderRadius: 12, padding: 8, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <SketchOutline radius={12}/><IconButton name={status.playing ? 'pause' : 'play'} label={!status.isLoaded ? 'Loading audio' : status.playing ? 'Pause recording' : 'Play recording'} disabled={!status.isLoaded || starting} onPress={() => void togglePlayback()} style={{ backgroundColor: colors.white }} size={18} />
      <View accessibilityRole="progressbar" accessibilityLabel="Recording playback progress" accessibilityValue={{ min: 0, max: 100, now: status.duration > 0 ? Math.round(status.currentTime / status.duration * 100) : 0 }} style={{ flex: 1, height: 4, backgroundColor: colors.line, borderRadius: 3 }}><View style={{ width: `${Math.min(100, status.duration > 0 ? status.currentTime / status.duration * 100 : 0)}%`, height: 4, backgroundColor: colors.ink, borderRadius: 3 }} /></View>
      <Text style={{ color: colors.ink, fontFamily: fonts.sans, fontSize: 13, flexShrink:1, fontVariant: ['tabular-nums'] }}>{Math.floor(status.currentTime / 60)}:{String(Math.floor(status.currentTime % 60)).padStart(2, '0')} / {Math.floor(status.duration / 60)}:{String(Math.floor(status.duration % 60)).padStart(2, '0')}</Text>
    </View>
    <Message text={error ?? (status.error ? 'Playback failed. Reload the source and try again.' : null)} error />
    {error || status.error ? <TextAction title="Reload audio" onPress={onRetry} /> : null}
  </View>;
}
export function SourcePreview({ kind, uri, thumbnail=false, fullSize=false, onOpenImage }: { kind: string; uri: string; thumbnail?:boolean; fullSize?:boolean; onOpenImage?:(uri:string)=>void }) {
  const {pencil,colors}=useAppearance();
  const remote = /^https:\/\//.test(uri);
  const [cached, setCached] = useState<CaptureAsset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  function retryPreview() { setError(null); setCached(null); setRetry((value) => value + 1); }
  useEffect(() => {
    if (!remote) return;
    const controller = new AbortController();
    let asset: CaptureAsset | null = null;
    const download=()=>downloadSource(kind,uri,controller.signal);
    (thumbnail?loadThumbnailSource(download,controller.signal):download()).then((value) => {
      asset = value;
      if (controller.signal.aborted) removeLocalAsset(value); else setCached(value);
    }).catch(() => { if (!controller.signal.aborted) setError('The private source could not be downloaded. Check your connection or tap Reload private source.'); });
    return () => { controller.abort(); if (asset) removeLocalAsset(asset); };
  }, [kind, uri, remote, retry,thumbnail]);
  const source = remote ? cached?.uri : uri;
  if (error) return <><Message text={error} error /><TextAction title="Retry source preview" onPress={retryPreview} /></>;
  if (!source) return <ActivityIndicator accessibilityLabel="Downloading private source" color={pencil?colors.ink:"#465a39"} />;
  if(kind!=='image')return <AudioPreview key={`${source}-${retry}`} uri={source} onRetry={retryPreview}/>;
  const image=<Image key={`${source}-${retry}`} source={{uri:source}} onError={()=>setError('The photo could not be displayed. Reload the source and try again.')} accessibilityLabel="Source photograph" resizeMethod="resize" resizeMode={thumbnail?'cover':'contain'} style={thumbnail?{width:'100%',height:'100%',borderRadius:pencil?3:12}:{width:'100%',height:fullSize?'100%':240,borderRadius:12}}/>;
  return thumbnail?<Pressable accessibilityRole="button" accessibilityLabel="Open full photo" onPress={()=>onOpenImage?.(source)} style={{width:'100%',height:'100%'}}>{image}{pencil?<SketchOutline radius={3}/>:null}</Pressable>:image;
}

export function CapturePanel({ userId, draft, onDraft, onAdd, onBusy, disabled = false, excludedIds = [], request }: {
  userId: string; draft: CaptureDraft | null; disabled?: boolean; onDraft: (draft: CaptureDraft | null) => void;
  onAdd: (draft: CaptureDraft) => void; onBusy: (busy: boolean) => void; excludedIds?: string[];
  request?: { id: number; kind: 'camera' | 'library' | 'audio' } | null;
}) {
  const {pencil,colors}=useAppearance();
  const noteStyles = useNoteStyles();
  const styles = useUIStyles();

  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [phase, setPhase] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pending, setPending] = useState<CaptureRecord[]>([]);
  const [pendingError, setPendingError] = useState(false);
  const active = useRef(true);
  const recordingRef = useRef(false);
  const handledUri = useRef<string | null>(null);
  const operation = useRef(false);
  const cancel = useRef<AbortController | null>(null);
  const handledRequest = useRef<number | null>(null);
  const [micIssue, setMicIssue] = useState<ReturnType<typeof microphonePermissionIssue>>(null);
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, bitRate: 96000, numberOfChannels: 1 }, (status) => {
    if (!active.current) return;
    if (status.hasError) setError('Recording was interrupted. Any available audio is kept below; review it before transcribing.');
    if (status.isFinished || status.hasError) {
      recordingRef.current = false;
      setRecording(false);
      onBusy(false);
      if (status.url) void finishAudio(status.url);
    }
  });
  const recorderState = useAudioRecorderState(recorder, 250);

  useEffect(() => {
    active.current = true;
    unfinishedCaptures(userId).then((items) => { if (active.current) setPending(items); }).catch(() => { if (active.current) setPendingError(true); });
    const listener = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && recordingRef.current) {
        void stopWithRecovery().then(() => { if (active.current) setError('Recording stopped when the app left the foreground. Review any recovered audio before transcribing.'); }).catch(() => { if (active.current) setError('The recording was interrupted. Please review any recovered audio.'); });
      }
    });
    return () => { active.current = false; cancel.current?.abort(); listener.remove(); };
    // Recorder lifetime is owned by useAudioRecorder; do not re-run for callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, recorder]);

  useEffect(() => {
    if (!request || handledRequest.current === request.id) return;
    handledRequest.current = request.id;
    if (request.kind === 'audio') void startRecording();
    else void choosePhoto(request.kind === 'camera');
    // Each menu action is handled once, including React's development remount checks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request?.id]);

  async function run(action: () => Promise<void>) {
    if (operation.current || disabled) return;
    operation.current = true;
    setBusy(true); onBusy(true); setError(null);
    try { await action(); }
    catch (cause) { if (active.current) setError(errorMessage(cause)); }
    finally { operation.current = false; if (active.current) { setBusy(false); setPhase(null); onBusy(recordingRef.current); } }
  }

  async function choosePhoto(camera: boolean) {
    await run(async () => {
      if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) throw new Error('Camera access is off. Enable it in your device settings or choose a photo instead.');
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: false, quality: 1, exif: false };
      const selected = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
      if (selected.canceled) return;
      // Normalize unsupported HEIC/AVIF and orientation without resizing or rewriting.
      const context = ImageManipulator.manipulate(selected.assets[0].uri);
      const image = await context.renderAsync();
      const normalized = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.92 });
      const asset = await localAsset(normalized.uri, 'image', 'image/jpeg', true);
      if (active.current) onDraft({ asset, processed: false, warnings: [] });
    });
  }

  async function finishAudio(uri: string) {
    if (handledUri.current === uri) return;
    handledUri.current = uri;
    recordingRef.current = false;
    if (active.current) { setRecording(false); onBusy(false); }
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    try {
      const asset = await localAsset(uri, 'audio', Platform.OS === 'web' ? 'audio/webm' : 'audio/mp4', true);
      if (active.current) onDraft({ asset, processed: false, warnings: [] });
    } catch (cause) { if (active.current) setError(errorMessage(cause)); }
  }

  async function startRecording() {
    await run(async () => {
      setMicIssue(null);
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      const issue = microphonePermissionIssue(permission, Constants.executionEnvironment === ExecutionEnvironment.StoreClient);
      if (issue) { setMicIssue(issue); throw new Error(issue.message); }
      handledUri.current = null;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true, shouldPlayInBackground: false });
      await recorder.prepareToRecordAsync();
      recordingRef.current = true;
      recorder.record({ forDuration: MAX_RECORDING_SECONDS });
      setRecording(true);
    });
  }
  async function stopWithRecovery() {
    try { await recorder.stop(); }
    catch { /* A system interruption may already have stopped the recorder. */ }
    finally { recordingRef.current = false; if (active.current) { setRecording(false); onBusy(false); } }
    if (recorder.uri) await finishAudio(recorder.uri);
    else { await setAudioModeAsync({ allowsRecording: false }).catch(() => {}); throw new Error('No recording was produced. Please try again.'); }
  }
  async function stopRecording() { await run(stopWithRecovery); }

  function process() {
    if (!draft) return;
    void run(async () => {
      setPhase(draft.asset.kind === 'image' ? 'Uploading photo…' : 'Uploading recording…');
      onDraft({ ...draft, remoteAttempted: true });
      const record = await stageCapture(userId, draft, { onStaged: (record) => { if (active.current) onDraft({ ...draft, record, remoteAttempted: true }); } });
      const staged = { ...draft, record };
      if (active.current) onDraft(staged);
      const controller = new AbortController(); cancel.current = controller;
      setProcessing(true);
      setPhase(draft.asset.kind === 'image' ? 'Extracting text…' : 'Transcribing recording…');
      let result;
      try { result = await processCapture(record.id, controller.signal); }
      finally { cancel.current = null; if (active.current) setProcessing(false); }
      cancel.current = null;
      if (active.current) onDraft({ ...staged, processed: true, warnings: result.warnings, extractedText: result.text });
    });
  }
  async function attach() {
    if (!draft) return;
    await run(async () => {
      setPhase('Preparing attachment…');
      onDraft({ ...draft, remoteAttempted: true });
      const record = await stageCapture(userId, draft, { onStaged: record => { if (active.current) onDraft({ ...draft, record, remoteAttempted: true }); } });
      const staged = { ...draft, record, remoteAttempted: true };
      if (active.current) onDraft(staged);
      await prepareCapture(record.id);
      if (active.current) onAdd({ ...staged, prepared: true });
    });
  }

  function resume(record: CaptureRecord) {
    void run(async () => {
      const uri = await sourceUrl(record);
      if (active.current) { onDraft({ asset: { id: record.id, uri, kind: record.kind as CaptureKind, mime: record.mime_type, size: record.byte_size, remote: true }, record, processed: false, warnings: [] }); }
    });
  }

  return <View style={{ gap: 12 }}>
    {!draft ? <>
      {request?.kind === 'audio' ? <View style={noteStyles.card}>
        <Text style={styles.label}>{recording ? `Recording · ${Math.floor(recorderState.durationMillis / 1000)}s / 300s` : 'A thought, in your own voice'}</Text>
        <Text style={noteStyles.meta}>Up to 5 minutes. Recording stops when you leave the app.</Text>
        <Action title={recording ? 'Stop recording' : 'Start recording'} disabled={busy || disabled} onPress={() => void (recording ? stopRecording() : startRecording())} />
      </View> : null}
      {pending.some(item => !excludedIds.includes(item.id)) && !recording ? <View style={{ gap: 4 }}><Text style={noteStyles.meta}>Unfinished captures · kept privately for 24 hours</Text>{pending.filter(item => !excludedIds.includes(item.id)).map((item) => <TextAction key={item.id} title={`Resume ${item.kind === 'image' ? 'photo' : 'recording'} · ${new Date(item.created_at).toLocaleTimeString()}`} disabled={busy || disabled} onPress={() => resume(item)} />)}</View> : null}
      {pendingError ? <Text style={noteStyles.meta}>Unfinished captures could not be checked. Text notes are still available.</Text> : null}
    </> : <View style={[noteStyles.card, { gap: 12 }]}>
      <Text style={styles.label}>{draft.asset.kind === 'image' ? 'Your photo' : 'Your recording'}</Text>
      <SourcePreview key={draft.asset.id} kind={draft.asset.kind} uri={draft.asset.uri} />
      {draft.processed?<Text style={noteStyles.meta}>Review the text before adding it.</Text>:null}
      {draft.processed ? <>
        <TextInput accessibilityLabel="Review extracted text" multiline value={draft.extractedText ?? ''} onChangeText={extractedText => onDraft({ ...draft, extractedText })} style={[styles.input, styles.editor]} editable={!busy && !disabled} />
      </> : null}
      {draft.warnings.map((warning, index) => <Message key={index} text={warning} />)}
      <Action title={busy && !processing ? phase ?? 'Preparing attachment…' : 'Add to note'} disabled={busy || disabled} onPress={() => void attach()} />
      {!draft.processed ? <Action secondary title={draft.asset.kind === 'image' ? 'Extract text (optional)' : 'Transcribe recording (optional)'} disabled={busy || disabled} onPress={process} /> : null}
      {processing ? <TextAction title="Stop waiting" onPress={() => cancel.current?.abort()} /> : null}
      <TextAction title="Discard source" destructive disabled={busy || disabled} onPress={() => setConfirmDiscard(true)} />
    </View>}
    {busy ? <ActivityIndicator accessibilityLabel={phase ?? 'Preparing capture'} color={pencil?colors.ink:"#465a39"} /> : null}
    <Message text={error} error />
    {request?.kind === 'audio' && micIssue?.needsSettings ? <TextAction title="Open microphone settings" disabled={busy || disabled} onPress={() => void openSettings().catch(() => setError('Settings could not be opened. Open the app’s permissions from Android or iOS Settings.'))} /> : null}
    <Confirmation visible={confirmDiscard} title="Discard this source?" description="The source file will be removed. Any text already in the editor will stay."
      confirmLabel="Discard source" onCancel={() => setConfirmDiscard(false)} onConfirm={() => {
        setConfirmDiscard(false); if (draft) void run(async () => { await discardDraft(draft); if (active.current) { onDraft(null); setPending((items) => items.filter((item) => item.id !== draft.asset.id)); } });
      }} />
  </View>;
}
