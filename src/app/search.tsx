import {useState} from 'react';
import {takeInput} from '../lib/navigation-input';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { NotesHome } from '../components/notes-home';
import { useAuth } from '../providers/auth-provider';
export default function SearchRoute(){
 const {session}=useAuth();
 const [query]=useState(()=>takeInput(session?.user.id??'','search'));
 return session?<KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':'height'}><NotesHome key={session.user.id} userId={session.user.id} searchScreen initialQuery={typeof query==='string'?query:''}/></KeyboardAvoidingView>:null;
}
