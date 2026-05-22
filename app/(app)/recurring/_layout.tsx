import { Stack } from "expo-router";

export default function RecurringLayout() {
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
      <Stack.Screen name="index" options={{ title: "Recurring invoices" }} />
      <Stack.Screen name="new" options={{ title: "New recurring invoice" }} />
    </Stack>
  );
}
