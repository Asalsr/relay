// GET /api/account/export?userId={uuid}&format=html|json
//
// Returns the user's full data export. Two formats:
//   format=html (default): a styled, printable HTML report with one section
//     per table — what most people open in a browser, glance at, optionally
//     "Save as PDF". This is the friendly default for non-technical users.
//   format=json: the raw JSON dump (GDPR machine-readable). For re-import
//     into another system or for power users.
//
// Both cover the same tables: users, clients, projects, updates, files,
// messages, invoices, subscriptions, milestones, email_log.

import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const userId = url.searchParams.get("userId");
  const format = (url.searchParams.get("format") || "html").toLowerCase();
  if (!userId) {
    return Response.json({ error: "userId required" }, { status: 400 });
  }

  const { data: user, error: userErr } = await supabaseAdmin
    .from("users")
    .select(
      "id, email, full_name, language, plan, business_name, business_address, business_tax_id, business_country, created_at",
    )
    .eq("id", userId)
    .single();
  if (userErr || !user) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }

  const [
    clients,
    projects,
    updates,
    files,
    messages,
    invoices,
    subscriptions,
    milestones,
    emailLog,
  ] = await Promise.all([
    supabaseAdmin.from("clients").select("*").eq("user_id", userId),
    supabaseAdmin.from("projects").select("*").eq("user_id", userId),
    supabaseAdmin.from("updates").select("*").eq("user_id", userId),
    supabaseAdmin.from("files").select("*").eq("user_id", userId),
    fetchByProjectIds(userId, "messages"),
    supabaseAdmin.from("invoices").select("*").eq("user_id", userId),
    supabaseAdmin.from("subscriptions").select("*").eq("user_id", userId),
    fetchByProjectIds(userId, "milestones"),
    supabaseAdmin.from("email_log").select("*").eq("user_id", userId),
  ]);

  const dump = {
    schema_version: 1,
    exported_at: new Date().toISOString(),
    user,
    clients: clients.data ?? [],
    projects: projects.data ?? [],
    updates: updates.data ?? [],
    files: files.data ?? [],
    messages: messages,
    invoices: invoices.data ?? [],
    subscriptions: subscriptions.data ?? [],
    milestones: milestones,
    email_log: emailLog.data ?? [],
  };

  const today = new Date().toISOString().slice(0, 10);

  if (format === "json") {
    const body = JSON.stringify(dump, null, 2);
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="relay-export-${today}.json"`,
      },
    });
  }

  const html = renderHtml(dump);
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // inline so the browser previews it; the user can "Save as" or Print → PDF.
      "Content-Disposition": `inline; filename="relay-export-${today}.html"`,
    },
  });
}

async function fetchByProjectIds(
  userId: string,
  table: "messages" | "milestones",
): Promise<any[]> {
  const { data: projects } = await supabaseAdmin
    .from("projects")
    .select("id")
    .eq("user_id", userId);
  const ids = (projects ?? []).map((p) => p.id);
  if (ids.length === 0) return [];
  const { data } = await supabaseAdmin
    .from(table)
    .select("*")
    .in("project_id", ids);
  return data ?? [];
}

// ---------- HTML rendering ----------

function esc(s: unknown): string {
  if (s === null || s === undefined) return "";
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return esc(iso);
  return d.toLocaleString("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fmtDateShort(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return esc(iso);
  return d.toLocaleDateString("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function fmtMoney(amount: any, currency: string | null | undefined): string {
  const n = Number(amount ?? 0);
  const cur = (currency ?? "EUR").toUpperCase();
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: cur,
    }).format(n);
  } catch {
    return `${cur} ${n.toFixed(2)}`;
  }
}

function clientNameLookup(
  clients: any[],
): (id: string | null | undefined) => string {
  const map = new Map<string, string>();
  for (const c of clients) map.set(c.id, c.name);
  return (id) => (id && map.get(id)) || "—";
}

function projectTitleLookup(
  projects: any[],
): (id: string | null | undefined) => string {
  const map = new Map<string, string>();
  for (const p of projects) map.set(p.id, p.title);
  return (id) => (id && map.get(id)) || "—";
}

function renderHtml(dump: any): string {
  const u = dump.user;
  const clients = dump.clients as any[];
  const projects = dump.projects as any[];
  const updates = dump.updates as any[];
  const files = dump.files as any[];
  const messages = dump.messages as any[];
  const invoices = dump.invoices as any[];
  const subscriptions = dump.subscriptions as any[];
  const milestones = dump.milestones as any[];
  const emailLog = dump.email_log as any[];

  const clientName = clientNameLookup(clients);
  const projectTitle = projectTitleLookup(projects);

  // Totals
  const totalInvoiced = invoices.reduce(
    (s, i) => s + Number(i.total || 0),
    0,
  );
  const totalPaid = invoices
    .filter((i) => i.status === "paid")
    .reduce((s, i) => s + Number(i.total || 0), 0);
  const totalOutstanding = invoices
    .filter((i) => i.status === "sent" || i.status === "overdue")
    .reduce((s, i) => s + Number(i.total || 0), 0);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Relay data export — ${esc(u.full_name || u.email)}</title>
<style>
  :root {
    --teal: #1D9E75;
    --teal-dark: #0F6E56;
    --bg: #F7F6F2;
    --card: #FFFFFF;
    --text: #1A1A1A;
    --muted: #6B6B68;
    --border: #E5E5E2;
    --hint: #9B9B97;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; padding: 40px 24px;
    background: var(--bg);
    color: var(--text);
    font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  .container { max-width: 1100px; margin: 0 auto; }
  header {
    background: var(--card);
    border-radius: 16px;
    padding: 28px 32px;
    margin-bottom: 16px;
  }
  header h1 { margin: 0 0 4px; font-size: 28px; color: var(--teal); }
  header .sub { color: var(--muted); font-size: 14px; }
  .meta { display: flex; flex-wrap: wrap; gap: 12px 28px; margin-top: 16px; }
  .meta div { font-size: 13px; }
  .meta b { display: block; color: var(--hint); font-weight: 500; text-transform: uppercase; letter-spacing: 0.4px; font-size: 11px; }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 12px;
    margin-bottom: 24px;
  }
  .stat {
    background: var(--card);
    border-radius: 12px;
    padding: 16px 20px;
  }
  .stat .label { font-size: 11px; color: var(--hint); text-transform: uppercase; letter-spacing: 0.4px; font-weight: 500; margin-bottom: 4px; }
  .stat .value { font-size: 22px; font-weight: 600; }
  .stat .value.green { color: var(--teal); }
  .stat .value.red { color: #E24B4A; }
  section {
    background: var(--card);
    border-radius: 16px;
    padding: 24px 28px;
    margin-bottom: 16px;
  }
  section h2 { margin: 0 0 16px; font-size: 18px; color: var(--text); display: flex; align-items: baseline; gap: 8px; }
  section h2 .count { font-size: 13px; color: var(--hint); font-weight: 500; }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
  }
  th, td {
    text-align: left;
    padding: 8px 10px;
    border-bottom: 1px solid var(--border);
    vertical-align: top;
  }
  th {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.4px;
    color: var(--hint);
    font-weight: 500;
    background: #FAFAF7;
    position: sticky; top: 0;
  }
  td.num { text-align: right; font-variant-numeric: tabular-nums; }
  .pill {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 9999px;
    font-size: 11px;
    font-weight: 500;
    text-transform: capitalize;
  }
  .pill.paid, .pill.active, .pill.accepted, .pill.converted { background: rgba(29,158,117,0.12); color: var(--teal-dark); }
  .pill.overdue, .pill.declined, .pill.cancelled, .pill.expired { background: rgba(226,75,74,0.12); color: #E24B4A; }
  .pill.draft, .pill.paused, .pill.archived { background: rgba(107,107,104,0.12); color: var(--muted); }
  .pill.sent, .pill.pending, .pill.in_progress { background: rgba(239,159,39,0.15); color: #B45309; }
  .empty { color: var(--hint); font-size: 13px; padding: 8px 4px; }
  .toolbar {
    display: flex; justify-content: space-between; align-items: center;
    margin-bottom: 12px; gap: 12px; flex-wrap: wrap;
  }
  .toolbar .actions { display: flex; gap: 8px; }
  .btn {
    background: var(--card); border: 1px solid var(--border); border-radius: 8px;
    padding: 8px 14px; font-size: 13px; color: var(--text); cursor: pointer; text-decoration: none;
    font-family: inherit;
  }
  .btn:hover { background: #F0EFEB; }
  .btn.primary { background: var(--teal); border-color: var(--teal); color: white; }
  .btn.primary:hover { background: var(--teal-dark); border-color: var(--teal-dark); }
  details summary {
    cursor: pointer;
    font-size: 12px;
    color: var(--muted);
    padding: 6px 0;
  }
  details pre {
    background: #FAFAF7;
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 12px;
    font-size: 11px;
    overflow-x: auto;
    max-height: 240px;
    overflow-y: auto;
  }
  .breakdown {
    display: flex; flex-direction: column; gap: 2px;
    color: var(--muted); font-size: 12px;
  }
  footer {
    text-align: center; color: var(--hint); font-size: 12px;
    margin: 32px 0 0;
  }
  @media print {
    body { background: white; padding: 0; }
    .toolbar { display: none; }
    section, header, .stat { box-shadow: none !important; }
    th { background: white; }
  }
</style>
</head>
<body>
<div class="container">

<div class="toolbar">
  <div style="color:var(--muted);font-size:13px;">
    Exported ${fmtDate(dump.exported_at)} · schema v${dump.schema_version}
  </div>
  <div class="actions">
    <a class="btn" href="?userId=${esc(u.id)}&format=json" download="relay-export-${esc(dump.exported_at.slice(0, 10))}.json">Download JSON</a>
    <button class="btn primary" onclick="window.print()">Print / Save as PDF</button>
  </div>
</div>

<header>
  <h1>${esc(u.business_name || u.full_name || u.email)}</h1>
  <div class="sub">Relay data export</div>
  <div class="meta">
    <div><b>Email</b>${esc(u.email)}</div>
    <div><b>Plan</b>${esc(u.plan || "free")}</div>
    <div><b>Language</b>${esc(u.language || "en")}</div>
    ${u.business_tax_id ? `<div><b>Tax ID</b>${esc(u.business_tax_id)}</div>` : ""}
    ${u.business_address ? `<div><b>Address</b>${esc(u.business_address)}</div>` : ""}
    <div><b>Member since</b>${fmtDateShort(u.created_at)}</div>
  </div>
</header>

<div class="stats">
  <div class="stat"><div class="label">Clients</div><div class="value">${clients.length}</div></div>
  <div class="stat"><div class="label">Projects</div><div class="value">${projects.length}</div></div>
  <div class="stat"><div class="label">Invoices</div><div class="value">${invoices.length}</div></div>
  <div class="stat"><div class="label">Total invoiced</div><div class="value">${fmtMoney(totalInvoiced, invoices[0]?.currency)}</div></div>
  <div class="stat"><div class="label">Paid</div><div class="value green">${fmtMoney(totalPaid, invoices[0]?.currency)}</div></div>
  <div class="stat"><div class="label">Outstanding</div><div class="value red">${fmtMoney(totalOutstanding, invoices[0]?.currency)}</div></div>
</div>

${renderClients(clients)}
${renderProjects(projects, clientName)}
${renderInvoices(invoices, clientName, projectTitle)}
${renderMilestones(milestones, projectTitle)}
${renderUpdates(updates, projectTitle)}
${renderFiles(files, projectTitle)}
${renderMessages(messages, projectTitle)}
${renderSubscriptions(subscriptions)}
${renderEmailLog(emailLog)}

<footer>
  Generated by Relay · ${esc(dump.exported_at)} · Need the raw data? Use the JSON download above.
</footer>
</div>
</body></html>`;
}

