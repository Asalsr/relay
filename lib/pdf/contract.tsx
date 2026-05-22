import React from "react";
import {
  Document,
  Page,
  View,
  Text,
  StyleSheet,
} from "@react-pdf/renderer";
import { parseContractBody, type ContractBlock, type TextRun } from "../contracts";

export type ContractPdfData = {
  contract: {
    title: string;
    body_markdown: string;
    status: string;
    freelancer_signed_at: string | null;
    freelancer_signed_name: string | null;
    client_signed_at: string | null;
    client_signed_name: string | null;
    client_signed_ip: string | null;
    created_at: string;
  };
  business: { name: string; tax_id: string | null };
  client: { name: string };
};

const PRIMARY = "#1D9E75";
const TEXT = "#1A1A1A";
const MUTED = "#6B6B68";
const BORDER = "#E5E5E2";

const styles = StyleSheet.create({
  page: {
    padding: 48,
    fontSize: 11,
    color: TEXT,
    fontFamily: "Helvetica",
    lineHeight: 1.5,
  },
  headerBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 8,
  },
  docKind: {
    fontSize: 9,
    color: MUTED,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  statusPill: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 4,
    fontSize: 8,
    fontWeight: "bold",
    color: "white",
  },
  title: {
    fontSize: 22,
    fontWeight: "bold",
    color: TEXT,
    marginBottom: 16,
    marginTop: 4,
  },
  metaRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 24,
    marginBottom: 18,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  metaItem: {},
  metaLabel: {
    fontSize: 8,
    color: MUTED,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  metaValue: {
    fontSize: 11,
    color: TEXT,
  },
  h1: {
    fontSize: 18,
    fontWeight: "bold",
    color: TEXT,
    marginTop: 16,
    marginBottom: 8,
  },
  h2: {
    fontSize: 14,
    fontWeight: "bold",
    color: TEXT,
    marginTop: 14,
    marginBottom: 6,
  },
  h3: {
    fontSize: 12,
    fontWeight: "bold",
    color: TEXT,
    marginTop: 10,
    marginBottom: 4,
  },
  p: {
    marginBottom: 8,
  },
  li: {
    flexDirection: "row",
    marginBottom: 4,
    paddingLeft: 12,
  },
  liBullet: {
    width: 12,
    color: MUTED,
  },
  liText: {
    flex: 1,
  },
  signatureBlock: {
    marginTop: 32,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  sigGrid: {
    flexDirection: "row",
    gap: 24,
    marginTop: 8,
  },
  sigBox: {
    flex: 1,
    borderWidth: 1,
    borderColor: BORDER,
    borderRadius: 6,
    padding: 12,
  },
  sigLabel: {
    fontSize: 8,
    color: MUTED,
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  sigName: {
    fontSize: 13,
    color: TEXT,
    fontWeight: "bold",
    marginBottom: 2,
  },
  sigMeta: {
    fontSize: 9,
    color: MUTED,
  },
  sigPending: {
    fontSize: 10,
    color: MUTED,
    fontStyle: "italic",
  },
  footer: {
    position: "absolute",
    bottom: 32,
    left: 48,
    right: 48,
    textAlign: "center",
    fontSize: 8,
    color: MUTED,
  },
});

function statusColor(status: string): string {
  switch (status) {
    case "signed":
      return PRIMARY;
    case "declined":
    case "expired":
      return "#E24B4A";
    case "draft":
      return "#6B6B68";
    default:
      return "#EF9F27";
  }
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function RunsText({ runs }: { runs: TextRun[] }) {
  return (
    <Text>
      {runs.map((r, i) => (
        <Text
          key={i}
          style={
            r.bold ? { fontWeight: "bold" } : r.italic ? { fontStyle: "italic" } : undefined
          }
        >
          {r.text}
        </Text>
      ))}
    </Text>
  );
}

function Block({ block }: { block: ContractBlock }) {
  switch (block.kind) {
    case "h1":
      return <Text style={styles.h1}>{block.text}</Text>;
    case "h2":
      return <Text style={styles.h2}>{block.text}</Text>;
    case "h3":
      return <Text style={styles.h3}>{block.text}</Text>;
    case "p":
      return (
        <View style={styles.p}>
          <RunsText runs={block.runs} />
        </View>
      );
    case "li":
      return (
        <View style={styles.li}>
          <Text style={styles.liBullet}>• </Text>
          <View style={styles.liText}>
            <RunsText runs={block.runs} />
          </View>
        </View>
      );
  }
}

export function ContractDocument({
  contract,
  business,
  client,
}: ContractPdfData) {
  const blocks = parseContractBody(contract.body_markdown);

  return (
    <Document
      title={contract.title}
      author={business.name}
      creator="Relay"
      producer="Relay"
    >
      <Page size="A4" style={styles.page} wrap>
        <View style={styles.headerBar}>
          <Text style={styles.docKind}>CONTRACT</Text>
          <View
            style={[
              styles.statusPill,
              { backgroundColor: statusColor(contract.status) },
            ]}
          >
            <Text>{contract.status.toUpperCase()}</Text>
          </View>
        </View>

        <Text style={styles.title}>{contract.title}</Text>

        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Between</Text>
            <Text style={styles.metaValue}>{business.name}</Text>
            {business.tax_id ? (
              <Text style={styles.metaValue}>{business.tax_id}</Text>
            ) : null}
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>And</Text>
            <Text style={styles.metaValue}>{client.name}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaLabel}>Drafted</Text>
            <Text style={styles.metaValue}>{formatDate(contract.created_at)}</Text>
          </View>
        </View>

        {blocks.map((b, i) => (
          <Block key={i} block={b} />
        ))}

        <View style={styles.signatureBlock}>
          <Text style={styles.metaLabel}>Signatures</Text>
          <View style={styles.sigGrid}>
            <View style={styles.sigBox}>
              <Text style={styles.sigLabel}>{business.name}</Text>
              {contract.freelancer_signed_at && contract.freelancer_signed_name ? (
                <>
                  <Text style={styles.sigName}>
                    {contract.freelancer_signed_name}
                  </Text>
                  <Text style={styles.sigMeta}>
                    Signed {formatDate(contract.freelancer_signed_at)}
                  </Text>
                </>
              ) : (
                <Text style={styles.sigPending}>Awaiting signature</Text>
              )}
            </View>
            <View style={styles.sigBox}>
              <Text style={styles.sigLabel}>{client.name}</Text>
              {contract.client_signed_at && contract.client_signed_name ? (
                <>
                  <Text style={styles.sigName}>
                    {contract.client_signed_name}
                  </Text>
                  <Text style={styles.sigMeta}>
                    Signed {formatDate(contract.client_signed_at)}
                  </Text>
                  {contract.client_signed_ip ? (
                    <Text style={styles.sigMeta}>
                      IP: {contract.client_signed_ip}
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text style={styles.sigPending}>Awaiting signature</Text>
              )}
            </View>
          </View>
        </View>

        <Text style={styles.footer} fixed>
          {contract.status === "signed"
            ? "Electronically signed and binding. Audit trail recorded in Relay."
            : "Draft — not yet signed."}
        </Text>
      </Page>
    </Document>
  );
}
