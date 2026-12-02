import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { resumeLocalNoteSaves } from '../lib/autosave-note';
import { useAuth } from './auth-provider';
type SavedCapture = { userId: string; id: string; updatedAt: string };
const Context = createContext<{ saved: SavedCapture | null; collectionVersion: number; notesChanged: () => void; noteSaved: (note: { user_id: string; id: string; updated_at: string; content: string }) => void }>({ saved: null, collectionVersion: 0, notesChanged: () => {}, noteSaved: () => {} });
export function CaptureConnectionsProvider({ children }: PropsWithChildren) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [collectionVersion, setCollectionVersion] = useState(0);
  const notesChanged = useCallback(() => setCollectionVersion(v => v + 1), []);
  const [saved, setSaved] = useState<SavedCapture | null>(null);
  const noteSaved = useCallback((note: { user_id: string; id: string; updated_at: string; content: string }) => {
    if (note.user_id === userId) { setCollectionVersion(v => v + 1); setSaved(note.content.trim() ? { userId: note.user_id, id: note.id, updatedAt: note.updated_at } : null); }
  }, [userId]);
  useEffect(() => { if (!saved) return; const timer = setTimeout(() => setSaved(null), 600000); return () => clearTimeout(timer); }, [saved]);
  useEffect(() => {
    if (!userId) return;
    let active=true;
    const resume=()=>{if(active&&AppState.currentState!=='background')void resumeLocalNoteSaves(userId,()=>notesChanged(),()=>active).catch(()=>{});};
    const start=setTimeout(resume,750),timer=setInterval(resume,15000);
    const subscription=AppState.addEventListener('change',state=>{if(state==='active')resume();});
    return ()=>{active=false;clearTimeout(start);clearInterval(timer);subscription.remove();};
  },[userId,notesChanged]);
  const value = useMemo(() => ({ saved: saved?.userId === userId ? saved : null, noteSaved, collectionVersion, notesChanged }), [saved, userId, noteSaved, collectionVersion, notesChanged]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export const useCaptureConnections = () => useContext(Context);
