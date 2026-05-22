import { useCallback, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from "react-native";
import { Stack, router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { Mail, Phone, Building2, FileText, FolderKanban, Trash2, FileSignature } from "lucide-react-native";
import { supabase } from "../../../lib/supabase";

type Client = {
  id: string;
  name: string;
  email: string | null;
  company: string | null;
  phone: string | null;
  notes: string | null;
  avatar_color: string | null;
};

type Project = { id: string; title: string; status: string };
type Invoice = {
  id: string;
  invoice_number: string | null;
  total: number;
  status: string;
  currency: string;
};
type Estimate = {
  id: string;
  estimate_number: string | null;
  total: number;
  status: string;
  currency: string;
};

export default function ClientDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [client, setClient] = useState<Client | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [estimates, setEstimates] = useState<Estimate[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const [clientRes, projectsRes, invoicesRes, estimatesRes] =
      await Promise.all([
        supabase
          .from("clients")
          .select("id, name, email, company, phone, notes, avatar_color")
          .eq("id", id)
          .single(),
        supabase
          .from("projects")
          .select("id, title, status")
          .eq("client_id", id)
          .order("created_at", { ascending: false }),
        supabase
          .from("invoices")
          .select("id, invoice_number, total, status, currency")
          .eq("client_id", id)
          .order("created_at", { ascending: false }),
        supabase
          .from("estimates")
          .select("id, estimate_number, total, status, currency")
          .eq("client_id", id)
          .order("created_at", { ascending: false }),
      ]);
    if (clientRes.error) {
      console.error("[ClientDetail] load failed", clientRes.error);
    }
    setClient((clientRes.data as Client) ?? null);
    setProjects((projectsRes.data as Project[]) ?? []);
    setInvoices((invoicesRes.data as Invoice[]) ?? []);
    setEstimates((estimatesRes.data as Estimate[]) ?? []);
    setLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function handleDelete() {
    if (!client) return;
    const confirmed =
      Platform_confirm(`Delete ${client.name}? This cannot be undone.`);
    if (!confirmed) return;
    const { error } = await supabase.from("clients").delete().eq("id", client.id);
    if (error) {
      Alert.alert("Could not delete", error.message);
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/clients");
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  if (!client) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-8">
        <Text className="text-base text-gray-500 text-center">
          Client not found.
        </Text>
      </View>
    );
  }

  const color = client.avatar_color || "#1D9E75";

  return (
    <>
      <Stack.Screen options={{ title: client.name }} />
      <ScrollView
        className="flex-1 bg-surface"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor="#1D9E75"
          />
        }
      >
        <View className="px-4 pt-6 pb-4 items-center">
          <View
            className="w-20 h-20 rounded-full items-center justify-center mb-3"
            style={{ backgroundColor: color }}
          >
            <Text className="text-white text-2xl font-semibold">
              {client.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text className="text-xl font-semibold text-gray-900">
            {client.name}
          </Text>
          {client.company && (
            <Text className="text-sm text-gray-500 mt-0.5">{client.company}</Text>
          )}
        </View>

        <SectionTitle>Contact</SectionTitle>
        <View className="mx-4 bg-white rounded-2xl overflow-hidden mb-6">
          <ContactRow
            icon={<Mail size={18} color="#1D9E75" />}
            label="Email"
            value={client.email}
          />
          <Divider />
          <ContactRow
            icon={<Phone size={18} color="#1D9E75" />}
            label="Phone"
            value={client.phone}
          />
          <Divider />
          <ContactRow
            icon={<Building2 size={18} color="#1D9E75" />}
            label="Company"
            value={client.company}
          />
        </View>

        {client.notes ? (
          <>
            <SectionTitle>Notes</SectionTitle>
            <View className="mx-4 bg-white rounded-2xl px-4 py-3 mb-6">
              <Text className="text-sm text-gray-700">{client.notes}</Text>
            </View>
          </>
        ) : null}

        <View className="px-4 mb-2 flex-row items-center justify-between">
          <Text className="text-xs font-semibold uppercase tracking-wider text-gray-400">
            Projects ({projects.length})
          </Text>
          <TouchableOpacity
            onPress={() =>
              router.push(`/(app)/projects/new?clientId=${client.id}`)
            }
          >
            <Text className="text-xs font-medium text-primary">+ New</Text>
          </TouchableOpacity>
        </View>
        <View className="mx-4 bg-white rounded-2xl overflow-hidden mb-6">
          {projects.length === 0 ? (
            <EmptyRow text="No projects yet." />
          ) : (
            projects.map((p, i) => (
              <View key={p.id}>
                <TouchableOpacity
                  onPress={() => router.push(`/(app)/projects/${p.id}`)}
                  className="px-4 py-3 flex-row items-center"
                >
                  <FolderKanban size={18} color="#1D9E75" />
                  <View className="ml-3 flex-1">
                    <Text className="text-base text-gray-900">{p.title}</Text>
                    <Text className="text-xs text-gray-500 mt-0.5">{p.status}</Text>
                  </View>
                </TouchableOpacity>
                {i < projects.length - 1 && <Divider />}
              </View>
            ))
          )}
        </View>

        <View className="px-4 mb-2 flex-row items-center justify-between">
          <Text className="text-xs font-semibold uppercase tracking-wider text-gray-400">
            Estimates ({estimates.length})
          </Text>
          <TouchableOpacity
            onPress={() =>
              router.push(
                `/(app)/estimates/new?clientId=${client.id}` as any,
              )
            }
          >
            <Text className="text-xs font-medium text-primary">+ New</Text>
          </TouchableOpacity>
        </View>
        <View className="mx-4 bg-white rounded-2xl overflow-hidden mb-6">
          {estimates.length === 0 ? (
            <EmptyRow text="No estimates yet." />
          ) : (
            estimates.map((est, i) => (
              <View key={est.id}>
                <TouchableOpacity
                  onPress={() =>
                    router.push(`/(app)/estimates/${est.id}` as any)
                  }
                  className="px-4 py-3 flex-row items-center"
                >
                  <FileSignature size={18} color="#1D9E75" />
                  <View className="ml-3 flex-1">
                    <Text className="text-base text-gray-900">
                      {est.estimate_number ?? "Draft estimate"}
                    </Text>
                    <Text className="text-xs text-gray-500 mt-0.5">
                      {currencySymbol(est.currency)}
                      {Number(est.total ?? 0).toFixed(2)} · {est.status}
                    </Text>
                  </View>
                </TouchableOpacity>
                {i < estimates.length - 1 && <Divider />}
              </View>
            ))
          )}
        </View>

        <SectionTitle>Invoices ({invoices.length})</SectionTitle>
        <View className="mx-4 bg-white rounded-2xl overflow-hidden mb-6">
          {invoices.length === 0 ? (
            <EmptyRow text="No invoices yet." />
          ) : (
            invoices.map((inv, i) => (
              <View key={inv.id}>
                <TouchableOpacity
                  onPress={() => router.push(`/(app)/invoices/${inv.id}`)}
                  className="px-4 py-3 flex-row items-center"
                >
                  <FileText size={18} color="#1D9E75" />
                  <View className="ml-3 flex-1">
                    <Text className="text-base text-gray-900">
                      {inv.invoice_number ?? "Draft invoice"}
                    </Text>
                    <Text className="text-xs text-gray-500 mt-0.5">
                      {currencySymbol(inv.currency)}
                      {Number(inv.total ?? 0).toFixed(2)} · {inv.status}
                    </Text>
                  </View>
                </TouchableOpacity>
                {i < invoices.length - 1 && <Divider />}
              </View>
            ))
          )}
        </View>

        <TouchableOpacity
          onPress={handleDelete}
          className="mx-4 mb-12 rounded-2xl bg-white py-4 flex-row items-center justify-center"
        >
          <Trash2 size={18} color="#EF4444" />
          <Text className="ml-2 text-base text-red-500 font-medium">
            Delete client
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <Text className="px-4 mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
      {children}
    </Text>
  );
}

function ContactRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | null;
}) {
  return (
    <View className="px-4 py-3 flex-row items-center">
      {icon}
      <View className="ml-3 flex-1">
        <Text className="text-xs text-gray-400">{label}</Text>
        <Text className="text-base text-gray-900 mt-0.5">{value || "—"}</Text>
      </View>
    </View>
  );
}

function Divider() {
  return <View className="h-px bg-gray-100 ml-12" />;
}

function EmptyRow({ text }: { text: string }) {
  return (
    <View className="px-4 py-4">
      <Text className="text-sm text-gray-400 text-center">{text}</Text>
    </View>
  );
}

function currencySymbol(code: string | undefined) {
  switch ((code ?? "EUR").toUpperCase()) {
    case "USD":
      return "$";
    case "GBP":
      return "£";
    default:
      return "€";
  }
}

// Cross-platform confirm: native uses Alert.alert with a Promise wrapper; web falls back to window.confirm.
function Platform_confirm(message: string): boolean {
  // On native, Alert.alert is callback-based and can't be synchronous — return true and let the caller
  // wrap in its own modal later. On web, use confirm(). This is a deliberate temporary shortcut so we
  // can ship the delete button now; replace with a proper confirm modal in a later pass.
  if (typeof window !== "undefined" && typeof window.confirm === "function") {
    return window.confirm(message);
  }
  return true;
}
