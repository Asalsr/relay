import { useCallback, useEffect, useState } from "react";
import {
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  RefreshControl,
  Platform,
} from "react-native";
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import {
  Send,
  Copy,
  Trash2,
  Plus,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Type,
  Tag,
  Save,
} from "lucide-react-native";
import { supabase } from "../../../lib/supabase";
import { portalShareUrl } from "../../../lib/portal-url";
import { copyToClipboard } from "../../../lib/clipboard";

type PricingOption = {
  id: string;
  name: string;
  price: string;
  currency: string;
  description: string;
};

type TextSection = {
  id: string;
  type: "text";
  heading: string;
  body: string;
};

type PricingSection = {
  id: string;
  type: "pricing";
  heading: string;
  options: PricingOption[];
};

type Section = TextSection | PricingSection;

type Proposal = {
  id: string;
  title: string;
  status: "draft" | "sent" | "accepted" | "declined" | "expired";
  sections: Section[];
  selected_option_id: string | null;
  valid_until: string | null;
  accepted_at: string | null;
  declined_at: string | null;
  created_at: string;
  client_id: string;
  clients: {
    id: string;
    name: string;
    company: string | null;
    avatar_color: string | null;
    portal_token: string | null;
  } | null;
};

export default function ProposalDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [sections, setSections] = useState<Section[]>([]);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [customDomain, setCustomDomain] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    const { data, error } = await supabase
      .from("proposals")
      .select(
        "id, title, status, sections, selected_option_id, valid_until, accepted_at, declined_at, created_at, client_id, clients(id, name, company, avatar_color, portal_token)",
      )
      .eq("id", id)
      .single();
    if (error) console.error("[ProposalDetail] load failed", error);
    const p = (data as unknown as Proposal) ?? null;
    setProposal(p);
    setSections(Array.isArray(p?.sections) ? p.sections : []);
    setDirty(false);

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: u } = await supabase
        .from("users")
        .select("portal_custom_domain")
        .eq("id", user.id)
        .maybeSingle();
      setCustomDomain(u?.portal_custom_domain ?? null);
    }
    setLoading(false);
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function crossAlert(title: string, message: string) {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.alert(`${title}\n\n${message}`);
    } else {
      Alert.alert(title, message);
    }
  }

  function webConfirm(msg: string): boolean {
    if (Platform.OS === "web" && typeof window !== "undefined") {
      return window.confirm(msg);
    }
    return true;
  }

  const isDraft = proposal?.status === "draft";
  const isAccepted = proposal?.status === "accepted";
  const isDeclined = proposal?.status === "declined";

  async function handleSave() {
    if (!proposal) return;
    setBusy(true);
    const { error } = await supabase
      .from("proposals")
      .update({ sections, updated_at: new Date().toISOString() })
      .eq("id", proposal.id);
    setBusy(false);
    if (error) {
      crossAlert("Could not save", error.message);
      return;
    }
    setDirty(false);
  }

  async function handleSend() {
    if (!proposal) return;
    if (dirty) {
      const ok = webConfirm(
        "You have unsaved changes. Save and send?",
      );
      if (!ok) return;
      const { error } = await supabase
        .from("proposals")
        .update({ sections, updated_at: new Date().toISOString() })
        .eq("id", proposal.id);
      if (error) {
        crossAlert("Could not save", error.message);
        return;
      }
    }
    setBusy(true);
    const { error } = await supabase
      .from("proposals")
      .update({ status: "sent", updated_at: new Date().toISOString() })
      .eq("id", proposal.id);
    setBusy(false);
    if (error) {
      crossAlert("Could not send", error.message);
      return;
    }
    crossAlert(
      "Proposal sent",
      "Share the portal link below — your client can accept directly from there.",
    );
    await load();
  }

  async function handleDelete() {
    if (!proposal) return;
    const ok = webConfirm(
      `Delete this proposal? "${proposal.title}" — this cannot be undone.`,
    );
    if (!ok) return;
    const { error } = await supabase
      .from("proposals")
      .delete()
      .eq("id", proposal.id);
    if (error) {
      crossAlert("Could not delete", error.message);
      return;
    }
    router.back();
  }

  async function handleCopyPortalLink() {
    if (!proposal?.clients?.portal_token) return;
    const url = portalShareUrl(proposal.clients.portal_token, customDomain);
    const ok = await copyToClipboard(url);
    if (ok) Alert.alert("Copied", "Portal link copied to clipboard.");
    else Alert.alert("Portal link", url);
  }

  function addTextSection() {
    setSections((prev) => [
      ...prev,
      { id: randomId(), type: "text", heading: "", body: "" },
    ]);
    setDirty(true);
  }

  function addPricingSection() {
    setSections((prev) => [
      ...prev,
      {
        id: randomId(),
        type: "pricing",
        heading: "Choose a package",
        options: [
          {
            id: randomId(),
            name: "Standard",
            price: "",
            currency: "EUR",
            description: "",
          },
        ],
      },
    ]);
    setDirty(true);
  }

  function updateSection(sectionId: string, patch: Partial<Section>) {
    setSections((prev) =>
      prev.map((s) => (s.id === sectionId ? ({ ...s, ...patch } as Section) : s)),
    );
    setDirty(true);
  }

  function removeSection(sectionId: string) {
    setSections((prev) => prev.filter((s) => s.id !== sectionId));
    setDirty(true);
  }

  function addOption(sectionId: string) {
    setSections((prev) =>
      prev.map((s) => {
        if (s.id !== sectionId || s.type !== "pricing") return s;
        return {
          ...s,
          options: [
            ...s.options,
            {
              id: randomId(),
              name: "",
              price: "",
              currency: "EUR",
              description: "",
            },
          ],
        };
      }),
    );
    setDirty(true);
  }

  function updateOption(
    sectionId: string,
    optionId: string,
    patch: Partial<PricingOption>,
  ) {
    setSections((prev) =>
      prev.map((s) => {
        if (s.id !== sectionId || s.type !== "pricing") return s;
        return {
          ...s,
          options: s.options.map((o) =>
            o.id === optionId ? { ...o, ...patch } : o,
          ),
        };
      }),
    );
    setDirty(true);
  }

  function removeOption(sectionId: string, optionId: string) {
    setSections((prev) =>
      prev.map((s) => {
        if (s.id !== sectionId || s.type !== "pricing") return s;
        if (s.options.length <= 1) return s;
        return {
          ...s,
          options: s.options.filter((o) => o.id !== optionId),
        };
      }),
    );
    setDirty(true);
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <ActivityIndicator color="#1D9E75" />
      </View>
    );
  }

  if (!proposal) {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <Text className="text-gray-500">Proposal not found.</Text>
      </View>
    );
  }

  const selectedOption =
    proposal.selected_option_id && isAccepted
      ? findOption(sections, proposal.selected_option_id)
      : null;

  return (
    <View className="flex-1 bg-surface">
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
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
        {/* Header */}
        <View className="bg-white rounded-2xl px-4 py-4 mb-3">
          <View className="flex-row items-center mb-2">
            <View
              className="w-9 h-9 rounded-lg items-center justify-center mr-3"
              style={{
                backgroundColor: proposal.clients?.avatar_color ?? "#1D9E75",
              }}
            >
              <Text className="text-white text-sm font-semibold">
                {(proposal.clients?.name ?? "?").slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View className="flex-1">
              <Text className="text-base text-gray-900">
                {proposal.clients?.name ?? "—"}
              </Text>
              {proposal.clients?.company ? (
                <Text className="text-xs text-gray-500">
                  {proposal.clients.company}
                </Text>
              ) : null}
            </View>
            <StatusBadge status={proposal.status} />
          </View>
          <Text className="text-xl font-semibold text-gray-900 mt-1">
            {proposal.title}
          </Text>
          {proposal.valid_until ? (
            <Text className="text-xs text-gray-500 mt-1">
              Valid until {proposal.valid_until}
            </Text>
          ) : null}
        </View>

        {/* Status banners */}
        {isAccepted && (
          <View className="bg-primary/10 rounded-2xl px-4 py-3 mb-3 flex-row items-start">
            <CheckCircle2 size={18} color="#1D9E75" />
            <View className="ml-2 flex-1">
              <Text className="text-sm font-medium text-primary">
                Accepted
                {proposal.accepted_at
                  ? ` · ${new Date(proposal.accepted_at).toLocaleString()}`
                  : ""}
              </Text>
              {selectedOption && (
                <Text className="text-xs text-gray-700 mt-0.5">
                  Selected: {selectedOption.name}
                  {selectedOption.price
                    ? ` — ${selectedOption.currency} ${selectedOption.price}`
                    : ""}
                </Text>
              )}
            </View>
          </View>
        )}
        {isDeclined && (
          <View className="bg-rose-50 rounded-2xl px-4 py-3 mb-3 flex-row items-center">
            <XCircle size={18} color="#E24B4A" />
            <Text className="ml-2 text-sm font-medium text-rose-700">
              Declined
              {proposal.declined_at
                ? ` · ${new Date(proposal.declined_at).toLocaleString()}`
                : ""}
            </Text>
          </View>
        )}

        {/* Sections */}
        {sections.map((section) => (
          <View
            key={section.id}
            className="bg-white rounded-2xl px-4 py-3 mb-3"
          >
            {section.type === "text" ? (
              <TextSectionEditor
                section={section}
                readOnly={!isDraft}
                onChange={(patch) => updateSection(section.id, patch)}
                onRemove={() => removeSection(section.id)}
              />
            ) : (
              <PricingSectionEditor
                section={section}
                readOnly={!isDraft}
                selectedOptionId={proposal.selected_option_id}
                onChange={(patch) => updateSection(section.id, patch)}
                onAddOption={() => addOption(section.id)}
                onUpdateOption={(oid, patch) =>
                  updateOption(section.id, oid, patch)
                }
                onRemoveOption={(oid) => removeOption(section.id, oid)}
                onRemove={() => removeSection(section.id)}
              />
            )}
          </View>
        ))}

        {/* Editor actions (draft only) */}
        {isDraft && (
          <View className="flex-row gap-2 mb-3">
            <TouchableOpacity
              onPress={addTextSection}
              className="flex-1 bg-white rounded-2xl py-3 flex-row items-center justify-center border border-gray-100"
            >
              <Type size={16} color="#6B6B68" />
              <Text className="ml-2 text-sm text-gray-700 font-medium">
                Add text
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={addPricingSection}
              className="flex-1 bg-white rounded-2xl py-3 flex-row items-center justify-center border border-gray-100"
            >
              <Tag size={16} color="#6B6B68" />
              <Text className="ml-2 text-sm text-gray-700 font-medium">
                Add pricing
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Portal link (sent / accepted) */}
        {(proposal.status === "sent" || isAccepted) &&
          proposal.clients?.portal_token && (
            <View className="bg-white rounded-2xl px-4 py-3 mb-3">
              <Text className="text-xs text-gray-400 uppercase tracking-wider mb-2">
                Portal link
              </Text>
              <Text className="text-sm text-primary mb-3" numberOfLines={1}>
                {portalShareUrl(
                  proposal.clients.portal_token,
                  customDomain,
                )}
              </Text>
              <View className="flex-row gap-2">
                <TouchableOpacity
                  onPress={handleCopyPortalLink}
                  className="flex-1 bg-primary rounded-xl py-2.5 flex-row items-center justify-center"
                >
                  <Copy size={14} color="white" />
                  <Text className="text-white text-sm font-medium ml-1.5">
                    Copy link
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() =>
                    Linking.openURL(
                      portalShareUrl(
                        proposal.clients!.portal_token!,
                        customDomain,
                      ),
                    )
                  }
                  className="flex-1 border border-primary rounded-xl py-2.5 flex-row items-center justify-center"
                >
                  <ExternalLink size={14} color="#1D9E75" />
                  <Text className="text-primary text-sm font-medium ml-1.5">
                    Open
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

        {/* Send / Save (draft) */}
        {isDraft && (
          <View className="flex-row gap-2 mb-3">
            <TouchableOpacity
              onPress={handleSave}
              disabled={busy || !dirty}
              className={`flex-1 rounded-2xl py-3.5 flex-row items-center justify-center border border-primary ${
                !dirty || busy ? "opacity-50" : ""
              }`}
            >
              <Save size={16} color="#1D9E75" />
              <Text className="ml-2 text-primary text-base font-semibold">
                Save
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSend}
              disabled={busy}
              className={`flex-1 rounded-2xl py-3.5 flex-row items-center justify-center ${
                busy ? "bg-primary/60" : "bg-primary"
              }`}
            >
              <Send size={16} color="white" />
              <Text className="ml-2 text-white text-base font-semibold">
                Send
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Delete (draft only) */}
        {isDraft && (
          <TouchableOpacity
            onPress={handleDelete}
            className="bg-white rounded-2xl py-3 flex-row items-center justify-center"
          >
            <Trash2 size={16} color="#E24B4A" />
            <Text className="ml-2 text-sm text-rose-600 font-medium">
              Delete proposal
            </Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
}

function TextSectionEditor({
  section,
  readOnly,
  onChange,
  onRemove,
}: {
  section: TextSection;
  readOnly: boolean;
  onChange: (patch: Partial<TextSection>) => void;
  onRemove: () => void;
}) {
  return (
    <View>
      <View className="flex-row items-center mb-2">
        <Type size={14} color="#9B9B97" />
        <Text className="ml-1.5 text-xs text-gray-400 uppercase tracking-wider flex-1">
          Text
        </Text>
        {!readOnly && (
          <TouchableOpacity onPress={onRemove}>
            <Trash2 size={14} color="#9B9B97" />
          </TouchableOpacity>
        )}
      </View>
      {readOnly ? (
        <>
          {section.heading ? (
            <Text className="text-base font-semibold text-gray-900 mb-1">
              {section.heading}
            </Text>
          ) : null}
          <Text className="text-sm text-gray-700 leading-5">
            {section.body || "—"}
          </Text>
        </>
      ) : (
        <>
          <TextInput
            value={section.heading}
            onChangeText={(v) => onChange({ heading: v })}
            placeholder="Heading (optional)"
            placeholderTextColor="#9B9B97"
            className="text-base font-semibold text-gray-900 mb-1 py-1"
          />
          <TextInput
            value={section.body}
            onChangeText={(v) => onChange({ body: v })}
            placeholder="Write the content of this section…"
            placeholderTextColor="#9B9B97"
            multiline
            textAlignVertical="top"
            className="text-sm text-gray-900 min-h-[60px] py-1"
          />
        </>
      )}
    </View>
  );
}

function PricingSectionEditor({
  section,
  readOnly,
  selectedOptionId,
  onChange,
  onAddOption,
  onUpdateOption,
  onRemoveOption,
  onRemove,
}: {
  section: PricingSection;
  readOnly: boolean;
  selectedOptionId: string | null;
  onChange: (patch: Partial<PricingSection>) => void;
  onAddOption: () => void;
  onUpdateOption: (optionId: string, patch: Partial<PricingOption>) => void;
  onRemoveOption: (optionId: string) => void;
  onRemove: () => void;
}) {
  return (
    <View>
      <View className="flex-row items-center mb-2">
        <Tag size={14} color="#9B9B97" />
        <Text className="ml-1.5 text-xs text-gray-400 uppercase tracking-wider flex-1">
          Pricing
        </Text>
        {!readOnly && (
          <TouchableOpacity onPress={onRemove}>
            <Trash2 size={14} color="#9B9B97" />
          </TouchableOpacity>
        )}
      </View>
      {readOnly ? (
        <Text className="text-base font-semibold text-gray-900 mb-2">
          {section.heading || "Pricing"}
        </Text>
      ) : (
        <TextInput
          value={section.heading}
          onChangeText={(v) => onChange({ heading: v })}
          placeholder="Heading (e.g. Choose a package)"
          placeholderTextColor="#9B9B97"
          className="text-base font-semibold text-gray-900 mb-2 py-1"
        />
      )}
      {section.options.map((opt) => {
        const picked = selectedOptionId === opt.id;
        return (
          <View
            key={opt.id}
            className={`rounded-xl border px-3 py-3 mb-2 ${
              picked ? "border-primary bg-primary/5" : "border-gray-100"
            }`}
          >
            {readOnly ? (
              <>
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm font-semibold text-gray-900">
                    {opt.name || "—"}
                  </Text>
                  <Text className="text-sm font-semibold text-gray-900">
                    {opt.price
                      ? `${opt.currency} ${opt.price}`
                      : ""}
                  </Text>
                </View>
                {opt.description ? (
                  <Text className="text-xs text-gray-500 mt-1">
                    {opt.description}
                  </Text>
                ) : null}
                {picked && (
                  <Text className="text-xs text-primary mt-1 font-medium">
                    Selected by client
                  </Text>
                )}
              </>
            ) : (
              <>
                <View className="flex-row gap-2 mb-2">
                  <TextInput
                    value={opt.name}
                    onChangeText={(v) => onUpdateOption(opt.id, { name: v })}
                    placeholder="Option name (e.g. Bronze)"
                    placeholderTextColor="#9B9B97"
                    className="flex-1 text-sm text-gray-900 bg-gray-50 rounded-lg px-3 py-2"
                  />
                  <TextInput
                    value={opt.price}
                    onChangeText={(v) =>
                      onUpdateOption(opt.id, {
                        price: v.replace(/[^\d.,]/g, ""),
                      })
                    }
                    placeholder="0.00"
                    placeholderTextColor="#9B9B97"
                    keyboardType="decimal-pad"
                    className="w-24 text-sm text-gray-900 bg-gray-50 rounded-lg px-3 py-2"
                  />
                </View>
                <TextInput
                  value={opt.description}
                  onChangeText={(v) =>
                    onUpdateOption(opt.id, { description: v })
                  }
                  placeholder="What's included (one line)"
                  placeholderTextColor="#9B9B97"
                  className="text-sm text-gray-900 bg-gray-50 rounded-lg px-3 py-2"
                  multiline
                />
                {section.options.length > 1 && (
                  <TouchableOpacity
                    onPress={() => onRemoveOption(opt.id)}
                    className="mt-2 flex-row items-center"
                  >
                    <Trash2 size={12} color="#9B9B97" />
                    <Text className="ml-1 text-xs text-gray-500">
                      Remove option
                    </Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        );
      })}
      {!readOnly && (
        <TouchableOpacity
          onPress={onAddOption}
          className="flex-row items-center justify-center py-2"
        >
          <Plus size={14} color="#1D9E75" />
          <Text className="ml-1.5 text-sm text-primary font-medium">
            Add option
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function StatusBadge({ status }: { status: string }) {
  const color =
    status === "accepted"
      ? "#1D9E75"
      : status === "declined" || status === "expired"
        ? "#E24B4A"
        : status === "draft"
          ? "#6B6B68"
          : "#EF9F27";
  return (
    <View
      className="px-2 py-0.5 rounded-full"
      style={{ backgroundColor: `${color}22` }}
    >
      <Text className="text-xs font-medium capitalize" style={{ color }}>
        {status}
      </Text>
    </View>
  );
}

function findOption(
  sections: Section[],
  optionId: string,
): PricingOption | null {
  for (const s of sections) {
    if (s.type !== "pricing") continue;
    const hit = s.options.find((o) => o.id === optionId);
    if (hit) return hit;
  }
  return null;
}

function randomId(): string {
  const g: any = globalThis;
  if (g?.crypto?.randomUUID) return g.crypto.randomUUID();
  return `id-${Math.random().toString(36).slice(2, 10)}`;
}
