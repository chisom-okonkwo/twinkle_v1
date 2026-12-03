import { createContext, useCallback, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useAuth } from '../../providers/auth-provider';
import { sessionStorage } from '../../lib/session-storage';
import { appearancePreferences, type Appearance } from '../../lib/appearance-preference';
import { colors as currentColors, fonts as currentFonts } from './tokens';

const pencilColors: typeof currentColors = {
  paper:'#FFFFFF',canvas:'#FFFFFF',library:'#FFFFFF',editor:'#FFFFFF',white:'#FFFFFF',
  ink:'#222222',muted:'#565656',faint:'#696969',line:'#B4B4B4',boundary:'#565656',disabled:'#777777',
  soft:'#F2F2F2',accent:'#F2F2F2',green:'#222222',lilac:'#FFFFFF',lilacInk:'#222222',
};
const current = { appearance:'current' as Appearance, pencil:false, colors:currentColors, fonts:{...currentFonts,display:currentFonts.semibold,clean:currentFonts.sans} };
const pencil = { appearance:'pencil' as Appearance, pencil:true, colors:pencilColors, fonts:{...currentFonts,display:'LilitaOne',clean:'Nunito'} };
export type AppearanceTheme = typeof current;
const ThemeContext = createContext<AppearanceTheme>(current);
const ControlContext = createContext<{setAppearance:(choice:Appearance)=>Promise<void>}>({setAppearance:async()=>{}});
const preferences = appearancePreferences(sessionStorage);

export function AppearanceProvider({children}:PropsWithChildren) {
  const {session} = useAuth();
  const owner = session?.user.id ?? '';
  const [choice,setChoice] = useState({owner:'',appearance:'current' as Appearance});
  useEffect(()=>{
    let active=true;
    if(owner) void preferences.read(owner).then(appearance=>{if(active)setChoice({owner,appearance});});
    return ()=>{active=false;};
  },[owner]);
  const setAppearance=useCallback(async(appearance:Appearance)=>{
    if(!owner)return;
    setChoice({owner,appearance});
    await preferences.write(owner,appearance);
  },[owner]);
  const control=useMemo(()=>({setAppearance}),[setAppearance]);
  const ready=!owner||choice.owner===owner;
  const theme=owner&&choice.owner===owner&&choice.appearance==='pencil'?pencil:current;
  return <ControlContext.Provider value={control}><ThemeContext.Provider value={theme}>
    {ready?children:<View style={{flex:1,backgroundColor:currentColors.paper,alignItems:'center',justifyContent:'center'}}><ActivityIndicator accessibilityLabel="Restoring your appearance" color={currentColors.ink}/></View>}
  </ThemeContext.Provider></ControlContext.Provider>;
}
export function useAppearance(){return useContext(ThemeContext);}
export function useAppearanceControl(){return useContext(ControlContext);}
// Each factory keeps the original style objects for Current, with explicit Pencil variants.
export function createThemedStyles<T>(factory:(theme:AppearanceTheme)=>T) {
  let currentStyles:T|undefined, pencilStyles:T|undefined;
  return function useThemedStyles():T {
    const theme=useAppearance();
    if(theme.pencil)return pencilStyles??(pencilStyles=factory(pencil));
    return currentStyles??(currentStyles=factory(current));
  };
}
