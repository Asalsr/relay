import OpenAI from "openai";
import { supabaseAdmin } from "../../../../lib/supabase-admin";

const openaiKey = process.env.OPENAI_API_KEY;

export async function POST(_request: Request, { id }: { id: string }) {
  if (!openaiKey) {
    return Response.json(
      { error: "OPENAI_API_KEY is not configured" },
      { status: 500 },
    );
  }
  if (!id) {
    return Response.json({ error: "Missing project id" }, { status: 400 });
  }

  const { data: project, error: projectErr } = await supabaseAdmin
    .from("projects")
    .select("id, user_id, title")
    .eq("id", id)
    .single();
  if (projectErr || !project) {
    return Response.json({ error: "Project not found" }, { status: 404 });
  }

  // Optional plan gating — only Pro plan gets AI summaries. Silently skip otherwise.
  const { data: user } = await supabaseAdmin
    .from("users")
    .select("plan")
    .eq("id", project.user_id)
    .single();
  if (user?.plan && user.plan !== "pro") {
    return Response.json({
      summary: null,
      message: "AI summaries are Pro-only",
      skipped: true,
    });
  }

  const oneWeekAgoIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const { data: updates, error: updatesErr } = await supabaseAdmin
    .from("updates")
    .select("content, created_at")
    .eq("project_id", id)
    .eq("type", "manual")
    .gte("created_at", oneWeekAgoIso)
    .order("created_at", { ascending: true });
  if (updatesErr) {
    return Response.json(
      { error: `Could not fetch updates: ${updatesErr.message}` },
      { status: 500 },
    );
  }
  if (!updates || updates.length === 0) {
    return Response.json({
      summary: null,
      message: "No manual updates this week",
      skipped: true,
    });
  }

  const updatesText = updates
    .map(
      (u) =>
        `- ${new Date(u.created_at).toLocaleDateString("en-GB")}: ${u.content}`,
    )
    .join("\n");

  const openai = new OpenAI({ apiKey: openaiKey });
  const completion = await openai.chat.completions.create({
    model: "gpt-4o-mini",
    messages: [
      {
        role: "system",
        content:
          "You are a friendly assistant helping freelancers communicate with clients. Write weekly project summaries in plain, warm, professional language that a non-technical client would understand. Be positive and concise. 2-3 sentences maximum.",
      },
      {
        role: "user",
        content: `Write a weekly summary for a client on project "${project.title}" based on these updates from the past week:\n\n${updatesText}`,
      },
    ],
    max_tokens: 200,
    temperature: 0.7,
  });

  const summary = completion.choices[0]?.message?.content?.trim();
  if (!summary) {
    return Response.json(
      { error: "OpenAI returned an empty summary" },
      { status: 500 },
    );
  }

  const { data: inserted, error: insertErr } = await supabaseAdmin
    .from("updates")
    .insert({
      project_id: id,
      user_id: project.user_id,
      content: summary,
      type: "ai_summary",
      is_client_visible: false,
    })
    .select("id")
    .single();
  if (insertErr) {
    return Response.json(
      { error: `Could not save summary: ${insertErr.message}` },
      { status: 500 },
    );
  }

  return Response.json({
    summary,
    updateId: inserted.id,
    sourceCount: updates.length,
  });
}
