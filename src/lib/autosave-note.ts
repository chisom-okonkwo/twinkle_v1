import { createAttachmentsRepository } from './attachments-repository';
import type { Note } from './notes-repository';
import { withDeadline } from './capture-network';
import { getSupabase } from './supabase';
import { noteSaveCoordinator } from './note-save-coordinator';
import { createRecoveryAutosaver, untouchedFirstSave } from './recovery-autosave';
import { listNoteRecoveries, readNoteRecovery, writeNoteRecovery, clearNoteRecovery } from './note-recovery';
import { NoteConflictError, createNotesRepository } from './notes-repository';
import type { NoteRecovery } from './note-recovery-types';
// The existing atomic RPC is idempotent for the same UUID/body/attachments.
// Bind the write to its original account token, even if sign-out overlaps it.
export async function persistAutosavedNote(value: NoteRecovery, previous?: Note): Promise<Note> {
  return noteSaveCoordinator.write(value.userId,value.id,async()=>{
  const client = getSupabase();
  const { data } = await client.auth.getSession();
  if (!data.session || data.session.user.id !== value.userId) throw new Error('Sign in to the original account to finish saving this note.');
  return withDeadline(async signal => {
    const repository=createAttachmentsRepository(client);
    try {return await repository.save(value.id,value.content,value.captureIds,previous?.updated_at,signal,value.initialCaptureId,value.title,data.session!.access_token);}
    catch(cause){
      if(previous || !(cause instanceof NoteConflictError))throw cause;
      const remote=await createNotesRepository(client).get(value.userId,value.id,signal);
      if(!untouchedFirstSave(value,remote))throw cause;
      return repository.save(value.id,value.content,value.captureIds,remote.updated_at,signal,value.initialCaptureId,value.title,data.session!.access_token);
    }
  },15000);
  });
}

export const resumeLocalNoteSaves = createRecoveryAutosaver({
  coordinator:noteSaveCoordinator,list:listNoteRecoveries,read:readNoteRecovery,write:writeNoteRecovery,clear:clearNoteRecovery,
  save:persistAutosavedNote,isConflict:cause=>cause instanceof NoteConflictError,
});
