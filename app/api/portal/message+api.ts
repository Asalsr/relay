import { supabaseAdmin } from "../../../lib/supabase-admin";
import { sendExpoPush } from "../../../lib/push-server";
import { sendEmail, emailLayout, escapeHtml } from "../../../lib/email";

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
    .select(
      "id, title, user_id, users(email, full_name, business_name, expo_push_token)",
    )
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

  // Fire push + email to the freelancer who owns the project. Fire-and-forget
  // — neither failing should block the message-send response.
  const owner = (project as any)?.users as
    | {
        email: string | null;
        full_name: string | null;
        business_name: string | null;
        expo_push_token: string | null;
      }
    | null;

  const messagePreview = content.trim().slice(0, 140);

  if (owner?.expo_push_token) {
    sendExpoPush({
      to: owner.expo_push_token,
      title: `${client.name} sent a message`,
      body: messagePreview,
      data: { kind: "message", projectId: project.id },
    }).catch((e) => console.warn("[portal/message] push failed", e));
  }

  if (owner?.email) {
    notifyFreelancerOfMessage({
      to: owner.email,
      userId: project.user_id,
      projectId: project.id,
      projectTitle: project.title,
      clientName: client.name,
      messagePreview,
    }).catch((e) => console.warn("[portal/message] email failed", e));
  }

  return Response.json({ ok: true, id: data.id, created_at: data.created_at });
}

async function notifyFreelancerOfMessage(args: {
  to: string;
  userId: string;
  projectId: string;
  projectTitle: string;
  clientName: string;
  messagePreview: string;
}): Promise<void> {
  const appUrl =
    process.env.EXPO_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    "https://relay.app";
  const projectUrl = `${appUrl.replace(/\/$/, "")}/projects/${args.projectId}`;

  const subject = `${args.clientName} sent you a message`;
  const html = emailLayout({
    preview: subject,
    body: `
      <h2 style="margin:0 0 8px;font-size:20px;color:#1A1A1A;">New message</h2>
      <p style="margin:0 0 12px;font-size:13px;color:#6B6B68;">From ${escapeHtml(args.clientName)} on ${escapeHtml(args.projectTitle)}</p>
      <blockquote style="margin:0;padding:12px 16px;border-left:3px solid #1D9E75;background:#F7F6F2;border-radius:6px;font-size:14px;line-height:1.5;color:#1A1A1A;">
        ${escapeHtml(args.messagePreview)}
      </blockquote>
    `,
    cta: { label: "Open in Relay", url: projectUrl },
  });
  await sendEmail({
    to: args.to,
    subject,
    html,
    text: `${args.clientName} sent you a message on ${args.projectTitle}:\n\n${args.messagePreview}\n\nOpen in Relay: ${projectUrl}`,
    userId: args.userId,
    template: "freelancer_new_message",
    relatedId: args.projectId,
  });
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
