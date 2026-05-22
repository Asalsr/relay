import { Stack } from "expo-router";

export default function FormsLayout() {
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
      <Stack.Screen name="index" options={{ title: "Intake forms" }} />
      <Stack.Screen name="new" options={{ title: "New form" }} />
      <Stack.Screen name="[id]/index" options={{ title: "Form" }} />
      <Stack.Screen
        name="[id]/responses"
        options={{ title: "Responses" }}
      />
    </Stack>
  );
}
