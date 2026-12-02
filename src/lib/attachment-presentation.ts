import type { NoteAttachment } from './attachments-repository';
import type { CaptureDraft } from './captures';
export type AttachmentDisplay = {id:string;kind:string;uri?:string;saved:boolean;removed:boolean};
export function attachmentPresentation(saved:NoteAttachment[],added:CaptureDraft[],removed:string[]) {
 const seen=new Set<string>();
 const items:AttachmentDisplay[]=[];
 for(const item of [...saved.map(s=>({id:s.capture_id,kind:s.kind,saved:true,removed:removed.includes(s.capture_id)})),...added.map(d=>({id:d.asset.id,kind:d.asset.kind,uri:d.asset.uri,saved:false,removed:false}))]) {
  if(!seen.has(item.id)){seen.add(item.id);items.push(item);}
 }
 return {audio:items.filter(i=>i.kind==='audio'&&!i.removed),images:items.filter(i=>i.kind==='image'&&!i.removed),removed:items.filter(i=>i.removed)};
}
export const imageCellWidth=(innerWidth:number,gap=12)=>Math.max(0,(innerWidth-gap)/2);

export function imageRows<T>(images:T[]):T[][] {return Array.from({length:Math.ceil(images.length/2)},(_,index)=>images.slice(index*2,index*2+2));}
