import type { Note } from './notes-repository';
import type { CaptureDraft } from './captures';
import type { NoteAttachment } from './attachments-repository';
export type NoteRecovery = {
  userId: string; id: string; title: string; content: string; updatedAt: string;
  previous?: Note; captureIds: string[]; removedIds: string[]; initialCaptureId?: string;
  attachments: NoteAttachment[]; added: CaptureDraft[]; draft: CaptureDraft | null;
};
export const recoveryKey = (value: Pick<NoteRecovery, 'title' | 'content' | 'captureIds'>) => JSON.stringify([value.title, value.content, [...value.captureIds].sort()]);
export function parseRecovery(raw: string, userId: string): NoteRecovery | null {
  try {
    const v = JSON.parse(raw) as NoteRecovery;
    const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
    if (v.userId !== userId || !uuid.test(v.id) || typeof v.title !== 'string' || v.title.length > 600 || typeof v.content !== 'string' || Array.from(v.content).length > 100000 || !Array.isArray(v.captureIds) || v.captureIds.length > 10 || v.captureIds.some(id => !uuid.test(id)) || !Array.isArray(v.attachments) || !Array.isArray(v.added) || !Array.isArray(v.removedIds) || !Number.isFinite(Date.parse(v.updatedAt))) return null;
    const validCapture = (item: CaptureDraft | null) => !!item?.asset && uuid.test(item.asset.id) && typeof item.asset.uri === 'string' && ['image','audio'].includes(item.asset.kind) && typeof item.asset.mime === 'string' && Number.isFinite(item.asset.size);
    if (v.attachments.some(a => !a || !uuid.test(a.capture_id) || !['image','audio'].includes(a.kind)) || v.added.length > 10 || v.added.some(a => !validCapture(a)) || v.draft !== null && !validCapture(v.draft) || v.removedIds.some(id => !uuid.test(id))) return null;
    if (v.previous && (v.previous.id !== v.id || v.previous.user_id !== userId || !Number.isFinite(Date.parse(v.previous.updated_at)))) return null;
    return v;
  } catch { return null; }
}
