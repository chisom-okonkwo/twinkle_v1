// Browser preview fallback. Never used for mobile files or credentials.
import { parseRecovery, recoveryKey, type NoteRecovery } from './note-recovery-types.ts';
export type { NoteRecovery } from './note-recovery-types.ts';
const key = (owner: string, id: string) => `twinkle-recovery:${owner}:${id}`;
export function writeNoteRecovery(v: NoteRecovery) { localStorage.setItem(key(v.userId,v.id),JSON.stringify(v)); }
export function readNoteRecovery(owner: string,id: string) { const raw=localStorage.getItem(key(owner,id));return raw ? parseRecovery(raw,owner):null; }
export function listNoteRecoveries(owner: string): NoteRecovery[] {
  return Object.keys(localStorage).filter(k=>k.startsWith(`twinkle-recovery:${owner}:`)).map(k=>parseRecovery(localStorage.getItem(k)!,owner)).filter((v):v is NoteRecovery=>!!v).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}
export function clearNoteRecovery(owner: string,id: string,confirmed?: NoteRecovery) {
  const latest=readNoteRecovery(owner,id);
  if(!confirmed || latest && recoveryKey(latest)===recoveryKey(confirmed) && !latest.draft)localStorage.removeItem(key(owner,id));
}
