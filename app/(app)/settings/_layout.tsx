import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

export default function SettingsLayout() {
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
      }}
    >
      <Stack.Screen name="index" options={{ title: t("settings.title") }} />
    </Stack>
  );
}