function renderClients(rows: any[]): string {
  return `
<section>
  <h2>Clients <span class="count">(${rows.length})</span></h2>
  ${rows.length === 0
    ? `<div class="empty">No clients yet.</div>`
    : `
  <table>
    <thead><tr>
      <th>Name</th><th>Company</th><th>Email</th><th>Phone</th><th>Language</th><th>Created</th>
    </tr></thead>
    <tbody>
      ${rows
        .map(
          (c) => `
        <tr>
          <td>${esc(c.name)}</td>
          <td>${esc(c.company)}</td>
          <td>${esc(c.email)}</td>
          <td>${esc(c.phone)}</td>
          <td>${esc(c.language || "en")}</td>
          <td>${fmtDateShort(c.created_at)}</td>
        </tr>`,
        )
        .join("")}
    </tbody>
  </table>`}
</section>`;
}

function renderProjects(
  rows: any[],
  clientName: (id: string) => string,
): string {
  return `
<section>
  <h2>Projects <span class="count">(${rows.length})</span></h2>
  ${rows.length === 0
    ? `<div class="empty">No projects yet.</div>`
    : `
  <table>
    <thead><tr>
      <th>Title</th><th>Client</th><th>Status</th><th class="num">Budget</th><th>Start</th><th>End</th>
    </tr></thead>
    <tbody>
      ${rows
        .map(
          (p) => `
        <tr>
          <td>${esc(p.title)}</td>
          <td>${esc(clientName(p.client_id))}</td>
          <td><span class="pill ${esc(p.status)}">${esc(p.status)}</span></td>
          <td class="num">${p.budget ? fmtMoney(p.budget, p.currency) : "—"}</td>
          <td>${fmtDateShort(p.start_date)}</td>
          <td>${fmtDateShort(p.end_date)}</td>
        </tr>`,
        )
        .join("")}
    </tbody>
  </table>`}
</section>`;
}

