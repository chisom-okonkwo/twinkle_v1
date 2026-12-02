import { Directory, File, Paths } from 'expo-file-system';
import { parseRecovery, recoveryKey, type NoteRecovery } from './note-recovery-types';
export type { NoteRecovery } from './note-recovery-types';
const folder = (owner: string) => new Directory(Paths.document, 'note-recovery', owner);
const fileFor = (owner: string, id: string) => new File(folder(owner), id + '.json');
export function writeNoteRecovery(value: NoteRecovery) {
  folder(value.userId).create({ idempotent: true, intermediates: true });
  const file = fileFor(value.userId, value.id);
  const temporary = new File(folder(value.userId), value.id + '.pending');
  temporary.writeSync(JSON.stringify(value));
  temporary.moveSync(file, { overwrite: true });
}
export function readNoteRecovery(owner: string, id: string) {
  const file = fileFor(owner, id);
  return file.exists ? parseRecovery(file.textSync(), owner) : null;
}
export function listNoteRecoveries(owner: string): NoteRecovery[] {
  const dir = folder(owner);
  if (!dir.exists) return [];
  return dir.list().filter((v): v is File => v instanceof File && v.name.endsWith('.json')).map(file => {try{return parseRecovery(file.textSync(), owner);}catch{return null;}}).filter((v): v is NoteRecovery => !!v).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt));
}
export function clearNoteRecovery(owner: string, id: string, confirmed?: NoteRecovery) {
  const file = fileFor(owner, id);
  if (!file.exists) return;
  const latest = readNoteRecovery(owner, id);
  if (!confirmed || latest && recoveryKey(latest) === recoveryKey(confirmed) && !latest.draft) file.delete();
}
