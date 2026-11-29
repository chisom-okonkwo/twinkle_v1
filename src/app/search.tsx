import { KeyboardAvoidingView, Platform } from 'react-native';
import { NotesHome } from '../components/notes-home';
import { useAuth } from '../providers/auth-provider';
export default function SearchRoute(){
 const {session}=useAuth();
 return session?<KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':'height'}><NotesHome key={session.user.id} userId={session.user.id} searchScreen/></KeyboardAvoidingView>:null;
}
