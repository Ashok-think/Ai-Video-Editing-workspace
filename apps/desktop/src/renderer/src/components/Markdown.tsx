/**
 * The small part of Markdown that agents use in chat replies: paragraphs,
 * lists, quotes, headings, code blocks, `code` and **bold**. Rendered as React
 * elements (never as HTML), so a reply cannot inject markup.
 */
import type { ReactNode } from "react";

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  let last = 0;
  let i = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const token = m[0];
    out.push(token.startsWith("`") ? <code key={`${key}-${i++}`}>{token.slice(1, -1)}</code> : <strong key={`${key}-${i++}`}>{token.slice(2, -2)}</strong>);
    last = m.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  let k = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (line.startsWith("```")) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.startsWith("```")) code.push(lines[i++]!);
      i++;
      blocks.push(<pre key={k++}>{code.join("\n")}</pre>);
      continue;
    }
    if (!line.trim()) {
      i++;
      continue;
    }
    const list = /^\s*([-*]|\d+[.)])\s+/;
    if (list.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: string[] = [];
      while (i < lines.length && list.test(lines[i]!)) items.push(lines[i++]!.replace(list, ""));
      const children = items.map((t, j) => <li key={j}>{inline(t, `${k}-${j}`)}</li>);
      blocks.push(ordered ? <ol key={k++}>{children}</ol> : <ul key={k++}>{children}</ul>);
      continue;
    }
    if (line.startsWith(">")) {
      const quote: string[] = [];
      while (i < lines.length && lines[i]!.startsWith(">")) quote.push(lines[i++]!.replace(/^>\s?/, ""));
      blocks.push(<blockquote key={k++}>{inline(quote.join(" "), String(k))}</blockquote>);
      continue;
    }
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push(<h4 key={k++}>{inline(heading[1]!, String(k))}</h4>);
      i++;
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !list.test(lines[i]!) && !lines[i]!.startsWith(">") && !lines[i]!.startsWith("```") && !/^#{1,6}\s/.test(lines[i]!)) para.push(lines[i++]!);
    blocks.push(<p key={k++}>{inline(para.join("\n"), String(k))}</p>);
  }
  return <>{blocks}</>;
}

/**
 * Splits an error into the sentence to show and technical details (log lines,
 * JSON dumps from gateways) that go behind "Details".
 */
export function splitError(message: string): { main: string; details?: string } {
  const lines = message.split(/\r?\n/).map((l) => l.trimEnd());
  const noise = (l: string) => !l.trim() || /^\s*[[{]/.test(l) || /^\s*at\s/.test(l) || /"(session_id|request_id|type)"\s*:/.test(l);
  const keep = lines.filter((l) => !noise(l));
  const main = (keep.slice(0, 2).join(" ") || lines.find((l) => l.trim()) || "Something went wrong").slice(0, 400);
  const rest = lines.filter((l) => l.trim() && !main.includes(l.trim())).join("\n");
  return rest ? { main, details: rest.slice(0, 4000) } : { main };
}
