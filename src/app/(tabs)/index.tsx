import { HomeOverview } from '../../components/home-overview';
import { useAuth } from '../../providers/auth-provider';
export default function NotesRoute() {
  const { session } = useAuth();
  return session ? <HomeOverview key={session.user.id} userId={session.user.id} /> : null;
}
