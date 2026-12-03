import { TwinPanel } from '../components/twin-panel';
import { createThemedStyles, useAppearance } from '../components/design/appearance';
import { AppBottomNav } from '../components/app-chrome';
import { PencilLine, SketchOutline } from '../components/design/sketch';
import { AutoGrowingInput, IconButton, Page, Sheet, SheetRow } from '../components/design/primitives';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { randomUUID } from 'expo-crypto';
import { NoteAttachmentsPanel } from '../components/note-attachments-panel';
import { appendCaptureText, MAX_NOTE_ATTACHMENTS, type NoteAttachment } from '../lib/attachments-repository';
import { importProvenance } from '../lib/import-provenance';
import { MAX_NOTE_TITLE_LENGTH, normalizeNoteTitle } from '../lib/note-title';
import { useCaptureConnections } from '../providers/capture-connections-provider';
import { NoteSourcePanel } from '../components/note-source-panel';
import { RelatedNotesPanel } from '../components/related-notes-panel';
import { ReflectionOrigin } from '../components/reflection-origin';
import { NoteRecallControl } from '../components/note-recall-control';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';

import { Confirmation, formatNoteDate, useNoteStyles, TextAction } from '../components/note-ui';
import { Action, errorMessage, Message } from '../components/ui';
import { deleteNote, getNote, MAX_NOTE_LENGTH, NoteConflictError, listAttachments, type Note } from '../lib/notes';
import { useAuth } from '../providers/auth-provider';
import { CapturePanel } from '../components/capture-panel';
import { type CaptureDraft, discardDraft, discardCapture, removeLocalAsset } from '../lib/captures';
import { createAutosaveQueue } from '../lib/autosave-queue';
import { withDeadline } from '../lib/capture-network';
import { persistAutosavedNote } from '../lib/autosave-note';
import { noteSaveCoordinator } from '../lib/note-save-coordinator';
import { hasNoteMaterial } from '../lib/recovery-autosave';
import { startSavedContext } from '../lib/context';
import { recoveryKey, type NoteRecovery } from '../lib/note-recovery-types';
import { readNoteRecovery, writeNoteRecovery, clearNoteRecovery } from '../lib/note-recovery';
import { NoteContextPanel } from '../components/note-context-panel';

export default function NoteRoute() {
  const { session } = useAuth();
  const { id, capture } = useLocalSearchParams<{ id?: string | string[]; capture?: string }>();
  const noteId = Array.isArray(id) ? id[0] : id;
  const initialCapture = !noteId && ['camera', 'audio'].includes(capture ?? '') ? capture as 'camera' | 'audio' : undefined;
  return session ? <NoteEditor key={`${session.user.id}:${noteId ?? 'new'}`} userId={session.user.id} id={noteId} initialCapture={initialCapture} /> : null;
}

