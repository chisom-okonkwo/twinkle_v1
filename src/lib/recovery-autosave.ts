import { recoveryKey, type NoteRecovery } from './note-recovery-types.ts';
import type { Note } from './notes-repository.ts';
import type { createNoteSaveCoordinator } from './note-save-coordinator.ts';

export const hasNoteMaterial = (value: Pick<NoteRecovery, 'title' | 'content' | 'captureIds'>) =>
  !!(value.title.trim() || value.content.trim() || value.captureIds.length);

// A lost first-create response can be reconciled only while that exact UUID's
// cloud row is still untouched. A later edit/deletion must remain a conflict.
export function untouchedFirstSave(value:NoteRecovery,remote:Note) {
  return remote.id===value.id && remote.user_id===value.userId &&
    remote.created_at===remote.updated_at && !remote.import_metadata;
}

export function acknowledgedRecovery(latest: NoteRecovery, value: NoteRecovery, saved: Note): NoteRecovery {
  const kinds = new Map([...value.attachments.map(a => [a.capture_id, a.kind] as const), ...value.added.map(a => [a.asset.id, a.asset.kind] as const)]);
  return { ...latest, previous: saved,
    attachments: value.captureIds.map(capture_id => ({ capture_id, kind: kinds.get(capture_id) ?? 'image', created_at: saved.updated_at })),
    added: latest.added.filter(item => !value.captureIds.includes(item.asset.id)),
    removedIds: latest.removedIds.filter(id => !value.removedIds.includes(id)),
  };
}

export function createRecoveryAutosaver(options: {
  coordinator: ReturnType<typeof createNoteSaveCoordinator>;
  list: (owner: string) => NoteRecovery[];
  read: (owner: string, id: string) => NoteRecovery | null;
  write: (value: NoteRecovery) => void;
  clear: (owner: string, id: string, confirmed?: NoteRecovery) => void;
  save: (value: NoteRecovery, previous?: Note) => Promise<Note>;
  isConflict: (cause: unknown) => boolean;
}) {
  const conflicts = new Map<string, string>();
  return async (owner: string, onSaved: (note: Note) => void, active = () => true) => {
    let attempted = 0;
    for (const value of options.list(owner)) {
      if (!active() || attempted >= 4) break;
      if (value.userId !== owner) continue;
      const fingerprint = recoveryKey(value), key = `${owner}:${value.id}`;
      const version=`${value.updatedAt}:${value.previous?.updated_at??''}`;
      if (conflicts.get(key) === version) continue;
      const job = options.coordinator.resume(owner, value.id, async () => {
        if (!active()) return;
        if (!hasNoteMaterial(value)) {
          if (!value.previous && !value.draft && !value.added.length) options.clear(owner, value.id, value);
          return;
        }
        if (value.previous && !value.added.length && !value.removedIds.length &&
          fingerprint === recoveryKey({title:value.previous.title,content:value.previous.content,captureIds:value.attachments.map(a=>a.capture_id)})) {
          if(!value.draft) options.clear(owner,value.id,value);
          return;
        }
        attempted++;
        try {
          const saved = await options.save(value, value.previous);
          try {const latest = options.read(owner, value.id);if (latest) {
            options.write(acknowledgedRecovery(latest, value, saved));
            options.clear(owner, value.id, value);
          }} catch { /* A confirmed cloud save still belongs in the collection. */ }
          conflicts.delete(key);
          if (active()) onSaved(saved);
        } catch (cause) {
          // Keep genuine conflicts for the editor; never overwrite a newer cloud
          // version or resurrect a deleted note. Connection failures retry later.
          if (options.isConflict(cause)) conflicts.set(key, version);
        }
      });
      if (job) await job;
    }
  };
}
