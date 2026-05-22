// Shared helpers for contracts. Placeholder substitution + simple
// markdown-ish parsing (headings, bold, lists, paragraphs).

export function applyContractPlaceholders(
  body: string,
  vars: {
    business_name?: string | null;
    business_tax_id?: string | null;
    client_name?: string | null;
    project_title?: string | null;
    amount?: string | null;
    date?: string | null;
  },
): string {
  const today = new Date().toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const replacements: Record<string, string> = {
    "{{business_name}}": vars.business_name ?? "",
    "{{business_tax_id}}": vars.business_tax_id ?? "",
    "{{client_name}}": vars.client_name ?? "",
    "{{project_title}}": vars.project_title ?? "",
    "{{amount}}": vars.amount ?? "",
    "{{date}}": vars.date ?? today,
  };
  let out = body;
  for (const [k, v] of Object.entries(replacements)) {
    out = out.split(k).join(v);
  }
  return out;
}

// Very small markdown subset → typed blocks for the React renderer.
// Lines starting with #/##/### become headings, **bold** inline becomes
// {bold:true} runs, lines starting with - become list items, blank lines
// separate paragraphs.

export type ContractBlock =
  | { kind: "h1"; text: string }
  | { kind: "h2"; text: string }
  | { kind: "h3"; text: string }
  | { kind: "p"; runs: TextRun[] }
  | { kind: "li"; runs: TextRun[] };

export type TextRun = { text: string; bold?: boolean; italic?: boolean };

export function parseContractBody(body: string): ContractBlock[] {
  const blocks: ContractBlock[] = [];
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  let paragraphBuffer: string[] = [];

  function flushParagraph() {
    if (paragraphBuffer.length === 0) return;
    const joined = paragraphBuffer.join(" ").trim();
    paragraphBuffer = [];
    if (joined) blocks.push({ kind: "p", runs: parseInline(joined) });
  }

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flushParagraph();
      continue;
    }
    if (line.startsWith("### ")) {
      flushParagraph();
      blocks.push({ kind: "h3", text: line.slice(4).trim() });
      continue;
    }
    if (line.startsWith("## ")) {
      flushParagraph();
      blocks.push({ kind: "h2", text: line.slice(3).trim() });
      continue;
    }
    if (line.startsWith("# ")) {
      flushParagraph();
      blocks.push({ kind: "h1", text: line.slice(2).trim() });
      continue;
    }
    if (line.startsWith("- ") || line.startsWith("* ")) {
      flushParagraph();
      blocks.push({
        kind: "li",
        runs: parseInline(line.slice(2).trim()),
      });
      continue;
    }
    paragraphBuffer.push(line);
  }
  flushParagraph();
  return blocks;
}

// Inline parser handles **bold** and _italic_. No links or images in v1.
function parseInline(text: string): TextRun[] {
  const runs: TextRun[] = [];
  // Match **bold** or _italic_; everything else is plain.
  const re = /\*\*([^*]+)\*\*|_([^_]+)_/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      runs.push({ text: text.slice(last, m.index) });
    }
    if (m[1]) runs.push({ text: m[1], bold: true });
    else if (m[2]) runs.push({ text: m[2], italic: true });
    last = re.lastIndex;
  }
  if (last < text.length) {
    runs.push({ text: text.slice(last) });
  }
  if (runs.length === 0) runs.push({ text });
  return runs;
}
