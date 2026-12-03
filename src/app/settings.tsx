import { TwinPreferences } from '../components/twin-preferences';
import { AppBottomNav } from '../components/app-chrome';
import { createThemedStyles, useAppearance, useAppearanceControl } from '../components/design/appearance';
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState, type PropsWithChildren } from "react";
import { ScrollView, StyleSheet, Pressable, Text, View } from "react-native";
import Constants from "expo-constants";
import { SketchBox, PencilLine } from "../components/design/sketch";
import { Icon } from "../components/design/icons";

import { useDesign, Page, Sheet, IconButton } from "../components/design/primitives";
import { ContextPreferences } from "../components/context-preferences";
import { Action, errorMessage, Message } from "../components/ui";
import { getSupabase } from "../lib/supabase";
import {
  clearRecallNotifications,
  unregisterRecallDevice,
} from "../lib/recall-notifications";
import { useAuth } from "../providers/auth-provider";
export default function SettingsRoute() {
  const {appearance,colors,pencil} = useAppearance();
  const {setAppearance} = useAppearanceControl();
  const [appearanceOpen,setAppearanceOpen]=useState(false);
  const [appearanceError,setAppearanceError]=useState<string|null>(null);
  const design = useDesign();
  const s = useStyles();

  const { session } = useAuth();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<string | null>(null);
  const active = useRef(false);
  const [contextOpen,setContextOpen]=useState(false),[generalOpen,setGeneralOpen]=useState(false);
  useFocusEffect(useCallback(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []));
  async function signOut() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await unregisterRecallDevice();
      await clearRecallNotifications();
      const result = await getSupabase().auth.signOut({ scope: "local" });
      if (result.error) throw result.error;
    } catch (cause) {
      if (active.current) {
        setError(errorMessage(cause));
        setBusy(false);
      }
    }
  }
  return session ? <Page>
    <View style={s.header}><View style={{width:48}}/><Text accessibilityRole="header" style={s.title}>Settings</Text><IconButton name="close" label="Close settings" onPress={()=>router.canGoBack()?router.back():router.replace('/')}/></View>
    <ScrollView contentContainerStyle={s.content}>
      <SettingsGroup title="Personalize">
        <SettingRow title="Appearance" onPress={()=>setAppearanceOpen(true)}/>
        <SettingRow title="Twin (AI) Context" onPress={()=>setContextOpen(v=>!v)}/>
        {contextOpen?<><ContextPreferences userId={session.user.id} expandedInitially/><TwinPreferences/></>:null}
        <SettingRow title="Flashbacks" onPress={()=>router.push('/recall-settings')}/>
        <SettingRow title="Integrations"/>
      </SettingsGroup>
      <SettingsGroup title="Account">
        <SettingRow title="Subscription"/>
        <SettingRow title="General" onPress={()=>setGeneralOpen(v=>!v)}/>
        {generalOpen?<View style={{paddingLeft:8}}>
          <Text selectable style={design.muted}>{session.user.email ?? 'Signed in'}</Text>
          <SettingRow title="Reading Tray" onPress={()=>router.navigate({pathname:'/vibe',params:{view:'tray'}})}/>
          <SettingRow title="Hidden from Bursts" onPress={()=>router.navigate({pathname:'/vibe',params:{view:'hidden'}})}/>
          <SettingRow title="Themes in your notes" onPress={()=>router.push('/themes')}/>
          <SettingRow title="Saved flashbacks" onPress={()=>router.navigate({pathname:'/vibe',params:{view:'flashbacks'}})}/>
        </View>:null}
        <SettingRow title="Privacy & Data"/>
        <SettingRow title="Notifications" onPress={()=>router.push('/recall-settings')}/>
      </SettingsGroup>
      <SettingsGroup title="Useful">
        <SettingRow title="Send feedback"/>
        <SettingRow title="Import notes" onPress={()=>router.push('/import')}/>
        <SettingRow title="Leave a review"/>
        <SettingRow title="Share with friends"/>
        <SettingRow title="Onboarding"/>
        <SettingRow title="Socials"/>
      </SettingsGroup>
      <Message text={error} error/>
      <Action title={busy?'Signing out…':'Sign Out'} secondary disabled={busy} onPress={()=>void signOut()}/>
      <Text style={s.footer}>Twinkle · {Constants.expoConfig?.version ?? 'Version unavailable'}</Text>
    </ScrollView>{pencil?<AppBottomNav/>:null}
    <Sheet visible={appearanceOpen} onClose={()=>setAppearanceOpen(false)} title="Appearance">
      {([{value:'current',label:'Current'},{value:'pencil',label:'Pencil (preview)'}] as const).map(option=><Pressable key={option.value} accessibilityRole="radio" aria-checked={appearance===option.value} accessibilityLabel={option.label} accessibilityState={{checked:appearance===option.value}} onPress={()=>{setAppearanceError(null);void setAppearance(option.value).catch(()=>setAppearanceError('This appearance could not be remembered on this device. Try selecting it again.'));}} style={[s.row,{paddingHorizontal:8}]}>
        <Text style={s.rowText}>{option.label}</Text><View style={{width:24,height:24,borderRadius:12,borderWidth:1,borderColor:colors.ink,alignItems:'center',justifyContent:'center'}}>{appearance===option.value?<Icon name="check" size={16} color={colors.ink}/>:null}</View>
      </Pressable>)}
      <Message text={appearanceError} error/>
    </Sheet>
  </Page>:null;
}
function SettingsGroup({title,children}:PropsWithChildren<{title:string}>) {
  const s = useStyles();
  const {pencil}=useAppearance();
 return <SketchBox style={{padding:16,...(pencil?{paddingHorizontal:22,paddingVertical:12}:{}),gap:pencil?0:4}} radius={28}><Text style={s.groupTitle}>{title}</Text>{children}</SketchBox>;
}
function SettingRow({title,onPress}:{title:string;onPress?:()=>void}) {
  const s = useStyles();
  const { colors, pencil } = useAppearance();

 return <View><Pressable hitSlop={pencil?{top:2,bottom:2}:undefined} accessibilityRole={onPress?'button':undefined} accessibilityLabel={title} accessibilityState={{disabled:!onPress}} disabled={!onPress} onPress={onPress} style={({pressed})=>[s.row,pressed&&{backgroundColor:colors.soft}]}><Text style={[s.rowText,!onPress&&{color:colors.disabled}]}>{title}</Text><Icon name="chevron" size={17} color={onPress?colors.ink:colors.disabled}/></Pressable><PencilLine/></View>;
}
const useStyles=createThemedStyles(({ colors, fonts, pencil }) => StyleSheet.create({header:{paddingHorizontal:20,paddingTop:4,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},title:{fontFamily:fonts.sans,fontSize:pencil?18:22,lineHeight:29,color:colors.ink},content:{padding:20,gap:24,paddingBottom:40},groupTitle:{fontFamily:fonts.sans,fontSize:22,lineHeight:29,color:colors.ink,marginBottom:4},row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',minHeight:pencil?44:48,gap:12},rowText:{fontFamily:fonts.sans,fontSize:17,lineHeight:25,color:colors.ink,flex:1},footer:{fontFamily:fonts.sans,fontSize:13,lineHeight:18,color:colors.muted,textAlign:'center'}}));
