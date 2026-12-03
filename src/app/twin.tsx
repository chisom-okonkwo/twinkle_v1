import { useState } from "react";
import { takeInput } from "../lib/navigation-input";
import { router } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { IconButton, Page, useDesign } from "../components/design/primitives";
import { TwinPanel } from "../components/twin-panel";
import { useAuth } from "../providers/auth-provider";
export default function TwinRoute() {
  const { session } = useAuth();
  const [query] = useState(() => takeInput(session?.user.id ?? "", "twin"));
  const design = useDesign();
  return (
    <Page>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          padding: 16,
          gap: 12,
        }}
      >
        <IconButton name="back" label="Back" onPress={() => router.back()} />
        <Text accessibilityRole="header" style={design.title}>Twin</Text>
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
      >
        {session
          ? <TwinPanel userId={session.user.id} initialQuery={query} />
          : null}
      </ScrollView>
    </Page>
  );
}
