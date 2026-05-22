// POST /api/demo/seed
// Body: { userId: string }
//
// Seeds a one-off demo client + project + updates + invoices + messages + milestones
// so a brand-new user can explore the app without having to type anything in.
// Idempotent: if a demo client already exists for this user, returns it instead
// of creating a second one.

import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function POST(request: Request): Promise<Response> {
  let body: { userId?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { userId } = body;
  if (!userId) {
    return Response.json({ error: "userId required" }, { status: 400 });
  }

  // Idempotent: reuse existing demo client if any.
  const { data: existing } = await supabaseAdmin
    .from("clients")
    .select("id")
    .eq("user_id", userId)
    .eq("is_demo", true)
    .maybeSingle();
  if (existing) {
    return Response.json({ ok: true, clientId: existing.id, reused: true });
  }

  // 1. Demo client
  const { data: client, error: clientErr } = await supabaseAdmin
    .from("clients")
    .insert({
      user_id: userId,
      name: "Acme Studio (demo)",
      email: "demo@example.com",
      company: "Acme Studio",
      phone: null,
      language: "en",
      avatar_color: "#3B82F6",
      notes:
        "This is demo data. Tap 'Remove demo data' in Settings any time to clear it.",
      is_demo: true,
    })
    .select("id, portal_token")
    .single();
  if (clientErr || !client) {
    return Response.json(
      { error: `Could not create demo client: ${clientErr?.message}` },
      { status: 500 },
    );
  }

  // 2. Demo project
  const startedAt = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000); // 3 weeks ago
  const endAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000); // 2 weeks out
  const { data: project, error: projectErr } = await supabaseAdmin
    .from("projects")
    .insert({
      user_id: userId,
      client_id: client.id,
      title: "Brand refresh — Acme Studio",
      description:
        "Logo redesign, refreshed color palette, updated typography across web + brand collateral. Demo data.",
      status: "active",
      budget: 5000,
      currency: "EUR",
      start_date: startedAt.toISOString().slice(0, 10),
      end_date: endAt.toISOString().slice(0, 10),
    })
    .select("id")
    .single();
  if (projectErr || !project) {
    return Response.json(
      { error: `Could not create demo project: ${projectErr?.message}` },
      { status: 500 },
    );
  }

  const projectId = project.id;

  // 3. Demo updates — spread over the past 14 days, client-visible
  const updates = [
    {
      daysAgo: 14,
      content:
        "Kicked off discovery. Reviewed the existing brand assets and the 2024 campaign decks Acme shared.",
    },
    {
      daysAgo: 11,
      content:
        "Mood board v1 is ready. Heading: bolder serif type, warmer accent colors, more confident voice.",
    },
    {
      daysAgo: 7,
      content:
        "Three logo directions delivered. Looking forward to your feedback on which direction to push further.",
    },
    {
      daysAgo: 3,
      content:
        "Locked direction #2. Refining the wordmark and the small-size icon mark this week.",
    },
    {
      daysAgo: 1,
      content:
        "Final wordmark + icon are in the Files tab. Web header + favicons next.",
    },
  ];
  const updateRows = updates.map((u) => ({
    project_id: projectId,
    user_id: userId,
    content: u.content,
    type: "manual",
    is_client_visible: true,
    created_at: new Date(
      Date.now() - u.daysAgo * 24 * 60 * 60 * 1000,
    ).toISOString(),
  }));
  await supabaseAdmin.from("updates").insert(updateRows);

  // 4. Demo messages — short back-and-forth
  const msgs = [
    {
      hoursAgo: 48,
      sender_type: "client" as const,
      sender_name: "Acme Studio (demo)",
      content: "Love direction #2! Can we see it on a navy background?",
    },
    {
      hoursAgo: 47,
      sender_type: "freelancer" as const,
      sender_name: null,
      content: "Absolutely — sending a navy variant by EOD.",
    },
    {
      hoursAgo: 22,
      sender_type: "client" as const,
      sender_name: "Acme Studio (demo)",
      content: "Perfect on navy. Let's lock it.",
    },
  ];
  await supabaseAdmin.from("messages").insert(
    msgs.map((m) => ({
      project_id: projectId,
      sender_type: m.sender_type,
      sender_name: m.sender_name,
      content: m.content,
      is_read: true,
      created_at: new Date(
        Date.now() - m.hoursAgo * 60 * 60 * 1000,
      ).toISOString(),
    })),
  );

  // 5. Demo invoices — one paid, one outstanding (no Stripe link — demo only)
  await supabaseAdmin.from("invoices").insert([
    {
      user_id: userId,
      client_id: client.id,
      project_id: projectId,
      invoice_number: "DEMO-001",
      line_items: [
        {
          description: "Discovery + research phase",
          quantity: 1,
          unit_price: 1500,
          total: 1500,
        },
      ],
      subtotal: 1500,
      tax_rate: 0,
      tax_amount: 0,
      total: 1500,
      currency: "EUR",
      status: "paid",
      due_date: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10),
      paid_at: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
      notes: "Demo invoice — already marked paid for illustration.",
      created_at: new Date(
        Date.now() - 16 * 24 * 60 * 60 * 1000,
      ).toISOString(),
    },
    {
      user_id: userId,
      client_id: client.id,
      project_id: projectId,
      invoice_number: "DEMO-002",
      line_items: [
        {
          description: "Logo design + brand guide",
          quantity: 1,
          unit_price: 2800,
          total: 2800,
        },
        {
          description: "Web header + favicons",
          quantity: 1,
          unit_price: 400,
          total: 400,
        },
      ],
      subtotal: 3200,
      tax_rate: 0,
      tax_amount: 0,
      total: 3200,
      currency: "EUR",
      status: "sent",
      due_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10),
      notes:
        "Demo invoice — no Stripe payment link is attached because demo data doesn't go through Stripe Connect.",
      created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
    },
  ]);

  // 6. Demo milestones
  await supabaseAdmin.from("milestones").insert([
    {
      project_id: projectId,
      title: "Discovery + research",
      amount: 1500,
      status: "paid",
      due_date: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10),
      completed_at: new Date(
        Date.now() - 14 * 24 * 60 * 60 * 1000,
      ).toISOString(),
    },
    {
      project_id: projectId,
      title: "Logo + brand guide",
      amount: 2800,
      status: "in_progress",
      due_date: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10),
    },
    {
      project_id: projectId,
      title: "Web header + favicons",
      amount: 400,
      status: "pending",
      due_date: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000)
        .toISOString()
        .slice(0, 10),
    },
  ]);

  return Response.json({
    ok: true,
    clientId: client.id,
    portalToken: client.portal_token,
  });
}
