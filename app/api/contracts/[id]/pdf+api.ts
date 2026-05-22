import { renderToBuffer } from "@react-pdf/renderer";
import React from "react";
import { supabaseAdmin } from "../../../../lib/supabase-admin";
import {
  ContractDocument,
  type ContractPdfData,
} from "../../../../lib/pdf/contract";

// GET /api/contracts/[id]/pdf
//   ?userId=…  → freelancer download
//   ?token=…   → client download (via portal share_token)
export async function GET(
  request: Request,
  { id }: { id: string },
): Promise<Response> {
  const url = new URL(request.url);
  const userId = url.searchParams.get("userId");
  const shareToken = url.searchParams.get("token");
  if (!id) {
    return Response.json({ error: "Contract id required" }, { status: 400 });
  }
  if (!userId && !shareToken) {
    return Response.json(
      { error: "Either userId or token must be provided" },
      { status: 401 },
    );
  }

  const { data: contract, error } = await supabaseAdmin
    .from("contracts")
    .select(
      `id, user_id, client_id, title, body_markdown, status, share_token,
       freelancer_signed_at, freelancer_signed_name,
       client_signed_at, client_signed_name, client_signed_ip,
       created_at,
       users(business_name, full_name, email, business_tax_id),
       clients(name, portal_token)`,
    )
    .eq("id", id)
    .single();

  if (error || !contract) {
    return Response.json({ error: "Contract not found" }, { status: 404 });
  }

  // Auth check
  if (shareToken) {
    // The client uses the contract's own share_token OR their client portal token
    const client = (contract as any).clients;
    const matchesClient =
      shareToken === contract.share_token ||
      shareToken === client?.portal_token;
    if (!matchesClient) {
      return Response.json({ error: "Unauthorized" }, { status: 403 });
    }
  } else if (userId !== contract.user_id) {
    return Response.json({ error: "Unauthorized" }, { status: 403 });
  }

  const owner = (contract as any).users;
  const businessName =
    owner?.business_name ||
    owner?.full_name ||
    owner?.email?.split("@")[0] ||
    "Freelancer";

  const data: ContractPdfData = {
    contract: {
      title: contract.title,
      body_markdown: contract.body_markdown,
      status: contract.status,
      freelancer_signed_at: contract.freelancer_signed_at,
      freelancer_signed_name: contract.freelancer_signed_name,
      client_signed_at: contract.client_signed_at,
      client_signed_name: contract.client_signed_name,
      client_signed_ip: contract.client_signed_ip,
      created_at: contract.created_at,
    },
    business: { name: businessName, tax_id: owner?.business_tax_id ?? null },
    client: { name: (contract as any).clients?.name ?? "Client" },
  };

  let buf: Buffer;
  try {
    const element = React.createElement(ContractDocument, data) as any;
    buf = await renderToBuffer(element);
  } catch (e) {
    console.error("[contract-pdf] render failed", e);
    return Response.json(
      { error: "Could not generate PDF" },
      { status: 500 },
    );
  }

  const filename = `${(contract.title || "contract")
    .replace(/[^a-z0-9_-]/gi, "_")
    .slice(0, 60)}.pdf`;

  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "private, max-age=0, must-revalidate",
    },
  });
}