function renderInvoices(
  rows: any[],
  clientName: (id: string) => string,
  projectTitle: (id: string) => string,
): string {
  return `
<section>
  <h2>Invoices <span class="count">(${rows.length})</span></h2>
  ${rows.length === 0
    ? `<div class="empty">No invoices yet.</div>`
    : `
  <table>
    <thead><tr>
      <th>Number</th><th>Client</th><th>Project</th>
      <th class="num">Subtotal</th><th class="num">Tax</th><th class="num">Total</th>
      <th>Status</th><th>Due</th><th>Issued</th>
    </tr></thead>
    <tbody>
      ${rows
        .map(
          (i) => `
        <tr>
          <td>${esc(i.invoice_number ?? "—")}</td>
          <td>${esc(clientName(i.client_id))}</td>
          <td>${i.project_id ? esc(projectTitle(i.project_id)) : "—"}</td>
          <td class="num">${fmtMoney(i.subtotal, i.currency)}</td>
          <td class="num">${fmtMoney(i.tax_amount, i.currency)}</td>
          <td class="num"><b>${fmtMoney(i.total, i.currency)}</b></td>
          <td><span class="pill ${esc(i.status)}">${esc(i.status)}</span></td>
          <td>${fmtDateShort(i.due_date)}</td>
          <td>${fmtDateShort(i.created_at)}</td>
        </tr>${renderInvoiceLineItems(i)}`,
        )
        .join("")}
    </tbody>
  </table>`}
</section>`;
}

