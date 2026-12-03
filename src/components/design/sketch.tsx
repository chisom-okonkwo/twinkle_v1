import { useAppearance } from './appearance';
import Svg, { Path } from 'react-native-svg';
import { pencilPaths } from '../../lib/pencil-path';
import { useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';


export function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    let current = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (current) setReduced(value); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { current = false; sub.remove(); };
  }, []);
  return reduced;
}
export function PaperTexture() {
  const {pencil}=useAppearance();
  if(pencil)return null;
  return <Image source={require('../../../assets/sketch/paper-grain.png')} resizeMode="repeat" pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity: .14 }]} />;
}
// Nine-slice pencil drawing: corners keep their radius/stroke at every card size.
// Only straight edge strips stretch; no layout measurement or per-frame drawing.
export function SketchOutline({ radius = 25, color }: { radius?: number; color?: string }) {
  const theme=useAppearance();
  color ??= theme.colors.ink;
  if(theme.pencil)return <PencilOutline radius={radius} color={color}/>;
  const c = require('../../../assets/sketch/corner.png'), e = require('../../../assets/sketch/edge.png');
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    {([['top','left',0],['top','right',90],['bottom','right',180],['bottom','left',270]] as const).map(([y,x,rotate]) => <Image key={y+x} source={c} style={{ position:'absolute',[y]:0,[x]:0,width:radius,height:radius,tintColor:color,transform:[{rotate:rotate+'deg'}] }} />)}
    {(['top','bottom'] as const).map(y => <View key={y} style={{position:'absolute',[y]:0,left:radius,right:radius,height:3}}><Image source={e} resizeMode="stretch" style={{width:'100%',height:3,tintColor:color}}/></View>)}
    {(['left','right'] as const).map(x => <View key={x} style={{position:'absolute',[x]:1,top:radius,bottom:radius,width:1.6,backgroundColor:color,opacity:.9}} />)}
  </View>;
}
export function SketchBox({children,style,radius=25}:PropsWithChildren<{style?:StyleProp<ViewStyle>;radius?:number}>) {
  const { colors, pencil } = useAppearance();

  return <View style={[{backgroundColor:colors.white,borderRadius:pencil?radius*1.5:radius},style]}><SketchOutline radius={radius}/>{children}</View>;
}
export function PencilLine({quiet=false}:{quiet?:boolean}={}) {
  const { colors, pencil } = useAppearance();
 return <Image source={require('../../../assets/sketch/edge.png')} accessible={false} resizeMode="stretch" style={{height:quiet&&pencil?1:3,width:'100%',tintColor:quiet&&pencil?colors.line:colors.ink,opacity:.8}} />; }

function PencilOutline({radius,color}:{radius:number;color:string}) {
  const [size,setSize]=useState({width:0,height:0});
  const paths=useMemo(()=>pencilPaths(size.width,size.height,radius),[size.width,size.height,radius]);
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill} onLayout={({nativeEvent:{layout}})=>setSize(old=>old.width===layout.width&&old.height===layout.height?old:{width:layout.width,height:layout.height})}>
    {paths.length?<Svg width={size.width} height={size.height} aria-hidden={true}>
      {paths.map((d,i)=><Path key={i} d={d} fill="none" stroke={color} strokeWidth={radius>=24?(i?1.15:2.15):(i?.6:1.05)} strokeOpacity={i?.65:.96} strokeLinecap="round" strokeLinejoin="round"/>)}
    </Svg>:null}
  </View>;
}
