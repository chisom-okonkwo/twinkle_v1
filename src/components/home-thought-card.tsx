import { createThemedStyles, useAppearance } from './design/appearance';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SketchBox, SketchOutline } from './design/sketch';
import { Icon } from './design/icons';

export function HomeThoughtCard({loading,empty,thought,onPress,label,lines=6}:{loading:boolean;empty:boolean;thought?:string;onPress?:()=>void;label?:string;lines?:number}) {
  const s = useStyles();
  const { colors, pencil } = useAppearance();

 const [height,setHeight]=useState(0);
 const [measuredAction,setMeasuredAction]=useState(0); const {fontScale,width,height:windowHeight}=useWindowDimensions();
 const actionHeight=onPress?Math.max(48,22*fontScale,pencil?measuredAction:0):0;
 const room=height?height-(pencil?44:32)-actionHeight-16:180;
 const fitted=Math.max(0,Math.min(lines,Math.floor(room/((empty?(pencil?32:29):(pencil?28:26))*Math.max(1,fontScale)))));
 return <View onLayout={event=>setHeight(event.nativeEvent.layout.height)} style={{flex:pencil?undefined:1,minHeight:80,height:pencil?Math.max(fontScale>1.4?180*fontScale:110,Math.min((Math.min(width,600)-40)*.72,windowHeight-420)):undefined}}><SketchBox style={s.card} radius={pencil?32:30}>
   {loading?<View style={{flex:1,justifyContent:'center'}}><ActivityIndicator color={colors.ink} accessibilityLabel="Opening your thoughts"/></View>:<>
     {fitted?<Text style={empty?s.heading:s.thought} numberOfLines={fitted}>{empty?'Something on your mind?':thought || 'Your thoughts are here.'}</Text>:null}
     {empty&&room>29*fontScale+25*fontScale+8?<Text style={s.body}>Catch it before it goes.</Text>:null}
     <View style={{flex:1}}/>
     {onPress?<Pressable onLayout={event=>setMeasuredAction(event.nativeEvent.layout.height)} accessibilityRole="button" onPress={onPress} style={({pressed})=>[s.action,pressed&&{opacity:.6}]}><>{pencil&&!empty?<SketchOutline radius={7}/>:null}<Text style={[s.label,pencil&&!empty&&{textDecorationLine:"none"}]}>{label}</Text></><Icon name="arrow" size={22}/></Pressable>:null}
   </>}
 </SketchBox></View>;
}
const useStyles=createThemedStyles(({ colors, fonts, pencil }) => StyleSheet.create({card:{flex:1,minHeight:80,padding:pencil?22:16,gap:8,overflow:'hidden'},heading:{fontFamily:fonts.sans,fontSize:pencil?24:22,lineHeight:pencil?32:29,color:colors.ink},thought:{fontFamily:fonts.sans,fontSize:pencil?20:18,lineHeight:pencil?28:26,color:colors.ink},body:{fontFamily:fonts.sans,fontSize:17,lineHeight:25,color:colors.ink},action:{minHeight:48,flexDirection:'row',gap:12,alignItems:'center',alignSelf:'flex-start',maxWidth:pencil?'100%':undefined,paddingHorizontal:pencil?10:0},label:{flexShrink:pencil?1:undefined,fontFamily:fonts.sans,fontSize:16,lineHeight:22,color:colors.ink,textDecorationLine:'underline'}}));
