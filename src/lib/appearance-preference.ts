export type Appearance = 'current' | 'pencil';
export function parseAppearance(value: unknown): Appearance {
  return value === 'pencil' ? 'pencil' : 'current';
}
export function appearanceKey(owner: string) {
  return `twinkle.appearance.${owner}`;
}
// Serialize writes so a slow previous choice cannot replace a more recent one.
export function appearancePreferences(storage: { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<unknown> }, readTimeoutMs=2000) {
  const writes = new Map<string, Promise<unknown>>();
  return {
    async read(owner: string): Promise<Appearance> {
      let timer:ReturnType<typeof setTimeout>|undefined;
      try {
        return await Promise.race([
          (async()=>{await writes.get(owner);return parseAppearance(await storage.getItem(appearanceKey(owner)));})(),
          new Promise<Appearance>(resolve=>{timer=setTimeout(()=>resolve('current'),readTimeoutMs);}),
        ]);
      } catch { return 'current'; }
      finally {if(timer!==undefined)clearTimeout(timer);}
    },
    write(owner: string, value: Appearance) {
      const work = (writes.get(owner) ?? Promise.resolve()).catch(() => {}).then(() => storage.setItem(appearanceKey(owner), value));
      writes.set(owner, work);
      void work.finally(() => { if (writes.get(owner) === work) writes.delete(owner); }).catch(() => {});
      return work;
    },
  };
}
