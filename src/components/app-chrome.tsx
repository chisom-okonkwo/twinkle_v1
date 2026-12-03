import { createThemedStyles, useAppearance } from './design/appearance';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Image, Keyboard, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, tabArtwork } from './design/icons';
import { useDesign, IconButton } from './design/primitives';
import { TAB_HEIGHT } from './design/tokens';
import { PencilLine, SketchOutline, useReducedMotion } from './design/sketch';
export function accountName(metadata: Record<string, unknown> = {}) {
  const value = metadata.full_name ?? metadata.name;
  return typeof value === 'string' ? value.trim().split(/\s+/)[0].slice(0,30) : '';
}
export function Bloom({size=31,color}:{size?:number;color?:string}) {
  const {colors}=useAppearance();
  return <Icon name="shuffle" size={size} color={color??colors.ink}/>;
}
export function ProfileAvatar({onPress}:{onPress?:()=>void}) {
  return onPress ? <IconButton name="profile" label="Open profile and settings" onPress={onPress} size={27}/> : <View style={{width:48,height:48,alignItems:'center',justifyContent:'center'}}><Icon name="profile" size={27}/></View>;
}
export function AppHeader({tray}:{tray?:()=>void}) {
  const {pencil}=useAppearance();
  const s = useStyles();

  return <View style={s.header}>
    <IconButton name={tray?'bookmark':'menu'} label={tray?'Open Reading Tray':'Menu unavailable'} onPress={tray ?? (()=>{})} disabled={!tray}/>
    <ProfileAvatar onPress={()=>router.push('/settings')}/>{pencil&&tray?<View style={{position:'absolute',left:20,right:20,bottom:0}}><PencilLine/></View>:null}
  </View>;
}
export function BackHeader({title}:{title:string}) {
  const s = useStyles();

  return <View style={s.header}><IconButton name="back" label="Go back" onPress={()=>router.canGoBack()?router.back():router.replace('/')}/><Text accessibilityRole="header" style={s.headerTitle}>{title}</Text><View style={{width:48}}/></View>;
}
export function AppBottomNav({active}:{active?:'Home'|'Notes'|'Bursts'}) {
  const design = useDesign();
  const s = useStyles();
  const { colors } = useAppearance();

  const {pencil}=useAppearance();
  const insets=useSafeAreaInsets();
  return <View accessibilityRole="tablist" style={[s.nav,{paddingBottom:insets.bottom}]}>
    <View style={s.navLine}><PencilLine/></View>{pencil?<View style={{position:"absolute",bottom:insets.bottom,left:0,right:0}}><PencilLine/></View>:null}
    {([{label:'Home',path:'/'},{label:'Notes',path:'/notes'},{label:'Bursts',path:'/vibe'}] as const).map(tab=><Pressable key={tab.label} accessibilityRole="tab" accessibilityLabel={tab.label} accessibilityState={{selected:active===tab.label}} onPress={()=>router.navigate(tab.path)} style={({pressed})=>[s.tab,pressed&&design.pressed]}>
      <Image source={tabArtwork[tab.label][active===tab.label?1:0]} resizeMode="contain" accessible={false} style={{width:27,height:27,tintColor:active===tab.label?colors.ink:colors.muted}}/>
      {active===tab.label?<View style={s.underline}><PencilLine/></View>:null}
    </Pressable>)}
  </View>;
}
// One mounted control owns the menu; navigation waits for its closing motion.
export function NoteCaptureMenu({onOpenChange}:{onOpenChange?:(open:boolean)=>void}) {
  const design = useDesign();
  const s = useStyles();

  const [open,setOpen]=useState(false),[visible,setVisible]=useState(false);
  const visibleRef=useRef(false);
  useEffect(()=>{visibleRef.current=visible;},[visible]);
  const choosing=useRef(false),pending=useRef<(()=>void)|null>(null);
  const reduced=useReducedMotion(),insets=useSafeAreaInsets();
  const [progress]=useState(()=>new Animated.Value(0));
  useEffect(()=>{onOpenChange?.(visible);},[visible,onOpenChange]);
  useEffect(()=>{
    const animation=Animated.timing(progress,{toValue:open?1:0,duration:reduced?0:180,useNativeDriver:true});
    animation.start(({finished})=>{if(finished&&!open){setVisible(false);const action=pending.current;pending.current=null;action?.();}});
    return ()=>animation.stop();
  },[open,progress,reduced]);
  useFocusEffect(useCallback(()=>{
    choosing.current=false;
    const back=BackHandler.addEventListener('hardwareBackPress',()=>{if(!visibleRef.current)return false;pending.current=null;setOpen(false);return true;});
    return ()=>{back.remove();pending.current=null;setOpen(false);setVisible(false);progress.setValue(0);};
  },[progress]));
  function choose(capture?:'camera'|'audio') {
    if(choosing.current)return;choosing.current=true;
    pending.current=()=>router.push({pathname:'/note',params:capture?{capture}:{}});
    setOpen(false);Keyboard.dismiss();
  }
  const close=()=>{pending.current=null;setOpen(false);};
  return <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
    {visible?<Pressable accessibilityRole="button" accessibilityLabel="Dismiss capture menu" style={StyleSheet.absoluteFill} onPress={close}/>:null}
    <View accessibilityViewIsModal={visible} onAccessibilityEscape={close} style={[s.addPosition,{bottom:insets.bottom+TAB_HEIGHT+16}]}>
      {visible?<Animated.View pointerEvents={open?'auto':'none'} style={{gap:8,alignItems:'flex-end',marginBottom:12,opacity:progress,transform:[{translateY:progress.interpolate({inputRange:[0,1],outputRange:[16,0]})},{scale:progress.interpolate({inputRange:[0,1],outputRange:[.94,1]})}]}}>
        {([{label:'Image',icon:'image',capture:'camera'},{label:'Text',icon:'text'},{label:'Audio',icon:'mic',capture:'audio'}] as const).map(item=><Pressable key={item.label} accessibilityRole="button" onPress={()=>choose('capture' in item?item.capture:undefined)} style={({pressed})=>[s.menuItem,pressed&&design.pressed]}><SketchOutline radius={10}/><Icon name={item.icon} size={20}/><Text style={s.menuLabel}>{item.label}</Text></Pressable>)}
      </Animated.View>:null}
      <Pressable accessibilityRole="button" accessibilityLabel={open?'Close capture menu':'Add a note'} accessibilityState={{expanded:open}} onPress={()=>{Keyboard.dismiss();if(open)close();else{pending.current=null;choosing.current=false;setVisible(true);setOpen(true);}}} style={({pressed})=>[s.plus,pressed&&design.pressed]}>
        <SketchOutline radius={25}/><Animated.View style={{transform:[{rotate:progress.interpolate({inputRange:[0,1],outputRange:['0deg','45deg']})}]}}><Icon name="plus" size={25}/></Animated.View>
      </Pressable>
    </View>
  </View>;
}
const useStyles=createThemedStyles(({ colors, fonts, pencil }) => StyleSheet.create({
 header:{paddingHorizontal:20,paddingTop:4,paddingBottom:8,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},headerTitle:{fontFamily:fonts.sans,fontSize:22,lineHeight:29,color:colors.ink,flexShrink:1},
 nav:{height:undefined,minHeight:pencil?48:TAB_HEIGHT,backgroundColor:colors.paper,flexDirection:'row',alignItems:'flex-start',justifyContent:'space-evenly'},navLine:{position:'absolute',top:0,left:0,right:0},
 tab:{height:pencil?48:TAB_HEIGHT,width:80,alignItems:'center',justifyContent:'center',gap:4},underline:{position:'absolute',bottom:5,width:30},
 addPosition:{position:'absolute',right:20,alignItems:'flex-end'},plus:{width:50,height:50,backgroundColor:colors.paper,borderRadius:25,alignItems:'center',justifyContent:'center'},menuItem:{minHeight:48,minWidth:108,paddingHorizontal:12,paddingVertical:8,gap:8,flexDirection:'row',alignItems:'center',backgroundColor:colors.paper,borderRadius:10},menuLabel:{fontFamily:fonts.sans,fontSize:17,color:colors.ink},
}));
