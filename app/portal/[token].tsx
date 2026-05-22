import { useCallback, useEffect, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  ActivityIndicator,
  TouchableOpacity,
  TextInput,
  Linking,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Image,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  FileText,
  Paperclip,
  ExternalLink,
  Send,
  Eye,
  Download,
} from "lucide-react-native";
import { apiUrl } from "../../lib/api";
import { portalLabels, isRTL, portalLocale, type PortalLabels } from "../../lib/portal-i18n";

type PortalUpdate = {
  id: string;
  project_id: string;
  content: string;
  type: string;
  created_at: string;
};
type PortalFile = {
  id: string;
  project_id: string;
  update_id: string | null;
  name: string;
  public_url: string;
  mime_type: string | null;
  size_bytes: number | null;
  created_at: string;
};
type PortalInvoice = {
  id: string;
  project_id: string;
  invoice_number: string | null;
  total: number;
  currency: string;
  status: string;
  due_date: string | null;
  stripe_payment_link_url: string | null;
};
type PortalEstimate = {
  id: string;
  project_id: string | null;
  estimate_number: string | null;
  total: number;
  currency: string;
  status: string;
  valid_until: string | null;
};
type ProposalPricingOption = {
  id: string;
  name: string;
  price: string;
  currency: string;
  description: string;
};
type ProposalSection =
  | { id: string; type: "text"; heading: string; body: string }
  | {
      id: string;
      type: "pricing";
      heading: string;
      options: ProposalPricingOption[];
    };
type PortalProposal = {
  id: string;
  title: string;
  sections: ProposalSection[];
  selected_option_id: string | null;
  status: "sent" | "accepted" | "declined" | "expired";
  valid_until: string | null;
  accepted_at: string | null;
  declined_at: string | null;
  share_token: string;
  created_at: string;
};
type PortalMessage = {
  id: string;
  project_id: string;
  sender_type: "freelancer" | "client";
  sender_name: string | null;
  content: string;
  created_at: string;
};
type PortalProject = {
  id: string;
  title: string;
  status: string;
  description: string | null;
  budget: number | null;
  currency: string | null;
  start_date: string | null;
  end_date: string | null;
  updates: PortalUpdate[];
  files: PortalFile[];
  invoices: PortalInvoice[];
  estimates: PortalEstimate[];
  messages: PortalMessage[];
};
type PortalData = {
  client: {
    id: string;
    name: string;
    company: string | null;
    email: string | null;
    avatar_color: string | null;
    language: string | null;
  };
  branding: {
    business_name: string | null;
    logo_url: string | null;
    brand_color: string | null;
    white_label: boolean;
  };
  projects: PortalProject[];
  standaloneEstimates: PortalEstimate[];
  proposals?: PortalProposal[];
};

