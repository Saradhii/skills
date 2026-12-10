// Fetches a skill's markdown, builds the excerpt shown on the page, and assembles the complete
// file (with source link and MIT notice) for Copy / Download.
import { marked } from 'marked';
import type { Skill } from './skills';

export interface LoadedSkill extends Skill {
  /** `description` from the SKILL.md frontmatter. */
  description: string;
  /** Rendered excerpt. */
  html: string;
  /** Complete markdown, with source and license notice, for Copy / Download. */
  full: string;
  /** True when the page shows only part of the skill. */
  partial: boolean;
}

export const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// never inject raw HTML from skill files: show it as text instead
marked.use({ renderer: { html: ({ text }) => escapeHtml(text) } });

async function fetchText(path: string): Promise<string> {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.text();
}

export function splitFrontmatter(md: string): { meta: Record<string, string>; body: string } {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return { meta: {}, body: md };
  const meta: Record<string, string> = {};
  for (const line of m[1]!.split(/\r?\n/)) {
    const k = line.match(/^([\w-]+):\s*(.*)$/);
    if (k) meta[k[1]!] = k[2]!.replace(/^["']|["']$/g, '').replace(/\\"/g, '"');
  }
  return { meta, body: md.slice(m[0].length) };
}

/** Whole sections: a heading plus everything until the next heading of the same or higher level. */
export function pickSections(body: string, names: readonly string[]): string {
  const lines = body.split(/\r?\n/);
  const out: string[] = [];
  for (const name of names) {
    const start = lines.findIndex((l) => /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, '').trim() === name);
    if (start < 0) continue;
    const level = lines[start]!.match(/^#+/)![0].length;
    let end = lines.length, inFence = false;
    for (let i = start + 1; i < lines.length; i++) {
      if (/^\s*(```|~~~)/.test(lines[i]!)) inFence = !inFence; // `# comment` in a code block is not a heading
      const h = !inFence && lines[i]!.match(/^(#+)\s/);
      if (h && h[1]!.length <= level) { end = i; break; }
    }
    out.push(lines.slice(start, end).join('\n'));
  }
  return out.join('\n\n');
}

/** A bullet list of the headings that match `re`. */
export function outline(body: string, re: RegExp): string {
  const items = body.split(/\r?\n/).filter((l) => re.test(l)).map((l) => '- ' + l.replace(/^#+\s*/, ''));
  return items.length ? '## Steps\n\n' + items.join('\n') : '';
}

export async function loadSkill(s: Skill): Promise<LoadedSkill> {
  const [texts, license] = await Promise.all([Promise.all(s.files.map((f) => fetchText(f.path))), fetchText(s.license)]);
  const parts = texts.map(splitFrontmatter);
  const meta = parts[0]!.meta;
  const main = parts[parts.length - 1]!.body; // for grill-me the real content lives in `grilling`
  const ex = s.excerpt;
  const shown = 'full' in ex
    ? main
    : [ex.outline ? outline(main, ex.outline) : '', pickSections(main, ex.sections ?? [])].filter(Boolean).join('\n\n');
  // complete file(s) for Copy / Download, with source + MIT notice as the license requires
  const full = s.files.map((f, i) => `<!-- Source: ${f.source} -->\n\n${texts[i]!.trim()}\n`).join('\n\n---\n\n')
    + `\n\n---\n\n<!--\n${s.title} skill by ${s.author} (${s.repo}).\n${s.copyright}. Licensed under the MIT License:\n\n${license.trim()}\n-->\n`;
  return {
    ...s,
    description: meta.description ?? '',
    html: marked.parse(shown, { async: false }),
    full,
    partial: !('full' in ex),
  };
}
