import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Image, Keyboard, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, tabArtwork } from './design/icons';
import { colors, design, IconButton } from './design/primitives';
import { fonts, TAB_HEIGHT } from './design/tokens';
import { PencilLine, SketchOutline, useReducedMotion } from './design/sketch';
export function accountName(metadata: Record<string, unknown> = {}) {
  const value = metadata.full_name ?? metadata.name;
  return typeof value === 'string' ? value.trim().split(/\s+/)[0].slice(0,30) : '';
}
export function Bloom({size=31,color=colors.ink}:{size?:number;color?:string}) {
  return <Icon name="shuffle" size={size} color={color}/>;
}
export function ProfileAvatar({onPress}:{onPress?:()=>void}) {
  return onPress ? <IconButton name="profile" label="Open profile and settings" onPress={onPress} size={27}/> : <View style={{width:48,height:48,alignItems:'center',justifyContent:'center'}}><Icon name="profile" size={27}/></View>;
}
export function AppHeader({tray}:{tray?:()=>void}) {
  return <View style={s.header}>
    <IconButton name={tray?'bookmark':'menu'} label={tray?'Open Reading Tray':'Menu unavailable'} onPress={tray ?? (()=>{})} disabled={!tray}/>
    <ProfileAvatar onPress={()=>router.push('/settings')}/>
  </View>;
}
export function BackHeader({title}:{title:string}) {
  return <View style={s.header}><IconButton name="back" label="Go back" onPress={()=>router.canGoBack()?router.back():router.replace('/')}/><Text accessibilityRole="header" style={s.headerTitle}>{title}</Text><View style={{width:48}}/></View>;
}
export function AppBottomNav({active}:{active:'Home'|'Notes'|'Bursts'}) {
  const insets=useSafeAreaInsets();
  return <View accessibilityRole="tablist" style={[s.nav,{paddingBottom:insets.bottom}]}>
    <View style={s.navLine}><PencilLine/></View>
    {([{label:'Home',path:'/'},{label:'Notes',path:'/notes'},{label:'Bursts',path:'/vibe'}] as const).map(tab=><Pressable key={tab.label} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{selected:active===tab.label}} onPress={()=>router.navigate(tab.path)} style={({pressed})=>[s.tab,pressed&&design.pressed]}>
      <Image source={tabArtwork[tab.label][active===tab.label?1:0]} resizeMode="contain" accessible={false} style={{width:27,height:27,tintColor:active===tab.label?colors.ink:colors.muted}}/>
      {active===tab.label?<View style={s.underline}><PencilLine/></View>:null}
    </Pressable>)}
  </View>;
}
// Notes' anchored menu uses the existing dismiss-before-navigation sequencing.
export function NoteCaptureMenu() {
  const [open,setOpen]=useState(false); const pending=useRef<(()=>void)|null>(null); const choosing=useRef(false); const reduced=useReducedMotion();
  const insets=useSafeAreaInsets(); const [progress]=useState(()=>new Animated.Value(0));
  useEffect(()=>{Animated.timing(progress,{toValue:open?1:0,duration:reduced?0:190,useNativeDriver:true}).start();},[open,progress,reduced]);
  function choose(capture?:'camera'|'audio') {
    if(choosing.current)return;choosing.current=true;
    const action=()=>router.push({pathname:'/note',params:capture?{capture}:{}});
    if(Platform.OS==='ios')pending.current=action;
    setOpen(false);Keyboard.dismiss();if(Platform.OS!=='ios')action();
  }
  const bottom=insets.bottom+TAB_HEIGHT+16;
  const button=(close=false)=><Pressable accessibilityRole="button" accessibilityLabel={close?'Close capture menu':'Add a note'} accessibilityState={{expanded:open}} onPress={()=>{Keyboard.dismiss();if(!close)choosing.current=false;setOpen(!close);}} style={({pressed})=>[s.plus,pressed&&design.pressed]}><SketchOutline radius={25}/><Icon name={close?'close':'plus'} size={25}/></Pressable>;
  return <>
    {!open?<View style={[s.addPosition,{bottom}]}>{button()}</View>:null}
    <Modal visible={open} transparent animationType="none" onRequestClose={()=>setOpen(false)} onDismiss={()=>{const fn=pending.current;pending.current=null;fn?.();}}>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss capture menu" style={StyleSheet.absoluteFill} onPress={()=>setOpen(false)}/>
      <View accessibilityViewIsModal style={[s.addPosition,{bottom}]}>
        <Animated.View style={{gap:8,alignItems:'flex-end',marginBottom:12,opacity:progress,transform:[{translateY:progress.interpolate({inputRange:[0,1],outputRange:[15,0]})}]}}>
          {([{label:'Image',icon:'image',capture:'camera'},{label:'Text',icon:'text'},{label:'Audio',icon:'mic',capture:'audio'}] as const).map(item=><Pressable key={item.label} accessibilityRole="button" onPress={()=>choose('capture' in item?item.capture:undefined)} style={({pressed})=>[s.menuItem,pressed&&design.pressed]}><SketchOutline radius={10}/><Icon name={item.icon} size={20}/><Text style={s.menuLabel}>{item.label}</Text></Pressable>)}
        </Animated.View>{button(true)}
      </View>
    </Modal>
  </>;
}
const s=StyleSheet.create({
 header:{paddingHorizontal:20,paddingTop:4,paddingBottom:8,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},headerTitle:{fontFamily:fonts.sans,fontSize:22,lineHeight:29,color:colors.ink,flexShrink:1},
 nav:{height:undefined,minHeight:TAB_HEIGHT,backgroundColor:colors.paper,flexDirection:'row',alignItems:'flex-start',justifyContent:'space-evenly'},navLine:{position:'absolute',top:0,left:0,right:0},
 tab:{height:TAB_HEIGHT,width:80,alignItems:'center',justifyContent:'center',gap:4},underline:{position:'absolute',bottom:5,width:30},
 addPosition:{position:'absolute',right:20,alignItems:'flex-end'},plus:{width:50,height:50,backgroundColor:colors.paper,borderRadius:25,alignItems:'center',justifyContent:'center'},menuItem:{minHeight:48,minWidth:108,paddingHorizontal:12,paddingVertical:8,gap:8,flexDirection:'row',alignItems:'center',backgroundColor:colors.paper,borderRadius:10},menuLabel:{fontFamily:fonts.sans,fontSize:17,color:colors.ink},
});
