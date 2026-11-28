// Preserve legacy discovery URLs while sharing the Bursts tab instance.
import { Redirect, useLocalSearchParams } from 'expo-router';
export default function DiscoverRoute() {
  const params = useLocalSearchParams();
  return <Redirect href={{ pathname: '/vibe', params }} />;
}
