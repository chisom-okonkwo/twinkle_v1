import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SketchBox } from './design/sketch';
import { Icon } from './design/icons';
import { colors, fonts } from './design/tokens';
export function HomeThoughtCard({loading,empty,thought,onPress,label,lines=6}:{loading:boolean;empty:boolean;thought?:string;onPress?:()=>void;label?:string;lines?:number}) {
 const [height,setHeight]=useState(0); const {fontScale}=useWindowDimensions();
 const actionHeight=onPress?Math.max(48,22*fontScale):0;
 const room=height?height-32-actionHeight-16:180;
 const fitted=Math.max(0,Math.min(lines,Math.floor(room/((empty?29:26)*Math.max(1,fontScale)))));
 return <View onLayout={event=>setHeight(event.nativeEvent.layout.height)} style={{flex:1,minHeight:80}}><SketchBox style={s.card} radius={30}>
   {loading?<View style={{flex:1,justifyContent:'center'}}><ActivityIndicator color={colors.ink} accessibilityLabel="Opening your thoughts"/></View>:<>
     {fitted?<Text style={empty?s.heading:s.thought} numberOfLines={fitted}>{empty?'Something on your mind?':thought || 'Your thoughts are here.'}</Text>:null}
     {empty&&room>29*fontScale+25*fontScale+8?<Text style={s.body}>Catch it before it goes.</Text>:null}
     <View style={{flex:1}}/>
     {onPress?<Pressable accessibilityRole="button" onPress={onPress} style={({pressed})=>[s.action,pressed&&{opacity:.6}]}><Text style={s.label}>{label}</Text><Icon name="arrow" size={22}/></Pressable>:null}
   </>}
 </SketchBox></View>;
}
const s=StyleSheet.create({card:{flex:1,minHeight:80,padding:16,gap:8,overflow:'hidden'},heading:{fontFamily:fonts.sans,fontSize:22,lineHeight:29,color:colors.ink},thought:{fontFamily:fonts.sans,fontSize:18,lineHeight:26,color:colors.ink},body:{fontFamily:fonts.sans,fontSize:17,lineHeight:25,color:colors.ink},action:{minHeight:48,flexDirection:'row',gap:12,alignItems:'center',alignSelf:'flex-start'},label:{fontFamily:fonts.sans,fontSize:16,lineHeight:22,color:colors.ink,textDecorationLine:'underline'}});
