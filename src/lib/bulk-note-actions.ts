// Reuse version-checked deletes; isolate each failure and bound network work.
export async function deleteNoteSelection<T extends { id: string }>(
  targets: readonly T[], remove: (target: T) => Promise<unknown>,
) {
  const unique = [...new Map(targets.map(note => [note.id, note])).values()];
  const deleted: string[] = [], failed: string[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(3, unique.length) }, async () => {
    while (next < unique.length) {
      const note = unique[next++];
      try { await remove(note); deleted.push(note.id); }
      catch { failed.push(note.id); }
    }
  }));
  return { deleted, failed };
}