function NoteEditor({ userId, id, initialCapture }: { userId: string; id?: string; initialCapture?: 'camera' | 'audio' }) {
  const noteStyles = useNoteStyles();
  const editorStyle = useEditorStyles();
  const { colors, pencil } = useAppearance();

  const insets = useSafeAreaInsets();
  const [draftCreatedAt] = useState(() => new Date().toISOString());
  const [twinOpen,setTwinOpen]=useState(false);
  const [sheet, setSheet] = useState<'options' | 'photo' | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const pendingSheetAction = useRef<(() => void) | null>(null), detailsReveal = useRef(false), initialStarted = useRef(false);
  const { noteSaved, notesChanged } = useCaptureConnections();
  const validId = !id || /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const [note, setNote] = useState<Note | null>(null);
  const [content, setContent] = useState('');
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(Boolean(id) && validId);
  const [loadError, setLoadError] = useState<string | null>(validId ? null : 'This note link is invalid.');
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState<'save' | 'delete' | 'remove' | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false), [paused, setPaused] = useState(false);
  const pendingEmptyLeave=useRef<(()=>void)|null>(null);
  const latest = useRef<NoteRecovery | null>(null), left = useRef(false), lastAnnounced = useRef('');
  const lastConfirmed = useRef<Note | undefined>(undefined), confirmedKey = useRef<string | undefined>(undefined), protectedKey = useRef<string | undefined>(undefined), wrote = useRef(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState<CaptureDraft | null>(null);
  const [attachments, setAttachments] = useState<NoteAttachment[]>([]);
  const [added, setAdded] = useState<CaptureDraft[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [captureRequest, setCaptureRequest] = useState<{ id: number; kind: 'camera' | 'library' | 'audio' } | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);
  const captureTop = useRef(0);
  const revealCapture = useRef(false);
  const [newMediaNoteId] = useState(randomUUID);
  const [initialCaptureId, setInitialCaptureId] = useState<string | undefined>();
  const captureIds = useMemo(() => [...attachments.filter(a => !removed.includes(a.capture_id)).map(a => a.capture_id), ...added.map(a => a.asset.id)], [attachments,removed,added]);
  const [captureBusy, setCaptureBusy] = useState(false);
  const [contextDirty, setContextDirty] = useState(false);
  const [sourceDirty, setSourceDirty] = useState(false);
  const [sourceBusy, setSourceBusy] = useState(false);
  const [writing, setWriting] = useState(false);
  const [relatedVersion, setRelatedVersion] = useState(0);
  const active = useRef(true);
  const operation = useRef(false);
  const noteDirty = normalizeNoteTitle(title) !== (note?.title ?? '') || content !== (note?.content ?? '') || Boolean(draft) || added.length > 0 || removed.length > 0;
  const dirty = noteDirty || contextDirty || sourceDirty;
  const imported = importProvenance(note?.import_metadata);

  useEffect(()=>noteSaveCoordinator.hold(userId,id??newMediaNoteId),[userId,id,newMediaNoteId]);
  const [autosave] = useState(() => createAutosaveQueue<NoteRecovery, Note>({
    fingerprint: recoveryKey,
    save: persistAutosavedNote,
    saved(saved, value, current) {
      lastConfirmed.current = saved; confirmedKey.current = recoveryKey(value); wrote.current = true;
      const kinds = new Map([...value.attachments.map(a => [a.capture_id,a.kind] as const), ...value.added.map(a => [a.asset.id,a.asset.kind] as const)]);
      const savedAttachments = value.captureIds.map(capture_id => ({ capture_id, kind: kinds.get(capture_id) ?? 'image', created_at: saved.updated_at }));
      if (latest.current) {
        latest.current = { ...latest.current, previous: saved, attachments: savedAttachments,
          added: latest.current.added.filter(item => !value.captureIds.includes(item.asset.id)),
          removedIds: latest.current.removedIds.filter(id => !value.removedIds.includes(id)) };
        try { writeNoteRecovery(latest.current); if (current) clearNoteRecovery(userId, saved.id, value); } catch { /* Keep the older recovery copy if storage is temporarily unavailable. */ }
      }
      if (active.current) {
        setNote(saved);
        setAttachments(savedAttachments);
        setAdded(old => old.filter(item => !value.captureIds.includes(item.asset.id)));
        setRemoved(old => old.filter(id => !value.removedIds.includes(id)));
        setConflict(false);
        setPaused(false);
        if(current)setError(null);
      }
      value.added.filter(item => value.captureIds.includes(item.asset.id)).forEach(item => removeLocalAsset(item.asset));
      if (current) for (const id of value.removedIds) { if (!latest.current?.captureIds.includes(id)) void discardCapture(id).catch(() => {}); }
      if (left.current && current) announce(saved);
    },
  }));
  function announce(saved: Note) {
    if (lastAnnounced.current === saved.updated_at) return;
    lastAnnounced.current = saved.updated_at;
    noteSaved(saved);
    void startSavedContext(userId,saved.id).catch(() => {});
  }
  useLayoutEffect(() => {
    if(draft||title.trim()||content.trim()||captureIds.length)pendingEmptyLeave.current=null;
    latest.current = { userId, id: note?.id ?? id ?? newMediaNoteId, title: normalizeNoteTitle(title), content,
      updatedAt: new Date().toISOString(), previous: lastConfirmed.current ?? note ?? undefined,
      captureIds, removedIds: removed, initialCaptureId, attachments, added, draft };
  }, [userId,id,newMediaNoteId,title,content,note,captureIds,removed,initialCaptureId,attachments,added,draft]);
  function stash() {
    if (!latest.current) return;
    const value = latest.current;
    if (confirmedKey.current === recoveryKey(value) && !value.draft && !autosave.hasPending()) { clearNoteRecovery(userId,value.id,value); return; }
    if (!hasNoteMaterial(value)) {
      autosave.discardUnsent();
      if(value.draft){writeNoteRecovery(value);protectedKey.current=recoveryKey(value);}
      else if (!value.previous) clearNoteRecovery(userId,value.id);
      return;
    }
    autosave.stage(value);
    writeNoteRecovery(value); protectedKey.current = recoveryKey(value);
  }
  async function flush() {
    if (!latest.current || !hasNoteMaterial(latest.current) || conflict) return;
    if(confirmedKey.current===recoveryKey(latest.current)&&!autosave.hasPending())return;
    if (active.current) { setSaving(true); setError(null); }
    try { await autosave.flush(); }
    catch (cause) {
      if (active.current) { const changed=cause instanceof NoteConflictError;setPaused(true);setConflict(changed);setError(changed?errorMessage(cause):latest.current&&protectedKey.current===recoveryKey(latest.current)?'Couldn’t connect. Your changes are kept on this device and will save automatically when the connection returns.':'Couldn’t save yet. Keep this note open until the connection returns.'); }
    } finally { if (active.current) setSaving(false); }
  }
  async function requestLeave(repeat: () => void) {
    if (operation.current || captureBusy || sourceBusy) { setError('Let the current recording or upload finish before leaving.'); return; }
    if (contextDirty || sourceDirty) { setDetailsOpen(true); setError('Save or cancel the changes in note details before leaving. Your note text is auto-saved.'); return; }
    try { stash(); } catch { setError('Your latest changes could not be protected on this device. Please keep this note open and retry.'); return; }
    if(latest.current&&!hasNoteMaterial(latest.current)&&!latest.current.draft){
      pendingEmptyLeave.current=repeat;
      operation.current=true;setBusy('delete');
      try {
        autosave.discardUnsent();
        await autosave.flush(); // Resolve any uncertain earlier write before removal.
        const saved=lastConfirmed.current;
        if(saved){await deleteNote(userId,saved);notesChanged();}
        clearNoteRecovery(userId,latest.current.id);
        pendingEmptyLeave.current=null;left.current=true;setLeaving(true);disablePrevention();repeat();
      } catch {if(active.current){setPaused(true);setError('Couldn’t connect. This empty note will close automatically when the connection returns.');}}
      finally {operation.current=false;if(active.current)setBusy(null);}
      return;
    }
    left.current = true;
    if (wrote.current && lastConfirmed.current) { if (latest.current && confirmedKey.current === recoveryKey(latest.current) && !autosave.hasPending()) announce(lastConfirmed.current); else notesChanged(); }
    if (!conflict) void flush();
    setLeaving(true); disablePrevention(); repeat();
  }
  const disablePrevention = usePreventRemove((dirty || note !== null || saving || autosave.hasPending() || Boolean(busy) || captureBusy || sourceBusy) && !leaving,
    ({ repeat }) => {void requestLeave(repeat);});
  useEffect(() => {
    if (loading || loadError || conflict || busy) return;
    if(pendingEmptyLeave.current && latest.current && !hasNoteMaterial(latest.current)){
      const timer=setTimeout(()=>{const repeat=pendingEmptyLeave.current;if(repeat)void requestLeave(repeat);},3000);
      return ()=>clearTimeout(timer);
    }
    if(!noteDirty&&!autosave.hasPending())return;
    const protect = setTimeout(() => { try { stash(); } catch { setError('Your recovery copy could not be saved. Keep this note open until it saves.'); } }, 150);
    const save = captureBusy || sourceBusy ? undefined : setTimeout(() => { try { stash(); } catch { setError('Your recovery copy could not be saved. Saving to your account…'); } void flush(); }, paused?3000:lastConfirmed.current?600:0);
    return () => { clearTimeout(protect); if (save) clearTimeout(save); };
  });
  useEffect(() => {
    const sub = AppState.addEventListener('change', () => {
      if (!loading && !loadError && (noteDirty||autosave.hasPending()) && !conflict) { try { stash(); if (!captureBusy && !sourceBusy) void flush(); } catch {} }
    });
    return () => sub.remove();
  });
  useEffect(() => {
    if (!note || noteDirty || saving || paused || loading || loadError) return;
    const timer = setTimeout(() => void startSavedContext(userId,note.id).catch(() => {}), 3000);
    return () => clearTimeout(timer);
  }, [note,noteDirty,saving,paused,loading,loadError,userId]);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    if (!id || !validId) return;
    let current = true;
    const abort = new AbortController();
    let recovery: NoteRecovery | null = null;
    let recoveryReadFailed = false;
    const opening=async()=>{
      await noteSaveCoordinator.wait(userId,id);
      if(!current) return null;
      try { recovery = readNoteRecovery(userId,id); } catch { recoveryReadFailed = true; }
      const timeout = recovery ? 3000 : 15000;
      return Promise.allSettled([withDeadline(signal => getNote(userId,id,signal),timeout,abort.signal),withDeadline(signal => listAttachments(id,signal),timeout,abort.signal)]);
    };
    void opening().then(results => {
      if (!current || !results) return;
      const [noteResult, mediaResult] = results;
      if (!recovery && (noteResult.status === 'rejected' || mediaResult.status === 'rejected')) throw noteResult.status === 'rejected' ? noteResult.reason : (mediaResult as PromiseRejectedResult).reason;
      const remote = noteResult.status === 'fulfilled' ? noteResult.value : null;
      const saved = remote ?? recovery?.previous ?? null;
      const media = mediaResult.status === 'fulfilled' ? mediaResult.value : recovery?.attachments ?? [];
      let desired = recovery;
      if (desired) protectedKey.current = recoveryKey(desired);
      const remoteMatches = !!desired && !!remote && mediaResult.status === 'fulfilled' && recoveryKey(desired) === recoveryKey({ title: remote.title, content: remote.content, captureIds: media.map(a=>a.capture_id) });
      if (desired && remoteMatches && !desired.draft) { try { clearNoteRecovery(userId,id,desired); desired = null; } catch {} }
      const unavailable = noteResult.status === 'rejected' && String(noteResult.reason?.message).includes('no longer available') && !!desired?.previous;
      setNote(saved); lastConfirmed.current = saved ?? undefined;
      setContent(desired?.content ?? saved?.content ?? ''); setTitle(desired?.title ?? saved?.title ?? '');
      setAttachments(desired?.attachments ?? media); setAdded(desired?.added ?? []); setRemoved(desired?.removedIds ?? []); setDraft(desired?.draft ?? null);
      setInitialCaptureId(desired?.initialCaptureId);
      const baseline = saved && mediaResult.status === 'fulfilled' ? { userId, id, title: saved.title, content: saved.content, captureIds: media.map(a=>a.capture_id), removedIds: [], attachments: media, added: [], draft: null, updatedAt: saved.updated_at } : undefined;
      const changedRemotely = unavailable || !!desired?.previous && !!remote && remote.updated_at !== desired.previous.updated_at && !remoteMatches;
      autosave.seed(changedRemotely ? desired?.previous : saved ?? undefined, baseline); confirmedKey.current = baseline ? recoveryKey(baseline) : undefined;
      setPaused(false); setConflict(changedRemotely);
      setError(changedRemotely?'The saved note changed or was deleted. Your writing is kept here; copy the changes you want to keep before reloading.':recoveryReadFailed?'The local copy could not be read. Your saved note is still available.':null);
      setLoadError(null);
    }).catch((cause: unknown) => { if (current) setLoadError(errorMessage(cause)); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; abort.abort(); };
  }, [id, userId, validId, retry, autosave]);

  function back() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  function leave() {
    setLeaving(true);
    disablePrevention();
    back();
  }

  function reload() {
    setConfirmReload(false);
    setLoadError(null);
    setLoading(true);
    setRetry((value) => value + 1);
  }

  const requestMedia = useCallback((kind: 'camera' | 'library' | 'audio') => {
    if (saving) { setError('Your note is saving. Try adding the attachment again in a moment.'); return; }
    Keyboard.dismiss();
    revealCapture.current = true;
    setCaptureRequest(previous => ({ id: (previous?.id ?? 0) + 1, kind }));
    scroll.current?.scrollTo({ y: Math.max(0, captureTop.current - 24), animated: false });
  }, [saving]);
  useEffect(() => {
    if (initialCapture && !initialStarted.current) { initialStarted.current = true; requestMedia(initialCapture); }
  }, [initialCapture, requestMedia]);
  function closeThen(action: () => void) {
    if (Platform.OS === 'ios') pendingSheetAction.current = action;
    setSheet(null);
    if (Platform.OS !== 'ios') action();
  }

  async function removeStaged(captureId: string) {
    if (operation.current || captureBusy || sourceBusy) return;
    const item = added.find(value => value.asset.id === captureId);
    if (!item) return;
    operation.current = true; setBusy('remove'); setError(null);
    try { await discardDraft(item); if (active.current) setAdded(items => items.filter(value => value.asset.id !== captureId)); }
    catch (cause) { if (active.current) setError(errorMessage(cause)); }
    finally { operation.current = false; if (active.current) setBusy(null); }
  }
  async function reloadWithMediaCleanup() {
    if (operation.current || captureBusy || saving) return;
    operation.current = true; setBusy('remove');
    try { for (const item of [...added, ...(draft ? [draft] : [])]) await discardDraft(item); clearNoteRecovery(userId,note?.id ?? id ?? newMediaNoteId); reload(); }
    catch (cause) { setError(errorMessage(cause)); setConfirmReload(false); }
    finally { operation.current = false; if (active.current) setBusy(null); }
  }

  async function removeNote() {
    if (!note || operation.current || saving || captureBusy || sourceBusy) return;
    operation.current = true; setBusy('delete'); setError(null); setConfirmDelete(false);
    try {
      await deleteNote(userId, note);
      clearNoteRecovery(userId,note.id); notesChanged();
      for (const item of [...added, ...(draft ? [draft] : [])]) void discardDraft(item).catch(() => {});
      leave();
    } catch (cause) { if (active.current) { setError(errorMessage(cause)); setConflict(cause instanceof NoteConflictError); } }
    finally { operation.current = false; if (active.current) setBusy(null); }
  }

  return <Page background={colors.editor}>
    <KeyboardAvoidingView style={noteStyles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <View style={editorStyle.topbar}>
        <IconButton name="back" label="Back to notes" style={{ backgroundColor: colors.white }} onPress={back} disabled={Boolean(busy) || captureBusy || sourceBusy} />
        <View style={{flex:1}}/><IconButton name="twin" label="Ask Twin about this note" disabled={loading||Boolean(loadError)} onPress={()=>{Keyboard.dismiss();setTwinOpen(true);}}/>{pencil?<IconButton name="more" label="Note options and context" disabled={Boolean(busy)||captureBusy||sourceBusy} onPress={()=>{Keyboard.dismiss();setSheet("options");}}/>:null}
      </View>
      {loading ? <View style={noteStyles.state}><ActivityIndicator accessibilityLabel="Loading note" color={pencil?colors.ink:"#465a39"} /></View>
        : loadError ? <View style={noteStyles.editorBody}>
          <Message text={loadError} error />
          {validId ? <Action title="Try again" secondary onPress={reload} /> : null}
        </View> : <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={editorStyle.content}>
          <Message text={error} error />

          {conflict ? <TextAction title="Reload saved note" onPress={() => setConfirmReload(true)} disabled={Boolean(busy)} /> : null}
          <AutoGrowingInput accessibilityLabel="Note title" placeholder="Title" placeholderTextColor={colors.faint}
            style={editorStyle.title} value={title} onChangeText={setTitle} maxLength={MAX_NOTE_TITLE_LENGTH}
            onFocus={() => {pendingEmptyLeave.current=null;setWriting(true);}} onBlur={() => setWriting(false)} editable={!busy && !sourceBusy} />
          <PencilLine/>
          <View style={[editorStyle.metadata,pencil&&{display:"none"}]}>
            <Text style={editorStyle.date}>{note?.capture_method === 'image' ? 'Photo' : note?.capture_method === 'audio' ? 'Audio' : 'Note'}</Text><View style={editorStyle.divider} />
            <Text style={[editorStyle.date, { flex: 1 }]}>{new Date(note?.created_at ?? draftCreatedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}{imported && !imported.originalDate ? ' · Original date unknown' : ''}</Text>
            <IconButton name="more" label="Note options and context" size={19} disabled={Boolean(busy) || captureBusy || sourceBusy} onPress={() => { Keyboard.dismiss(); setSheet('options'); }} />
          </View>
          <AutoGrowingInput accessibilityLabel="Note content" multiline style={editorStyle.body}
            placeholder="What’s on your mind?" placeholderTextColor={colors.faint} autoFocus={!id && !initialCapture}
            value={content} onFocus={() => {pendingEmptyLeave.current=null;setWriting(true);}} onBlur={() => setWriting(false)} onChangeText={setContent} editable={!busy && !sourceBusy} maxLength={MAX_NOTE_LENGTH} />
          <View onLayout={event => {
            captureTop.current = event.nativeEvent.layout.y;
            if (revealCapture.current && event.nativeEvent.layout.height > 0) {
              scroll.current?.scrollTo({ y: Math.max(0, captureTop.current - 24), animated: false });
              revealCapture.current = false;
            }
          }}><CapturePanel request={captureRequest} userId={userId} disabled={Boolean(busy) || saving || sourceBusy || captureIds.length >= MAX_NOTE_ATTACHMENTS && !draft} draft={draft} onDraft={setDraft} onBusy={setCaptureBusy}
            excludedIds={captureIds} onAdd={item => {
              if (!item.prepared || !item.record) throw new Error('Prepare the attachment first.');
              if (captureIds.includes(item.asset.id)) throw new Error('This source is already in this note.');
              if (captureIds.length >= MAX_NOTE_ATTACHMENTS) throw new Error('Keep up to 10 photos or recordings in one note.');
              const next = appendCaptureText(content, item.extractedText ?? '');
              if (!note && !added.length && !content.trim()) setInitialCaptureId(item.asset.id);
              setContent(next); setAdded(items => [...items, item]); setDraft(null);
            }} /></View>
          {attachments.length||added.length?<PencilLine/>:null}
          <NoteAttachmentsPanel saved={attachments} added={added} removed={removed} disabled={Boolean(busy) || saving || captureBusy || sourceBusy}
            onToggleRemove={captureId => setRemoved(ids => ids.includes(captureId) ? ids.filter(value => value !== captureId) : [...ids, captureId])}
            onRemoveDraft={captureId => void removeStaged(captureId)} />
          {captureIds.length >= MAX_NOTE_ATTACHMENTS ? <Text style={noteStyles.meta}>This note has 10 attachments. Remove one to add another.</Text> : null}
          {!content.trim() && !captureIds.length && removed.length ? <Text style={noteStyles.meta}>Add some words before saving without any attachments, or undo the removal.</Text> : null}
          {contextDirty || sourceDirty ? <TextAction title="Finish your added context in note details" onPress={() => { detailsReveal.current = true; setDetailsOpen(true); }} /> : null}
          <View style={[noteStyles.editorMeta, !detailsOpen && { display: 'none' }]} onLayout={event => { if (detailsOpen && detailsReveal.current && event.nativeEvent.layout.height > 0) { detailsReveal.current = false; scroll.current?.scrollTo({ y: Math.max(0, event.nativeEvent.layout.y - 24), animated: false }); } }}>
            <TextAction title="Hide note details" onPress={() => setDetailsOpen(false)} />
            {note ? <>
              {imported ? <>
                <Text style={noteStyles.meta}>Imported from {imported.filename} · {formatNoteDate(imported.importedAt)}</Text>
                <Text style={noteStyles.meta}>{imported.originalDate ? `Creation date supplied by file: ${imported.originalDate}` : 'Original creation date unavailable; using the import date.'}</Text>
                {imported.originalUpdatedAt ? <Text style={noteStyles.meta}>Last edited in Keep: {imported.originalUpdatedAt}</Text> : null}
              </> : <Text style={noteStyles.meta}>Created {formatNoteDate(note.created_at)}</Text>}
              <Text style={noteStyles.meta}>Edited {formatNoteDate(note.updated_at)}</Text>
            </> : <Text style={noteStyles.meta}>Only you can see your notes.</Text>}
            {note ? <NoteSourcePanel userId={userId} noteId={note.id} content={note.content} disabled={Boolean(busy)} onDirty={setSourceDirty} onBusy={setSourceBusy} onSaved={() => setRelatedVersion(n => n + 1)} /> : null}
            {note ? <NoteContextPanel visible={detailsOpen} automatic={false} userId={userId} note={note} noteDirty={noteDirty} disabled={Boolean(busy) || sourceBusy} onDirty={setContextDirty} onSaved={() => setRelatedVersion(n => n + 1)} /> : null}
            {id && note && note.content.trim() && !dirty && !writing && !busy && !sourceBusy ? <RelatedNotesPanel key={relatedVersion} userId={userId} noteId={note.id} /> : null}
            {note ? <NoteRecallControl userId={userId} noteId={note.id} disabled={Boolean(busy) || sourceBusy} /> : null}
            {note ? <TextAction title={busy === 'delete' ? 'Deleting…' : 'Delete note'} destructive
              disabled={Boolean(busy) || saving || sourceBusy} onPress={() => setConfirmDelete(true)} /> : null}
            {note && !dirty && !writing && !busy && !sourceBusy ? <><ReflectionOrigin noteId={note.id} /><TextAction title="Revisit this thought" onPress={() => router.push({ pathname: '/reflect', params: { id: note.id, kind: 'note' } })} /></> : null}
          </View>
        </ScrollView>}
      {!loading && !loadError ? <View style={[editorStyle.toolbarWrap, { paddingBottom: pencil?8:Math.max(insets.bottom, 14) }]}><View style={editorStyle.toolbar}>
        {pencil?<SketchOutline radius={9}/>:null}
        <IconButton name="image" label="Add a photo" disabled={Boolean(busy) || saving || captureBusy || sourceBusy || Boolean(draft) || captureIds.length >= MAX_NOTE_ATTACHMENTS} onPress={() => { Keyboard.dismiss(); setSheet('photo'); }} />
        <IconButton name="mic" label="Record audio" style={captureRequest?.kind === 'audio' ? { backgroundColor: colors.accent } : undefined} disabled={Boolean(busy) || saving || captureBusy || sourceBusy || Boolean(draft) || captureIds.length >= MAX_NOTE_ATTACHMENTS} onPress={() => requestMedia('audio')} />
        {!pencil?<IconButton name="notes" label="Note details and context" disabled={Boolean(busy) || captureBusy || sourceBusy} onPress={() => { Keyboard.dismiss(); detailsReveal.current = true; setDetailsOpen(value => !value); }} />:null}
      </View></View> : null}
    </KeyboardAvoidingView>{pencil?<AppBottomNav active="Notes"/>:null}
    <Sheet visible={twinOpen} onClose={()=>setTwinOpen(false)} title="Twin">
      {twinOpen?<TwinPanel userId={userId} noteId={note?.id} draft={{title,content}} onReturnDraft={()=>setTwinOpen(false)} onOpenNote={target=>{setTwinOpen(false);if(target!==note?.id)setTimeout(()=>router.push({pathname:'/note',params:{id:target}}),250);}} onSettings={()=>{setTwinOpen(false);setTimeout(()=>router.push('/settings'),250);}}/>:null}
    </Sheet>
    <Sheet visible={Boolean(sheet)} onClose={() => setSheet(null)} onDismiss={() => { const action = pendingSheetAction.current; pendingSheetAction.current = null; action?.(); }} title={sheet === 'photo' ? 'Add a little context' : 'Your note'}>
      {sheet === 'photo' ? <><SheetRow icon="camera" title="Take a photo" onPress={() => closeThen(() => requestMedia('camera'))} /><SheetRow icon="image" title="Choose from photos" onPress={() => closeThen(() => requestMedia('library'))} /></> : <>
        <SheetRow icon="text" title="Note details & context" onPress={() => closeThen(() => { detailsReveal.current = true; setDetailsOpen(true); })} />
        {note && !dirty ? <SheetRow icon="sparkles" title="Revisit this thought" onPress={() => closeThen(() => router.push({ pathname: '/reflect', params: { id: note.id, kind: 'note' } }))} /> : null}
        {note ? <SheetRow icon="trash" title="Delete note" destructive onPress={() => closeThen(() => setConfirmDelete(true))} /> : null}
      </>}
    </Sheet>
    <Confirmation visible={confirmDelete} title="Delete this note?"
      description="This will permanently delete this note and its attachments."
      confirmLabel="Delete note" onCancel={() => setConfirmDelete(false)} onConfirm={() => void removeNote()} />
    <Confirmation visible={confirmReload} title="Reload the saved note?"
      description="Your current text will be replaced. Copy any unsaved changes you want to keep first."
      confirmLabel="Discard and reload" cancelLabel="Keep editing" onCancel={() => setConfirmReload(false)} onConfirm={() => void reloadWithMediaCleanup()} />
  </Page>;
}
const useEditorStyles = createThemedStyles(({ colors, fonts, pencil }) => StyleSheet.create({
  topbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 4, paddingBottom: 8 },
  brand: { flexDirection: 'row', gap: 10, alignItems: 'center' }, brandText: { fontFamily: fonts.sans, fontSize: 11, color: colors.muted },
  content: { paddingHorizontal: 20, paddingBottom: 36, gap: 8 }, title: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 32, color: colors.ink, padding: 0, outlineWidth: 0 },
  metadata: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: -6, marginBottom: 12 }, divider: { width: 1, height: 11, backgroundColor: '#d2d4cb' },
  date: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 20, color: colors.muted }, body: { fontFamily: fonts.sans, minHeight: 190, padding: 0, fontSize: 17, lineHeight: 25, color: colors.ink, textAlignVertical: 'top', outlineWidth: 0 },
  toolbarWrap: { paddingTop: 12, paddingHorizontal: 22, alignItems:pencil?'flex-end':undefined }, toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', alignSelf: pencil?'flex-end':'center', width: pencil?112:'100%', maxWidth: 370, backgroundColor: colors.white, borderWidth: pencil?0:1, borderColor: colors.boundary, borderRadius: pencil?12:19, padding: pencil?0:8, boxShadow: undefined },
}));
