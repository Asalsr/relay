import { Tabs } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  LayoutDashboard,
  Users,
  FileText,
  Settings,
} from "lucide-react-native";

export default function AppLayout() {
  const { t } = useTranslation();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: "#1D9E75",
        tabBarInactiveTintColor: "#9B9B97",
        tabBarStyle: {
          borderTopColor: "rgba(0,0,0,0.08)",
          backgroundColor: "#FFFFFF",
          paddingBottom: 4,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "500" },
        headerStyle: { backgroundColor: "#FFFFFF" },
        headerTitleStyle: {
          fontSize: 17,
          fontWeight: "600",
          color: "#1A1A1A",
        },
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tabs.dashboard"),
          tabBarIcon: ({ color, size }) => (
            <LayoutDashboard size={size} color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="clients"
        options={{
          title: t("tabs.clients"),
          tabBarIcon: ({ color, size }) => <Users size={size} color={color} />,
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="invoices"
        options={{
          title: t("tabs.invoices"),
          tabBarIcon: ({ color, size }) => (
            <FileText size={size} color={color} />
          ),
          headerShown: false,
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: t("tabs.settings"),
          tabBarIcon: ({ color, size }) => (
            <Settings size={size} color={color} />
          ),
          headerShown: false,
        }}
      />
      <Tabs.Screen name="projects" options={{ href: null, headerShown: false }} />
      <Tabs.Screen name="summaries" options={{ href: null, headerShown: false }} />
      <Tabs.Screen name="estimates" options={{ href: null, headerShown: false }} />
      <Tabs.Screen name="recurring" options={{ href: null, headerShown: false }} />
      <Tabs.Screen name="expenses" options={{ href: null, headerShown: false }} />
      <Tabs.Screen name="reports" options={{ href: null, headerShown: false }} />
      <Tabs.Screen name="contracts" options={{ href: null, headerShown: false }} />
      <Tabs.Screen name="proposals" options={{ href: null, headerShown: false }} />
      <Tabs.Screen name="forms" options={{ href: null, headerShown: false }} />
    </Tabs>
  );
}
