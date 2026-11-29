import { useEffect, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors } from './tokens';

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
  return <Image source={require('../../../assets/sketch/paper-grain.png')} resizeMode="repeat" pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity: .14 }]} />;
}
// Nine-slice pencil drawing: corners keep their radius/stroke at every card size.
// Only straight edge strips stretch; no layout measurement or per-frame drawing.
export function SketchOutline({ radius = 25, color = colors.ink }: { radius?: number; color?: string }) {
  const c = require('../../../assets/sketch/corner.png'), e = require('../../../assets/sketch/edge.png');
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    {([['top','left',0],['top','right',90],['bottom','right',180],['bottom','left',270]] as const).map(([y,x,rotate]) => <Image key={y+x} source={c} style={{ position:'absolute',[y]:0,[x]:0,width:radius,height:radius,tintColor:color,transform:[{rotate:rotate+'deg'}] }} />)}
    {(['top','bottom'] as const).map(y => <View key={y} style={{position:'absolute',[y]:0,left:radius,right:radius,height:3}}><Image source={e} resizeMode="stretch" style={{width:'100%',height:3,tintColor:color}}/></View>)}
    {(['left','right'] as const).map(x => <View key={x} style={{position:'absolute',[x]:1,top:radius,bottom:radius,width:1.6,backgroundColor:color,opacity:.9}} />)}
  </View>;
}
export function SketchBox({children,style,radius=25}:PropsWithChildren<{style?:StyleProp<ViewStyle>;radius?:number}>) {
  return <View style={[{backgroundColor:colors.white,borderRadius:radius},style]}><SketchOutline radius={radius}/>{children}</View>;
}
export function PencilLine() { return <Image source={require('../../../assets/sketch/edge.png')} accessible={false} resizeMode="stretch" style={{height:3,width:'100%',tintColor:colors.ink,opacity:.8}} />; }
