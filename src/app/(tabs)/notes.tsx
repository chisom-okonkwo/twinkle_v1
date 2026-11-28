import { useLocalSearchParams } from "expo-router";
import { NotesHome } from "../../components/notes-home";
import { useAuth } from "../../providers/auth-provider";
export default function NotesRoute() {
  const { session } = useAuth();
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  return session
    ? (
      <NotesHome
        key={session.user.id}
        userId={session.user.id}
        searchFocus={focus}
      />
    )
    : null;
}
