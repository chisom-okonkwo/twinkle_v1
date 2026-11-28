import { createAttachmentsRepository } from './attachments-repository';
import type { Note } from './notes-repository';
import { withDeadline } from './capture-network';
import { getSupabase } from './supabase';
import type { NoteRecovery } from './note-recovery-types';
// The existing atomic RPC is idempotent for the same UUID/body/attachments.
// Bind the write to its original account token, even if sign-out overlaps it.
export async function persistAutosavedNote(value: NoteRecovery, previous?: Note): Promise<Note> {
  const client = getSupabase();
  const { data } = await client.auth.getSession();
  if (!data.session || data.session.user.id !== value.userId) throw new Error('Sign in to the original account to finish saving this note.');
  return withDeadline(signal => createAttachmentsRepository(client).save(value.id, value.content, value.captureIds, previous?.updated_at, signal, value.initialCaptureId, value.title, data.session.access_token), 15000);
}