export default function PortalScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(
        apiUrl(`/api/portal?token=${encodeURIComponent(token)}`),
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.error || "Could not load your portal.");
        setData(null);
      } else {
        const json = (await res.json()) as PortalData;
        setData(json);
        setError(null);
      }
    } catch (e: any) {
      setError(e?.message || "Network error");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  // Mark freelancer messages as read once the page loads with data.
  useEffect(() => {
    if (!data || !token) return;
    for (const p of data.projects) {
      fetch(apiUrl("/api/portal/message"), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, projectId: p.id }),
      }).catch(() => {});
    }
  }, [data, token]);

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  if (error || !data) {
    return (
      <View className="flex-1 items-center justify-center bg-surface px-8">
        <Text className="text-base text-gray-500 text-center">
          {error || "Portal not found."}
        </Text>
      </View>
    );
  }

  // Brand color override (Studio tier) wins over client.avatar_color
  const color =
    data.branding?.brand_color || data.client.avatar_color || "#1D9E75";
  const lang = data.client.language || "en";
  const labels = portalLabels(lang);
  const writingDir = isRTL(lang) ? "rtl" : "ltr";
  const locale = portalLocale(lang);
  const businessLogo = data.branding?.logo_url;
  const businessName = data.branding?.business_name;
  const whiteLabel = data.branding?.white_label ?? false;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1 bg-surface"
      style={
        Platform.OS === "web"
          ? ({ direction: writingDir } as any)
          : undefined
      }
    >
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 48 }}
      >
        <View
          className="px-5 pt-10 pb-6"
          style={{ backgroundColor: `${color}11` }}
        >
          {businessLogo ? (
            <View className="mb-4 flex-row items-center">
              <Image
                source={{ uri: businessLogo }}
                style={{ width: 48, height: 48, borderRadius: 8 }}
                resizeMode="contain"
              />
              {businessName && (
                <Text className="ml-3 text-base font-semibold text-gray-900">
                  {businessName}
                </Text>
              )}
            </View>
          ) : null}
          <View
            className="w-14 h-14 rounded-full items-center justify-center mb-3"
            style={{ backgroundColor: color }}
          >
            <Text className="text-white text-xl font-semibold">
              {data.client.name.charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text className="text-2xl font-semibold text-gray-900">
            {labels.greetingHi.replace("{name}", data.client.name)}
          </Text>
          <Text className="text-sm text-gray-500 mt-1">
            {labels.greetingSub}
          </Text>
        </View>

        {data.proposals && data.proposals.length > 0 && (
          <View className="mt-6">
            <View className="px-5 mb-2">
              <Text className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                Proposals
              </Text>
            </View>
            <View className="mx-5 gap-3">
              {data.proposals.map((p) => (
                <ProposalCard
                  key={p.id}
                  proposal={p}
                  token={token}
                  labels={labels}
                  onChanged={load}
                />
              ))}
            </View>
          </View>
        )}

        {data.standaloneEstimates && data.standaloneEstimates.length > 0 && (
          <View className="mt-6">
            <View className="px-5 mb-2">
              <Text className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                {labels.sections.estimates}
              </Text>
            </View>
            <View className="mx-5 bg-white rounded-2xl overflow-hidden">
              {data.standaloneEstimates.map((est, i, arr) => (
                <View key={est.id}>
                  <EstimateRow
                    estimate={est}
                    token={token}
                    labels={labels}
                    onChanged={load}
                  />
                  {i < arr.length - 1 && (
                    <View className="h-px bg-gray-100 ml-4" />
                  )}
                </View>
              ))}
            </View>
          </View>
        )}

        {data.projects.length === 0 ? (
          <View className="px-5 py-12">
            <Text className="text-base text-gray-500 text-center">
              {labels.noProjects}
            </Text>
          </View>
        ) : (
          data.projects.map((p) => (
            <ProjectSection
              key={p.id}
              project={p}
              token={token as string}
              onSent={load}
              labels={labels}
              locale={locale}
            />
          ))
        )}

        {!whiteLabel && (
          <Text className="text-xs text-gray-400 text-center mt-8 px-5">
            {labels.poweredBy}
          </Text>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ProjectSection({
  project,
  token,
  onSent,
  labels,
  locale,
}: {
  project: PortalProject;
  token: string;
  onSent: () => void;
  labels: PortalLabels;
  locale: string;
}) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  async function send() {
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    try {
      const res = await fetch(apiUrl("/api/portal/message"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          projectId: project.id,
          content: text,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `HTTP ${res.status}`);
      }
      setDraft("");
      onSent();
    } catch (e: any) {
      Alert.alert("Could not send", e?.message || "Network error");
    } finally {
      setSending(false);
    }
  }

  return (
    <View className="mt-6">
      <View className="px-5 mb-3 flex-row items-center justify-between">
        <Text className="text-lg font-semibold text-gray-900">
          {project.title}
        </Text>
        <StatusBadge status={project.status} labels={labels} />
      </View>

      {project.description && (
        <View className="mx-5 mb-4 bg-white rounded-2xl px-4 py-3">
          <Text className="text-sm text-gray-700">{project.description}</Text>
        </View>
      )}

      <Section title={labels.sections.updates}>
        {project.updates.length === 0 ? (
          <EmptyText text={labels.noUpdates} />
        ) : (
          project.updates.map((u) => (
            <View key={u.id} className="bg-white rounded-2xl px-4 py-3 mb-2">
              <Text className="text-xs text-gray-400 mb-1">
                {formatDate(u.created_at, locale)}
              </Text>
              <Text className="text-base text-gray-800">{u.content}</Text>
              {project.files
                .filter((f) => f.update_id === u.id)
                .map((f) => (
                  <FileLink key={f.id} file={f} />
                ))}
            </View>
          ))
        )}
      </Section>

      {project.files.some((f) => !f.update_id) && (
        <Section title={labels.sections.files}>
          <View className="bg-white rounded-2xl overflow-hidden">
            {project.files
              .filter((f) => !f.update_id)
              .map((f, i, arr) => (
                <View key={f.id}>
                  <StandaloneFileRow file={f} locale={locale} />
                  {i < arr.length - 1 && (
                    <View className="h-px bg-gray-100 ml-4" />
                  )}
                </View>
              ))}
          </View>
        </Section>
      )}

      {project.estimates && project.estimates.length > 0 && (
        <Section title={labels.sections.estimates}>
          <View className="bg-white rounded-2xl overflow-hidden">
            {project.estimates.map((est, i, arr) => (
              <View key={est.id}>
                <EstimateRow
                  estimate={est}
                  token={token}
                  labels={labels}
                  onChanged={onSent}
                />
                {i < arr.length - 1 && (
                  <View className="h-px bg-gray-100 ml-4" />
                )}
              </View>
            ))}
          </View>
        </Section>
      )}

      {project.invoices.length > 0 && (
        <Section title={labels.sections.invoices}>
          <View className="bg-white rounded-2xl overflow-hidden">
            {project.invoices.map((inv, i, arr) => (
              <View key={inv.id}>
                <InvoiceRow invoice={inv} token={token} labels={labels} />
                {i < arr.length - 1 && (
                  <View className="h-px bg-gray-100 ml-4" />
                )}
              </View>
            ))}
          </View>
        </Section>
      )}

      <Section title={labels.sections.messages}>
        {project.messages.length === 0 ? (
          <EmptyText text={labels.noMessages} />
        ) : (
          <View>
            {project.messages.map((m) => (
              <PortalMessageBubble key={m.id} message={m} labels={labels} locale={locale} />
            ))}
          </View>
        )}
        <View className="flex-row items-end mt-3">
          <TextInput
            className="flex-1 bg-white rounded-2xl px-4 py-2.5 text-base text-gray-900 border border-gray-100 mr-2"
            placeholder={labels.sendMessage}
            placeholderTextColor="#9B9B97"
            value={draft}
            onChangeText={setDraft}
            multiline
            style={{ maxHeight: 120 }}
          />
          <TouchableOpacity
            onPress={send}
            disabled={sending || !draft.trim()}
            className={`w-10 h-10 rounded-full items-center justify-center ${
              sending || !draft.trim() ? "bg-gray-200" : "bg-primary"
            }`}
          >
            <Send size={18} color="white" />
          </TouchableOpacity>
        </View>
      </Section>
    </View>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <View className="px-5 mt-2 mb-2">
      <Text className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-2">
        {title}
      </Text>
      {children}
    </View>
  );
}

function EmptyText({ text }: { text: string }) {
  return (
    <View className="bg-white rounded-2xl px-4 py-4">
      <Text className="text-sm text-gray-400 text-center">{text}</Text>
    </View>
  );
}

function FileLink({ file }: { file: PortalFile }) {
  return (
    <View className="flex-row items-center mt-2 pt-2 border-t border-gray-100">
      <TouchableOpacity
        onPress={() => Linking.openURL(file.public_url)}
        className="flex-row items-center flex-1"
      >
        <Paperclip size={14} color="#1D9E75" />
        <Text
          className="text-sm text-primary ml-2 flex-1"
          numberOfLines={1}
        >
          {file.name}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => downloadUrl(file.public_url, file.name)}
        className="p-1 ml-2"
        accessibilityLabel="Download"
      >
        <Download size={14} color="#6B6B68" />
      </TouchableOpacity>
    </View>
  );
}

function StandaloneFileRow({
  file,
  locale,
}: {
  file: PortalFile;
  locale: string;
}) {
  const isImage = (file.mime_type ?? "").startsWith("image/");
  return (
    <View className="flex-row items-center p-3">
      <TouchableOpacity
        onPress={() => Linking.openURL(file.public_url)}
        className="flex-row items-center flex-1"
      >
        <View className="w-10 h-10 rounded-lg bg-surface items-center justify-center mr-3 overflow-hidden">
          {isImage ? (
            <Image
              source={{ uri: file.public_url }}
              style={{ width: 40, height: 40 }}
              resizeMode="cover"
            />
          ) : (
            <Paperclip size={18} color="#1D9E75" />
          )}
        </View>
        <View className="flex-1">
          <Text className="text-sm font-medium text-gray-900" numberOfLines={1}>
            {file.name}
          </Text>
          <Text className="text-xs text-gray-500 mt-0.5">
            {formatDate(file.created_at, locale)}
            {file.size_bytes ? ` · ${formatBytes(file.size_bytes)}` : ""}
          </Text>
        </View>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => downloadUrl(file.public_url, file.name)}
        className="p-2 ml-2"
        accessibilityLabel="Download"
      >
        <Download size={18} color="#1D9E75" />
      </TouchableOpacity>
    </View>
  );
}

