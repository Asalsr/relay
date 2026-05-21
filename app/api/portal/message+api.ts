import { supabaseAdmin } from "../../../lib/supabase-admin";

export async function POST(request: Request) {
  let body: {
    token?: string;
    projectId?: string;
    content?: string;
    senderName?: string;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { token, projectId, content, senderName } = body;
  if (!token || !projectId || !content?.trim()) {
    return Response.json(
      { error: "token, projectId, and content are required" },
      { status: 400 },
    );
  }

  // Confirm the token is valid AND that the project belongs to that client.
  // Without this check, anyone with a token could post messages on any project.
  const { data: client, error: clientErr } = await supabaseAdmin
    .from("clients")
    .select("id, name")
    .eq("portal_token", token)
    .single();
  if (clientErr || !client) {
    return Response.json({ error: "Invalid portal link" }, { status: 404 });
  }

  const { data: project, error: projectErr } = await supabaseAdmin
    .from("projects")
    .select("id, title, user_id, users(expo_push_token)")
    .eq("id", projectId)
    .eq("client_id", client.id)
    .single();
  if (projectErr || !project) {
    return Response.json(
      { error: "Project does not belong to this client" },
      { status: 403 },
    );
  }

  const { data, error } = await supabaseAdmin
    .from("messages")
    .insert({
      project_id: projectId,
      sender_type: "client",
      sender_name: senderName?.trim() || client.name,
      content: content.trim(),
      is_read: false,
    })
    .select("id, created_at")
    .single();

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  // Fire push to the freelancer who owns the project. Fire-and-forget — a
  // push failure shouldn't block the message-send response.
  const pushToken = (project as any)?.users?.expo_push_token as
    | string
    | undefined;
  if (pushToken) {
    sendExpoPush({
      to: pushToken,
      title: `${client.name} sent a message`,
      body: content.trim().slice(0, 140),
      data: { kind: "message", projectId: project.id },
    }).catch((e) => console.warn("[portal/message] push failed", e));
  }

  return Response.json({ ok: true, id: data.id, created_at: data.created_at });
}

async function sendExpoPush(message: {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
}) {
  const res = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Accept-encoding": "gzip, deflate",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      ...message,
      sound: "default",
      priority: "high",
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`expo push ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.json();
}

export async function PATCH(request: Request) {
  // Mark freelancer messages as read once the client has loaded the thread.
  let body: { token?: string; projectId?: string };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { token, projectId } = body;
  if (!token || !projectId) {
    return Response.json(
      { error: "token and projectId are required" },
      { status: 400 },
    );
  }

  const { data: client } = await supabaseAdmin
    .from("clients")
    .select("id")
    .eq("portal_token", token)
    .single();
  if (!client) {
    return Response.json({ error: "Invalid portal link" }, { status: 404 });
  }

  const { data: project } = await supabaseAdmin
    .from("projects")
    .select("id")
    .eq("id", projectId)
    .eq("client_id", client.id)
    .single();
  if (!project) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const { error } = await supabaseAdmin
    .from("messages")
    .update({ is_read: true })
    .eq("project_id", projectId)
    .eq("sender_type", "freelancer")
    .eq("is_read", false);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
  return Response.json({ ok: true });
}
