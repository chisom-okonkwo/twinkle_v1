import { useAppearance } from './design/appearance';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Text, View } from 'react-native';
import type { NoteAttachment } from '../lib/attachments-repository';
import { type CaptureDraft, loadSavedSource } from '../lib/captures';
import { attachmentPresentation, imageRows, type AttachmentDisplay } from '../lib/attachment-presentation';
import { SourcePreview } from './capture-panel';
import { TextAction } from './note-ui';
import { Message } from './ui';
import { IconButton, Page } from './design/primitives';
import { SketchBox } from './design/sketch';


export function NoteAttachmentsPanel({saved,added,removed,disabled,onToggleRemove,onRemoveDraft}:{
 saved:NoteAttachment[];added:CaptureDraft[];removed:string[];disabled:boolean;onToggleRemove:(id:string)=>void;onRemoveDraft:(id:string)=>void;
}) {
  const { colors } = useAppearance();

 const [audio,setAudio]=useState<string|null>(null),[full,setFull]=useState<string|null>(null);
 const groups=attachmentPresentation(saved,added,removed);
 const remove=(item:AttachmentDisplay)=>item.saved?onToggleRemove(item.id):onRemoveDraft(item.id);
 if(!saved.length&&!added.length)return null;
 return <View style={{gap:12}}>
   {groups.audio.map((item,index)=><View key={item.id} style={{flexDirection:'row',alignItems:'center',gap:4}}>
     <View style={{flex:1}}><Attachment item={item} active={audio===item.id} onActivate={()=>setAudio(item.id)} onOpenImage={setFull} index={index}/></View>
     <IconButton name="trash" label={`Remove recording ${index+1}`} disabled={disabled} onPress={()=>remove(item)} size={19}/>
   </View>)}
   {imageRows(groups.images).map((row,rowIndex)=><View key={row[0].id} style={{flexDirection:'row',gap:12}}>
     {row.map((item,column)=><View key={item.id} style={{flex:1,minWidth:0,aspectRatio:1}}>
       <Attachment item={item} active onActivate={()=>{}} onOpenImage={setFull} index={rowIndex*2+column}/>
       <View style={{position:'absolute',top:0,right:0,backgroundColor:colors.paper,borderRadius:16}}><IconButton name="trash" label={`Remove photo ${rowIndex*2+column+1}`} disabled={disabled} onPress={()=>remove(item)} size={18}/></View>
     </View>)}
     {row.length===1?<View accessible={false} style={{flex:1,minWidth:0}}/>:null}
   </View>)}
   {groups.removed.map(item=><TextAction key={item.id} title={`Undo ${item.kind==='image'?'photo':'recording'} removal`} disabled={disabled} onPress={()=>onToggleRemove(item.id)}/>)}
   <Modal visible={!!full} onRequestClose={()=>setFull(null)} animationType="none"><Page><IconButton name="close" label="Close photo" onPress={()=>setFull(null)}/><View style={{flex:1,justifyContent:'center',padding:20}}>{full?<SourcePreview kind="image" uri={full} fullSize/>:null}</View></Page></Modal>
 </View>;
}
function Attachment({item,active,onActivate,onOpenImage,index}:{item:AttachmentDisplay;active:boolean;onActivate:()=>void;onOpenImage:(uri:string)=>void;index:number}) {
  const { colors, fonts } = useAppearance();

 const [uri,setUri]=useState(item.uri??null),[error,setError]=useState<string|null>(null),[retry,setRetry]=useState(0);
 useEffect(()=>{
   if(item.uri||!active)return;
   let current=true;
   loadSavedSource(item.id).then(source=>{if(current){setUri(source.uri);setError(null);}}).catch(()=>{if(current)setError('Attachment could not be opened.');});
   return ()=>{current=false;};
 },[item.id,item.uri,active,retry]);
 if(item.kind==='audio'&&!active)return <SketchBox radius={12} style={{minHeight:54,paddingHorizontal:8,flexDirection:'row',alignItems:'center',gap:8}}><IconButton name="play" label={`Open recording ${index+1}`} onPress={onActivate}/><Text style={{fontFamily:fonts.sans,fontSize:14,color:colors.muted}}>Recording {index+1}</Text></SketchBox>;
 return <View style={{flex:1,gap:4}}>{uri?<SourcePreview key={`${item.id}:${uri}:${retry}`} kind={item.kind} uri={uri} thumbnail={item.kind==='image'} onOpenImage={onOpenImage}/>:!error?<ActivityIndicator accessibilityLabel="Opening private attachment" color={colors.ink}/>:null}
   <Message text={error} error/>
   {error?<TextAction title="Reload private source" onPress={()=>{setUri(null);setError(null);setRetry(n=>n+1);}}/>:null}
 </View>;
}
