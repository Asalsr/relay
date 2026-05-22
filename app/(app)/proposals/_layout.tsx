import { Stack } from "expo-router";

export default function ProposalsLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: "#FFFFFF" },
        headerTitleStyle: {
          fontSize: 17,
          fontWeight: "600",
          color: "#1A1A1A",
        },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ title: "Proposals" }} />
      <Stack.Screen name="new" options={{ title: "New proposal" }} />
      <Stack.Screen name="[id]" options={{ title: "Proposal" }} />
    </Stack>
  );
}