function InvoiceRow({
  invoice,
  token,
  labels,
}: {
  invoice: PortalInvoice;
  token: string | string[] | undefined;
  labels: PortalLabels;
}) {
  const symbol = currencySymbol(invoice.currency);
  const tokenStr = Array.isArray(token) ? token[0] : token;
  const pdfUrl = tokenStr
    ? apiUrl(
        `/api/invoices/${invoice.id}/pdf?token=${encodeURIComponent(tokenStr)}`,
      )
    : null;
  const showPay =
    invoice.status !== "paid" && Boolean(invoice.stripe_payment_link_url);
  const statusLabel =
    (labels.invoiceStatus as any)[invoice.status] ?? invoice.status;
  return (
    <View className="p-3">
      <View className="flex-row items-center">
        <View className="w-10 h-10 rounded-lg bg-surface items-center justify-center mr-3">
          <FileText size={18} color="#1D9E75" />
        </View>
        <View className="flex-1">
          <Text className="text-sm font-medium text-gray-900">
            {invoice.invoice_number ?? "Invoice"}
          </Text>
          <Text className="text-xs text-gray-500 mt-0.5">
            {symbol}
            {Number(invoice.total).toFixed(2)} · {statusLabel}
            {invoice.due_date
              ? ` · ${labels.due.replace("{date}", invoice.due_date)}`
              : ""}
          </Text>
        </View>
      </View>
      <View className="flex-row gap-2 mt-3">
        {pdfUrl && (
          <TouchableOpacity
            onPress={() => Linking.openURL(pdfUrl)}
            className="flex-1 rounded-xl py-2 border border-gray-200 flex-row items-center justify-center"
          >
            <Download size={14} color="#1A1A1A" />
            <Text className="text-sm text-gray-900 font-medium ml-1.5">
              {labels.pdf}
            </Text>
          </TouchableOpacity>
        )}
        {showPay && (
          <TouchableOpacity
            onPress={() => Linking.openURL(invoice.stripe_payment_link_url!)}
            className="flex-1 rounded-xl py-2 bg-primary flex-row items-center justify-center"
          >
            <ExternalLink size={14} color="white" />
            <Text className="text-sm text-white font-semibold ml-1.5">
              {labels.payNow}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

function ProposalCard({
  proposal,
  token,
  labels,
  onChanged,
}: {
  proposal: PortalProposal;
  token: string | string[] | undefined;
  labels: PortalLabels;
  onChanged: () => void;
}) {
  const tokenStr = Array.isArray(token) ? token[0] : token;
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(
    proposal.selected_option_id,
  );
  const sections = Array.isArray(proposal.sections) ? proposal.sections : [];
  const canDecide = proposal.status === "sent";
  const isAccepted = proposal.status === "accepted";
  const isDeclined = proposal.status === "declined";

  const hasPricing = sections.some(
    (s) => s.type === "pricing" && s.options.length > 0,
  );

  async function decide(decision: "accept" | "decline") {
    if (!tokenStr) return;
    if (decision === "accept" && hasPricing && !picked) {
      Alert.alert("Pick an option", "Choose a package to accept.");
      return;
    }
    if (decision === "decline") {
      const ok =
        Platform.OS === "web" && typeof window !== "undefined"
          ? window.confirm(labels.confirmDecline)
          : true;
      if (!ok) return;
    }
    setBusy(true);
    try {
      const res = await fetch(apiUrl(`/api/proposals/${proposal.id}/decide`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: tokenStr,
          decision,
          selectedOptionId: decision === "accept" ? picked : undefined,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `HTTP ${res.status}`);
      }
      onChanged();
    } catch (e: any) {
      Alert.alert(labels.commonError, e?.message || "Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="bg-white rounded-2xl px-4 py-4">
      <View className="flex-row items-start mb-3">
        <View className="flex-1">
          <Text className="text-base font-semibold text-gray-900">
            {proposal.title}
          </Text>
          {proposal.valid_until ? (
            <Text className="text-xs text-gray-500 mt-0.5">
              {labels.validUntil.replace("{date}", proposal.valid_until)}
            </Text>
          ) : null}
        </View>
        {isAccepted && (
          <View
            className="px-2 py-0.5 rounded-full"
            style={{ backgroundColor: "#1D9E7522" }}
          >
            <Text className="text-xs font-medium" style={{ color: "#1D9E75" }}>
              Accepted
            </Text>
          </View>
        )}
        {isDeclined && (
          <View
            className="px-2 py-0.5 rounded-full"
            style={{ backgroundColor: "#E24B4A22" }}
          >
            <Text className="text-xs font-medium" style={{ color: "#E24B4A" }}>
              Declined
            </Text>
          </View>
        )}
      </View>

      {sections.map((s) =>
        s.type === "text" ? (
          <View key={s.id} className="mb-3">
            {s.heading ? (
              <Text className="text-sm font-semibold text-gray-900 mb-1">
                {s.heading}
              </Text>
            ) : null}
            {s.body ? (
              <Text className="text-sm text-gray-700 leading-5">{s.body}</Text>
            ) : null}
          </View>
        ) : (
          <View key={s.id} className="mb-3">
            {s.heading ? (
              <Text className="text-sm font-semibold text-gray-900 mb-2">
                {s.heading}
              </Text>
            ) : null}
            {s.options.map((opt) => {
              const isPicked = picked === opt.id;
              const wasPicked =
                isAccepted && proposal.selected_option_id === opt.id;
              return (
                <TouchableOpacity
                  key={opt.id}
                  disabled={!canDecide}
                  onPress={() => setPicked(opt.id)}
                  className={`rounded-xl border px-3 py-3 mb-2 ${
                    isPicked || wasPicked
                      ? "border-primary bg-primary/5"
                      : "border-gray-100"
                  }`}
                >
                  <View className="flex-row items-center justify-between">
                    <Text className="text-sm font-semibold text-gray-900">
                      {opt.name || "—"}
                    </Text>
                    <Text className="text-sm font-semibold text-gray-900">
                      {opt.price ? `${opt.currency} ${opt.price}` : ""}
                    </Text>
                  </View>
                  {opt.description ? (
                    <Text className="text-xs text-gray-500 mt-1">
                      {opt.description}
                    </Text>
                  ) : null}
                  {wasPicked && (
                    <Text className="text-xs text-primary mt-1 font-medium">
                      Your choice
                    </Text>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        ),
      )}

      {canDecide && (
        <View className="flex-row gap-2 mt-1">
          <TouchableOpacity
            onPress={() => decide("decline")}
            disabled={busy}
            className="flex-1 rounded-xl py-2.5 border border-gray-200 flex-row items-center justify-center"
          >
            <Text className="text-sm text-gray-700 font-medium">
              {labels.decline}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => decide("accept")}
            disabled={busy}
            className={`flex-1 rounded-xl py-2.5 flex-row items-center justify-center ${
              busy ? "bg-primary/60" : "bg-primary"
            }`}
          >
            <Text className="text-sm text-white font-semibold">
              {busy ? "…" : labels.accept}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

function EstimateRow({
  estimate,
  token,
  labels,
  onChanged,
}: {
  estimate: PortalEstimate;
  token: string | string[] | undefined;
  labels: PortalLabels;
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const tokenStr = Array.isArray(token) ? token[0] : token;
  const symbol = currencySymbol(estimate.currency);
  const pdfUrl = tokenStr
    ? apiUrl(
        `/api/estimates/${estimate.id}/pdf?token=${encodeURIComponent(tokenStr)}`,
      )
    : null;
  const canDecide = estimate.status === "sent";
  const statusLabel =
    (labels.estimateStatus as any)[estimate.status] ?? estimate.status;

  async function decide(decision: "accept" | "decline") {
    if (!tokenStr) return;
    if (decision === "decline") {
      const ok =
        Platform.OS === "web" && typeof window !== "undefined"
          ? window.confirm(labels.confirmDecline)
          : true;
      if (!ok) return;
    }
    setBusy(true);
    try {
      const res = await fetch(apiUrl(`/api/estimates/${estimate.id}/accept`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: tokenStr, decision }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `HTTP ${res.status}`);
      }
      onChanged();
    } catch (e: any) {
      Alert.alert(labels.commonError, e?.message || "Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="p-3">
      <View className="flex-row items-center">
        <View className="w-10 h-10 rounded-lg bg-surface items-center justify-center mr-3">
          <FileText size={18} color="#1D9E75" />
        </View>
        <View className="flex-1">
          <Text className="text-sm font-medium text-gray-900">
            {estimate.estimate_number ?? "Estimate"}
          </Text>
          <Text className="text-xs text-gray-500 mt-0.5">
            {symbol}
            {Number(estimate.total).toFixed(2)} · {statusLabel}
            {estimate.valid_until
              ? ` · ${labels.validUntil.replace("{date}", estimate.valid_until)}`
              : ""}
          </Text>
        </View>
      </View>
      <View className="flex-row gap-2 mt-3">
        {pdfUrl && (
          <TouchableOpacity
            onPress={() => Linking.openURL(pdfUrl)}
            className="flex-1 rounded-xl py-2 border border-gray-200 flex-row items-center justify-center"
          >
            <Download size={14} color="#1A1A1A" />
            <Text className="text-sm text-gray-900 font-medium ml-1.5">
              {labels.pdf}
            </Text>
          </TouchableOpacity>
        )}
        {canDecide && (
          <>
            <TouchableOpacity
              onPress={() => decide("decline")}
              disabled={busy}
              className="flex-1 rounded-xl py-2 border border-gray-200 flex-row items-center justify-center"
            >
              <Text className="text-sm text-gray-700 font-medium">
                {labels.decline}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => decide("accept")}
              disabled={busy}
              className={`flex-1 rounded-xl py-2 flex-row items-center justify-center ${
                busy ? "bg-primary/60" : "bg-primary"
              }`}
            >
              <Text className="text-sm text-white font-semibold">
                {busy ? "…" : labels.accept}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
}

function PortalMessageBubble({
  message,
  labels,
  locale,
}: {
  message: PortalMessage;
  labels: PortalLabels;
  locale: string;
}) {
  const isClient = message.sender_type === "client";
  return (
    <View
      className="mb-2"
      style={{ alignItems: isClient ? "flex-end" : "flex-start" }}
    >
      <Text className="text-xs text-gray-400 mb-0.5 px-2">
        {message.sender_name ?? (isClient ? labels.you : "")}
      </Text>
      <View
        className={`px-3 py-2 rounded-2xl ${
          isClient ? "bg-primary" : "bg-white border border-gray-100"
        }`}
        style={{ maxWidth: "85%" }}
      >
        <Text
          className={`text-base ${isClient ? "text-white" : "text-gray-800"}`}
        >
          {message.content}
        </Text>
      </View>
      <Text className="text-xs text-gray-400 mt-0.5 px-2">
        {formatDate(message.created_at, locale)}
      </Text>
    </View>
  );
}

function StatusBadge({
  status,
  labels,
}: {
  status: string;
  labels: PortalLabels;
}) {
  const color =
    status === "active"
      ? "#1D9E75"
      : status === "paused"
        ? "#F59E0B"
        : status === "completed"
          ? "#3B82F6"
          : "#9B9B97";
  const label = (labels.status as any)[status] ?? status;
  return (
    <View
      className="px-2 py-0.5 rounded-full"
      style={{ backgroundColor: `${color}22` }}
    >
      <Text className="text-xs font-medium" style={{ color }}>
        {label}
      </Text>
    </View>
  );
}

function formatDate(iso: string, locale: string = "en-US"): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  try {
    if (sameDay) {
      return new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
      }).format(d);
    }
    return new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(d);
  } catch {
    return iso;
  }
}

function currencySymbol(code: string | null): string {
  switch ((code ?? "EUR").toUpperCase()) {
    case "USD":
      return "$";
    case "GBP":
      return "£";
    case "SEK":
      return "kr ";
    default:
      return "€";
  }
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// Cross-platform "download this URL". On web we anchor-click with a download
// attribute so the browser saves the file. On native we just open the URL —
// Safari / Chrome will handle the save UX.
function downloadUrl(url: string, suggestedName?: string): void {
  if (Platform.OS === "web" && typeof document !== "undefined") {
    const a = document.createElement("a");
    a.href = url;
    if (suggestedName) a.download = suggestedName;
    a.rel = "noopener";
    a.target = "_blank";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return;
  }
  Linking.openURL(url).catch(() => {});
}