function renderInvoiceLineItems(invoice: any): string {
  const items: any[] = Array.isArray(invoice.line_items)
    ? invoice.line_items
    : [];
  if (items.length === 0) return "";
  const lines = items
    .map(
      (li) =>
        `${esc(li.description)} — ${Number(li.quantity || 0)} × ${fmtMoney(li.unit_price, invoice.currency)}`,
    )
    .join("<br/>");
  return `<tr><td colspan="9" style="padding-top:0;border-bottom:1px solid var(--border);">
    <div class="breakdown" style="padding-left:16px;">${lines}</div>
  </td></tr>`;
}

function renderMilestones(
  rows: any[],
  projectTitle: (id: string) => string,
): string {
  if (rows.length === 0) return "";
  return `
<section>
  <h2>Milestones <span class="count">(${rows.length})</span></h2>
  <table>
    <thead><tr>
      <th>Title</th><th>Project</th><th class="num">Amount</th><th>Status</th><th>Due</th><th>Completed</th>
    </tr></thead>
    <tbody>
      ${rows
        .map(
          (m) => `
        <tr>
          <td>${esc(m.title)}</td>
          <td>${esc(projectTitle(m.project_id))}</td>
          <td class="num">${m.amount ? fmtMoney(m.amount, "EUR") : "—"}</td>
          <td><span class="pill ${esc(m.status)}">${esc(m.status)}</span></td>
          <td>${fmtDateShort(m.due_date)}</td>
          <td>${fmtDateShort(m.completed_at)}</td>
        </tr>`,
        )
        .join("")}
    </tbody>
  </table>
</section>`;
}

