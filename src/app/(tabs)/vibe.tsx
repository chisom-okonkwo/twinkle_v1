// Preserve /vibe and /discover links.
import { BurstsScreen } from "../../components/bursts-screen";
import { useAuth } from "../../providers/auth-provider";
export default function BurstsRoute() {
  const { session } = useAuth();
  return session
    ? <BurstsScreen key={session.user.id} userId={session.user.id} />
    : null;
}
