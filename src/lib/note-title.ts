export const MAX_NOTE_TITLE_LENGTH = 300;

export function normalizeNoteTitle(value: string) {
  const title = value.replace(/\s+/gu, ' ').trim();
  if (Array.from(title).length > MAX_NOTE_TITLE_LENGTH || /[\x00-\x1f\x7f]/.test(title)) {
    throw new Error('Keep the title to 300 characters on one line.');
  }
  return title;
}

export function notePresentation(note: { title?: string | null; content: string; capture_method: string }) {
  return { title: note.title?.trim() || '', preview: note.content.trim().slice(0, 500) };
}
