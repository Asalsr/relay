import { Stack } from "expo-router";

export default function ContractsLayout() {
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
      <Stack.Screen name="index" options={{ title: "Contracts" }} />
      <Stack.Screen name="new" options={{ title: "New contract" }} />
      <Stack.Screen name="[id]" options={{ title: "Contract" }} />
    </Stack>
  );
}
