import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

export default function InvoicesLayout() {
  const { t } = useTranslation();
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
        headerTintColor: "#1D9E75",
      }}
    >
      <Stack.Screen name="index" options={{ title: t("invoices.title") }} />
      <Stack.Screen
        name="new"
        options={{ title: t("invoices.newTitle"), presentation: "modal" }}
      />
      <Stack.Screen name="[id]" options={{ title: "" }} />
    </Stack>
  );
}
