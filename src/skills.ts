// The skills shown in the books, in book order: upper-left, lower-left, upper-right, lower-right
// on wide screens (left to right on phones).
//
// Skill files are copied unmodified from their repos (all MIT) into public/skills/. `ancient` is
// our own one-liner: it is shown in red at the top of the page and is the only part read aloud
// (public/audio/<id>.mp3).
//
// To swap in a different skill: drop its SKILL.md and LICENSE into public/skills/, edit the entry
// below, and either record a matching audio clip or accept that the voice button stays silent.

export interface SkillFile {
  /** Path under public/. */
  path: string;
  /** Link to the original file. */
  source: string;
}

/** What the page shows. Copy / Download always give the complete file(s). */
export type Excerpt =
  | { full: true }
  | {
      /** Show only these headings (with their sub-sections). */
      sections?: string[];
      /** Also list headings matching this pattern as a short outline. */
      outline?: RegExp;
    };

export interface Skill {
  id: string;
  title: string;
  author: string;
  /** GitHub "owner/repo". */
  repo: string;
  files: SkillFile[];
  license: string;
  copyright: string;
  ancient: string;
  excerpt: Excerpt;
}

export const SKILLS: Skill[] = [
  {
    id: 'grill-me',
    title: 'Grill Me',
    author: 'Matt Pocock',
    repo: 'mattpocock/skills',
    // grill-me is a stub that delegates to the `grilling` skill, so both files are included
    files: [
      { path: 'skills/grill-me.md', source: 'https://github.com/mattpocock/skills/blob/main/skills/productivity/grill-me/SKILL.md' },
      { path: 'skills/grilling.md', source: 'https://github.com/mattpocock/skills/blob/main/skills/productivity/grilling/SKILL.md' },
    ],
    license: 'skills/licenses/mattpocock-LICENSE.txt',
    copyright: 'Copyright (c) 2026 Matt Pocock',
    ancient: 'Speak thy plan, and I shall question it until no shadow of doubt remains.',
    excerpt: { full: true },
  },
  {
    id: 'emil-design-eng',
    title: 'Design Engineering',
    author: 'Emil Kowalski',
    repo: 'emilkowalski/skills',
    files: [{ path: 'skills/emil-design-eng.md', source: 'https://github.com/emilkowalski/skills/blob/main/skills/emil-design-eng/SKILL.md' }],
    license: 'skills/licenses/emilkowalski-LICENSE.txt',
    copyright: 'Copyright (c) 2026 Emil Kowalski',
    ancient: 'Motion is a spell. Cast it with restraint, and every eye shall follow.',
    excerpt: { sections: ['Core Philosophy', 'The Animation Decision Framework'] },
  },
  {
    id: 'review',
    title: 'Review',
    author: 'Garry Tan',
    repo: 'garrytan/gstack',
    files: [{ path: 'skills/review.md', source: 'https://github.com/garrytan/gstack/blob/main/review/SKILL.md' }],
    license: 'skills/licenses/gstack-LICENSE.txt',
    copyright: 'Copyright (c) 2026 Garry Tan',
    ancient: 'I read what was written, and find the flaw that hides from every test.',
    excerpt: { outline: /^##\s+Step\b/, sections: ['Important Rules'] },
  },
  {
    id: 'how',
    title: 'How',
    author: 'Lauren Tan',
    repo: 'backnotprop/pstack',
    files: [{ path: 'skills/how.md', source: 'https://github.com/backnotprop/pstack/blob/main/skills/how/SKILL.md' }],
    license: 'skills/licenses/pstack-LICENSE.txt',
    copyright: 'Copyright (c) 2026 Lauren Tan',
    ancient: 'Ask, and the hidden workings of any realm shall be laid bare before thee.',
    excerpt: { full: true },
  },
];