function renderUpdates(
  rows: any[],
  projectTitle: (id: string) => string,
): string {
  if (rows.length === 0) return "";
  return `
<section>
  <h2>Updates <span class="count">(${rows.length})</span></h2>
  <table>
    <thead><tr>
      <th>Project</th><th>Type</th><th>Visible</th><th>Content</th><th>Posted</th>
    </tr></thead>
    <tbody>
      ${rows
        .map(
          (u) => `
        <tr>
          <td>${esc(projectTitle(u.project_id))}</td>
          <td><span class="pill ${esc(u.type)}">${esc(u.type)}</span></td>
          <td>${u.is_client_visible ? "Yes" : "No"}</td>
          <td>${esc(u.content).replace(/\n/g, "<br/>")}</td>
          <td>${fmtDateShort(u.created_at)}</td>
        </tr>`,
        )
        .join("")}
    </tbody>
  </table>
</section>`;
}

function renderFiles(
  rows: any[],
  projectTitle: (id: string) => string,
): string {
  if (rows.length === 0) return "";
  return `
<section>
  <h2>Files <span class="count">(${rows.length})</span></h2>
  <table>
    <thead><tr>
      <th>Name</th><th>Project</th><th>MIME</th><th class="num">Size</th><th>Link</th><th>Uploaded</th>
    </tr></thead>
    <tbody>
      ${rows
        .map(
          (f) => `
        <tr>
          <td>${esc(f.name)}</td>
          <td>${esc(projectTitle(f.project_id))}</td>
          <td>${esc(f.mime_type)}</td>
          <td class="num">${f.size_bytes ? formatBytes(f.size_bytes) : "—"}</td>
          <td>${f.public_url ? `<a href="${esc(f.public_url)}" target="_blank" rel="noopener">Open</a>` : "—"}</td>
          <td>${fmtDateShort(f.created_at)}</td>
        </tr>`,
        )
        .join("")}
    </tbody>
  </table>
</section>`;
}

function renderMessages(
  rows: any[],
  projectTitle: (id: string) => string,
): string {
  if (rows.length === 0) return "";
  return `
<section>
  <h2>Messages <span class="count">(${rows.length})</span></h2>
  <table>
    <thead><tr>
      <th>Project</th><th>From</th><th>Content</th><th>Sent</th>
    </tr></thead>
    <tbody>
      ${rows
        .map(
          (m) => `
        <tr>
          <td>${esc(projectTitle(m.project_id))}</td>
          <td>${esc(m.sender_name || m.sender_type)}</td>
          <td>${esc(m.content).replace(/\n/g, "<br/>")}</td>
          <td>${fmtDate(m.created_at)}</td>
        </tr>`,
        )
        .join("")}
    </tbody>
  </table>
</section>`;
}

function renderSubscriptions(rows: any[]): string {
  if (rows.length === 0) return "";
  return `
<section>
  <h2>Subscriptions <span class="count">(${rows.length})</span></h2>
  <table>
    <thead><tr>
      <th>Plan</th><th>Status</th><th>Period start</th><th>Period end</th>
    </tr></thead>
    <tbody>
      ${rows
        .map(
          (s) => `
        <tr>
          <td>${esc(s.plan)}</td>
          <td><span class="pill ${esc(s.status)}">${esc(s.status)}</span></td>
          <td>${fmtDateShort(s.current_period_start)}</td>
          <td>${fmtDateShort(s.current_period_end)}</td>
        </tr>`,
        )
        .join("")}
    </tbody>
  </table>
</section>`;
}

function renderEmailLog(rows: any[]): string {
  if (rows.length === 0) return "";
  return `
<section>
  <h2>Email log <span class="count">(${rows.length})</span></h2>
  <table>
    <thead><tr>
      <th>To</th><th>Subject</th><th>Template</th><th>Status</th><th>Sent</th>
    </tr></thead>
    <tbody>
      ${rows
        .map(
          (e) => `
        <tr>
          <td>${esc(e.to_email)}</td>
          <td>${esc(e.subject)}</td>
          <td>${esc(e.template)}</td>
          <td><span class="pill ${esc(e.status)}">${esc(e.status)}</span></td>
          <td>${fmtDate(e.sent_at || e.created_at)}</td>
        </tr>`,
        )
        .join("")}
    </tbody>
  </table>
</section>`;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
