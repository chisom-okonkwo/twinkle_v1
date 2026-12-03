import { carryInput } from '../lib/navigation-input';
import { createThemedStyles, useAppearance } from './design/appearance';
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  Image,
  Pressable,
  ScrollView,
  useWindowDimensions,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useAuth } from "../providers/auth-provider";
import { useCaptureConnections } from "../providers/capture-connections-provider";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { readCollection } from "../lib/collection";
import { withDeadline } from "../lib/capture-network";
import { getNote } from "../lib/notes";
import { getSupabase } from "../lib/supabase";
import { isSensitiveRecall } from '../../supabase/functions/_shared/recall-contract';
import { homeSnippet } from "../lib/home-snippet";
import { HomeThoughtCard } from "./home-thought-card";
import { SketchOutline } from "./design/sketch";
import {
  type HomeDiscovery,
  readHomeDiscovery,
  respondHomeDiscovery,
} from "../lib/home-discovery";
import { accountName, AppHeader } from "./app-chrome";
import { Icon, captureArtwork, pencilCaptureArtwork } from "./design/icons";
import { useDesign, IconButton, Page } from "./design/primitives";
import { TAB_HEIGHT } from "./design/tokens";

export function HomeOverview({ userId }: { userId: string }) {
  const design = useDesign();
  const s = useStyles();
  const { colors, pencil } = useAppearance();
  const captureArt=pencil?pencilCaptureArtwork:captureArtwork;

  const { session } = useAuth();
  const { collectionVersion } = useCaptureConnections();
  const [findText,setFindText]=useState('');
  const [total,setTotal]=useState<number|null>(null);
  const [snippet,setSnippet]=useState<{id:string;content:string;updatedAt:string}|null>(null);
  const retained=useRef<string|undefined>(undefined);
  const lastVersion=useRef(-1);
  const [discovery, setDiscovery] = useState<HomeDiscovery | null>(null);
  const [loading, setLoading] = useState(true),
    [themeError, setThemeError] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null),
    generation = useRef(0),
    active = useRef(false);
  const load = useCallback(async (quiet = true) => {
    controller.current?.abort();
    const version = ++generation.current;
    const abort = new AbortController();
    controller.current = abort;
    if (!quiet) setLoading(true);
    const current = () => active.current && version === generation.current;
    const discoveries = readHomeDiscovery(undefined, abort.signal).then(
      (result) => {
        if (!current()) return;
        setDiscovery(
          result.discovery,
        );
        setThemeError(null);
        return result.discovery;
      },
    ).catch(() => {
      if (!current()) return;
      setDiscovery(null);
      setThemeError(
        "Saved connections could not be loaded. Your notes still work.",
      );
    });
    const collection = readCollection('all','',0,abort.signal).then(async page=>{
      if(!current())return;
      setTotal(page.total);
      const qualified=await discoveries;
      if(!current())return;
      if(qualified){setSnippet(null);return;}
      const next=await withDeadline(signal=>homeSnippet(getSupabase(),userId,page.items,signal,retained.current),10000,abort.signal);
      if(current()){setSnippet(next);retained.current=next?.id;}
    }).catch(()=>{if(current()){setSnippet(null);setThemeError('Thoughts could not be loaded.');}});
    await Promise.all([discoveries,collection]);
    if (current()) setLoading(false);
  }, [userId]);
  useFocusEffect(useCallback(() => {
    active.current = true;
    const changed=lastVersion.current!==collectionVersion;
    lastVersion.current=collectionVersion;
    void load(!changed);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") void load();
      else {
        generation.current++;
        controller.current?.abort();
      }
    });
    return () => {
      active.current = false;
      generation.current++;
      controller.current?.abort();
      listener.remove();
    };
  }, [load,collectionVersion]));
  useEffect(() => {
    if (!discovery || !active.current || AppState.currentState !== "active") {
      return;
    }
    // Presentation history never starts AI processing or blocks ordinary notes.
    const abort = new AbortController();
    void respondHomeDiscovery(discovery.id, "shown", abort.signal).catch(
      () => {},
    );
    return () => abort.abort();
  }, [discovery]);
  const name = accountName(session?.user.user_metadata);
  const {height,fontScale}=useWindowDimensions();
  const insets=useSafeAreaInsets();
  async function openSnippet() {
    if(!snippet)return;
    try {
      const current=await getNote(userId,snippet.id);
      const {data,error}=await withDeadline(async signal=>await getSupabase().rpc('rediscovery_eligible',{owner_id:userId,target_id:current.id}).abortSignal(signal),10000);
      if(error || !data || isSensitiveRecall(current.title+" "+current.content) || current.updated_at!==snippet.updatedAt){setSnippet(null);void load();return;}
      router.push({pathname:'/note',params:{id:current.id}});
    } catch {setSnippet(null);setThemeError('This thought could not be opened. Try again.');}
  }
  const scrollContent=pencil&&(height<650||fontScale>1.4);
  const Content=scrollContent?ScrollView:View;
  const empty=total===0;
  const ready=!loading && total!==null;
  return <Page>
    <AppHeader/>
    <Content {...(scrollContent?{style:{flex:1},contentContainerStyle:[s.content,{flex:undefined,flexGrow:1,gap:8,paddingBottom:TAB_HEIGHT+insets.bottom+12}],showsVerticalScrollIndicator:false}:{style:[s.content,{gap:height<700||fontScale>1.4?8:16,paddingBottom:TAB_HEIGHT+insets.bottom+12}]})}>
      <Text accessibilityRole="header" style={[s.greeting,pencil&&height<700&&{marginVertical:8}]} numberOfLines={1}>Hello{name?`, ${name}`:', there'}</Text>
      <HomeThoughtCard loading={!ready} empty={empty} thought={discovery?.card_text ?? snippet?.content} lines={Math.max(2,Math.min(6,Math.floor((height-440)/(26*Math.max(1,fontScale)))))}
        label={empty?'Bring in existing notes':discovery?'Explore Connection':snippet?'Open thought':'Notes'}
        onPress={!ready?undefined:empty?()=>router.push('/import'):discovery?()=>router.push({pathname:'/home-discovery',params:{id:discovery.id}}):snippet?()=>void openSnippet():()=>router.navigate('/notes')}/>
      {themeError?<Pressable accessibilityRole="button" accessibilityLabel="Retry loading thoughts" onPress={()=>void load(false)}><Text style={s.error}>{themeError} Retry</Text></Pressable>:null}
      <View style={[s.capture,{height:Math.max(64,Math.min(140,height*.17))}]}>
        {([{label:'Scan',source:captureArt.scan,capture:'camera'},{label:'Speak',source:captureArt.speak,capture:'audio'},{label:'Write',source:captureArt.write}] as const).map(item=><Pressable key={item.label} accessibilityRole="button" accessibilityLabel={item.label} onPress={()=>router.push({pathname:'/note',params:'capture' in item?{capture:item.capture}:{}})} style={({pressed})=>[s.captureButton,pressed&&design.pressed]}><Image source={item.source} resizeMethod={pencil?"resize":"auto"} resizeMode="contain" style={{width:'100%',height:'100%'}} accessible={false}/></Pressable>)}
      </View>
      <View style={s.find}><SketchOutline radius={11}/><View style={s.findField}><Icon name="search" size={19} color={colors.muted}/><TextInput accessibilityLabel="Find a thought in your notes" placeholder="Find a thought…" placeholderTextColor={colors.muted} value={findText} onChangeText={setFindText} onSubmitEditing={()=>{carryInput(userId,"search",findText);router.push("/search");}} returnKeyType="search" style={[s.findText,{flex:1,minHeight:48}]} maxLength={200}/></View><IconButton name="twin" label="Ask Twin across your notes" onPress={()=>{carryInput(userId,"twin",findText);router.push("/twin");}}/></View>
    </Content>
  </Page>;
}
const useStyles=createThemedStyles(({ colors, fonts, pencil }) => StyleSheet.create({content:{flex:1,paddingHorizontal:20,gap:16},greeting:{fontFamily:fonts.sans,fontSize:28,lineHeight:36,color:colors.ink,marginVertical:pencil?20:6},capture:{flexDirection:'row',gap:12},captureButton:{flex:1,minHeight:48},find:{flexDirection:'row',minHeight:52,alignItems:'center'},findField:{flex:1,minHeight:52,flexDirection:'row',alignItems:'center',gap:10,paddingLeft:14},findText:{fontFamily:fonts.sans,fontSize:17,color:colors.muted},error:{fontFamily:fonts.sans,fontSize:14,color:colors.ink}}));
