import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';
import { isSensitiveRecall } from '../../supabase/functions/_shared/recall-contract.ts';
import type { NoteSummary } from './collection-repository';
// Presentation only: a complete literal paragraph, never a generated quotation.
export function homeParagraph(content: string) {
  const paragraphs=content.split(/\r?\n\s*\r?\n/);
  if(content.length===1000)paragraphs.pop(); // collection previews may end mid-paragraph
  return paragraphs.map(p=>p.trim()).find(p=>p.length>=8 && p.length<=550 && /[\p{L}\p{N}]/u.test(p) && !/^\s*(?:```|#|[-*]\s*\[)/.test(p)) ?? null;
}
export async function homeSnippet(client: SupabaseClient<Database>, userId: string, notes: NoteSummary[], signal: AbortSignal, retained?: string) {
  const candidates=notes.filter(n=>!isSensitiveRecall(n.title+" "+n.content)&&homeParagraph(n.content)).slice(0,6);
  candidates.sort((a,b)=>Number(b.id===retained)-Number(a.id===retained));
  if(!candidates.length)return null;
  const now=Date.now();
  const {data:history,error}=await client.from('note_discovery_history').select('note_id,dismissed,shown_at').eq('user_id',userId).in('note_id',candidates.map(n=>n.id)).gte('shown_at',new Date(now-30*86400000).toISOString()).order('shown_at',{ascending:false}).limit(100).abortSignal(signal);
  if(error)throw error; // fail closed on privacy/history read failures
  if(history?.length===100)return null; // bounded history must not accidentally bypass an omitted cooldown
  for(const note of candidates) {
    if(history?.some(h=>h.note_id===note.id && now-Date.parse(h.shown_at)<(h.dismissed?30:7)*86400000))continue;
    const {data:eligible,error}=await client.rpc('rediscovery_eligible',{owner_id:userId,target_id:note.id}).abortSignal(signal);
    if(error)throw error;
    if(eligible)return {id:note.id,content:homeParagraph(note.content)!,updatedAt:note.updated_at};
  }
  return null;
}
