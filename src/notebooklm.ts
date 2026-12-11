const LEVELS: ReadonlyArray<[
    string,
    number
]> = [
    ["Bevia/World/Worldviews/", 3],
    ["Bevia/World/Continents/", 2],
    ["Bevia/World/Territories/", 1],
];
const SOURCES_FOLDER = "Bevia/World/Sources/";
const CONCERNS_FOLDER = "Bevia/World/Concerns/";
export const PLACES_FOLDER = "Bevia/World/Where it came from/";
const levelOf = (path: string): number => LEVELS.find(([p]) => path.startsWith(p))?.[1] ?? 4;
export function pagesUnder(start: string, linksOf: (path: string) => readonly string[], seen: Set<string> = new Set()): string[] {
    if (start.startsWith(SOURCES_FOLDER))
        return [start];
    if (NAMES_FOLDERS.some((f) => start.startsWith(f))) {
        const stem = start.replace(/\.md$/, "");
        return [...new Set([start, ...linksOf(start).filter((p) => p.startsWith(`${stem} (part `))])];
    }
    if (start.startsWith(PLACES_FOLDER)) {
        const out: string[] = [];
        const walk = (path: string): void => {
            if (seen.has(path))
                return;
            seen.add(path);
            out.push(path);
            for (const next of linksOf(path)) {
                if (next.startsWith(PLACES_FOLDER))
                    walk(next);
                else if (next.startsWith(SOURCES_FOLDER) && !seen.has(next)) {
                    seen.add(next);
                    out.push(next);
                }
            }
        };
        walk(start);
        return out;
    }
    const out: string[] = [];
    const walk = (path: string): void => {
        if (seen.has(path))
            return;
        seen.add(path);
        out.push(path);
        const here = levelOf(path);
        for (const next of linksOf(path))
            if (levelOf(next) < here && levelOf(next) >= 1)
                walk(next);
    };
    walk(start);
    return out;
}
export function plainPage(markdown: string, depth: number): string {
    let s = markdown.replace(/^---\n[\s\S]*?\n---\n?/, "");
    s = s.replace(/```[\s\S]*?```/g, "");
    s = s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, (_m, p: string) => p.split("/").pop() ?? p);
    s = s.replace(/\[([^\]]*)\]\(obsidian:\/\/[^)]*\)/g, "");
    const lines: string[] = [];
    for (const raw of s.split("\n")) {
        if (/^\s+- /.test(raw))
            continue;
        const line = raw.replace(/\s\^[\w-]+\s*$/, "").replace(/^(#+) /, (_m, h: string) => `${"#".repeat(Math.min(6, h.length + depth))} `);
        lines.push(line);
    }
    return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
export function notebookFile(args: {
    title: string;
    pages: ReadonlyArray<{
        title: string;
        markdown: string;
    }>;
}): string {
    const body = args.pages.map((p) => `## ${p.title}\n\n${plainPage(withoutOwnTitle(p.markdown, p.title), 1)}`);
    return `# ${args.title}\n\n${body.join("\n\n")}\n`;
}
function withoutOwnTitle(markdown: string, title: string): string {
    return markdown.replace(/^(---\n[\s\S]*?\n---\n)?\s*# (.+)\n/, (m, fm: string | undefined, h: string) => h.trim() === title.trim() ? (fm ?? "") : m);
}
export const NOTEBOOKLM_MAX_WORDS = 450000;
const wordsIn = (s: string): number => s.split(/\s+/).filter(Boolean).length;
export function wholeWorldFiles(args: {
    world: string | null;
    groups: ReadonlyArray<{
        title: string;
        pages: ReadonlyArray<{
            title: string;
            markdown: string;
        }>;
    }>;
    maxWords?: number;
}): Array<{
    name: string;
    text: string;
    words: number;
}> {
    const max = args.maxWords ?? NOTEBOOKLM_MAX_WORDS;
    type Page = {
        title: string;
        markdown: string;
        words: number;
    };
    const parts: Page[][] = [];
    let cur: Page[] = [], curWords = 0;
    const flush = () => { if (cur.length)
        parts.push(cur); cur = []; curWords = 0; };
    for (const g of args.groups) {
        const pages = g.pages.map((p) => ({ ...p, words: wordsIn(p.markdown) }));
        const gWords = pages.reduce((n, p) => n + p.words, 0);
        if (curWords + gWords > max)
            flush();
        for (const p of pages) {
            if (curWords + p.words > max)
                flush();
            cur.push(p);
            curWords += p.words;
        }
    }
    flush();
    const base = args.world ? `${args.world} — whole World` : "Whole World";
    return parts.map((pages, i) => {
        const title = parts.length === 1 ? base : `${base}, part ${i + 1} of ${parts.length}`;
        const text = notebookFile({ title, pages });
        return { name: notebookFileName(title), text, words: wordsIn(text) };
    });
}
export function notebookFileName(title: string): string {
    const clean = title.replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
    return `${clean || "Bevia"} — for NotebookLM.md`;
}
export const NOTEBOOKLM_FOLDER = "For NotebookLM";
export function wholeWorldGroups(allPaths: readonly string[], linksOf: (path: string) => readonly string[], titleOf: (path: string) => string): Array<{
    title: string;
    paths: string[];
}> {
    const under = (prefix: string) => allPaths.filter((p) => p.startsWith(prefix) && p.endsWith(".md") && !titleOf(p).startsWith(".")).sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
    const seen = new Set<string>();
    const groups = under(LEVELS[0][0]).map((wv) => ({ title: titleOf(wv), paths: pagesUnder(wv, linksOf, seen) }));
    const rest: string[] = [];
    for (const p of [...under(LEVELS[1][0]), ...under(LEVELS[2][0])])
        rest.push(...pagesUnder(p, linksOf, seen));
    if (rest.length)
        groups.push({ title: "Areas no Worldview holds", paths: rest });
    return groups.filter((g) => g.paths.length);
}
export const IDEAS_FOLDER = "Bevia/2 Ideas/";
export const JOURNAL_FOLDER = "Bevia/1 Today/";
export const ATTENTION_FOLDER = "Bevia/Attention/";
export const NAMES_FOLDERS = ["Bevia/World/People/", "Bevia/World/Places/", "Bevia/World/Things/"] as const;
export type BrainstormKind = "ideas" | "threads" | "tensions" | "stretch" | "area" | "meet" | "person" | "source";
export const WHOLE_WORLD_BRAINSTORMS = ["ideas", "threads", "tensions", "stretch"] as const;
export type WholeWorldBrainstorm = (typeof WHOLE_WORLD_BRAINSTORMS)[number];
export type StretchUnit = "week" | "month" | "quarter";
export interface StarterPrompt {
    feature: string;
    ask: string;
}
export interface NotebookPage {
    path: string;
    title: string;
    markdown: string;
}
const F = {
    chat: "Chat", mind: "Mind map", deep: "Audio Overview", debate: "Audio Overview, Debate format", critique: "Audio Overview, Critique format",
    brief: "Audio Overview, Brief format", video: "Video Overview", briefing: "Reports, Briefing doc", study: "Reports, Study guide",
    cards: "Flashcards", quiz: "Quiz", discover: "Discover sources",
} as const;
export const BRAINSTORM: Readonly<Record<BrainstormKind, {
    name: string;
    forLine: (subject: string) => string;
    prompts: (subject: string) => StarterPrompt[];
}>> = {
    ideas: {
        name: "Your Ideas",
        forLine: () => "Your Ideas: each one with the steps your record shows it took (spark, hunch, exploring, testing, outcome), the source and date of each step, and where it stands now. For brainstorming what to grow next.",
        prompts: () => [
            { feature: F.mind, ask: "Make a mind map of my Ideas: each Idea a branch, its steps under it in date order, and what it touched." },
            { feature: F.chat, ask: "Which two or three of these Ideas could join into something bigger? Point to the steps that suggest it." },
            { feature: F.debate, ask: "Debate which Idea deserves my time next: one host for the one furthest along, the other for the newest spark." },
            { feature: F.video, ask: "Walk through how my three furthest-along Ideas grew, step by step, with their dates." },
            { feature: F.briefing, ask: "Write a briefing on my Ideas: where each stands, what it touched, and a possible next step for each." },
            { feature: F.discover, ask: "Find articles and research about the Idea furthest along, so I can compare it with what others have done." },
        ],
    },
    threads: {
        name: "Unfinished threads",
        forLine: () => "What is still unfinished: Ideas that stopped at a spark or a hunch, Ideas set to wait, questions your areas left open and patterns still open, each with its source and date. For deciding what to pick back up, finish or let go.",
        prompts: () => [
            { feature: F.chat, ask: "Which of these threads were left the longest? List them oldest first, with the last date each was touched." },
            { feature: F.mind, ask: "Make a mind map of my unfinished threads, grouped by the project or area each belongs to." },
            { feature: F.critique, ask: "Go through my unfinished threads and give a frank critique: which look worth picking back up, and which look ready to let go?" },
            { feature: F.study, ask: "Make a study guide of the open questions, each with what the record already says about it." },
            { feature: F.cards, ask: "Make flashcards: an unfinished thread on the front; its last step, source and date on the back." },
            { feature: F.discover, ask: "For the open questions, find sources that could help answer them." },
        ],
    },
    tensions: {
        name: "Tensions",
        forLine: () => "Where your World pulls two ways: each tension with both sides, every side cited with who it comes from, the source and the date. For thinking a tension through, not for deciding who was right.",
        prompts: () => [
            { feature: F.debate, ask: "Debate the biggest tension here: one host takes each side, using only what that side cites." },
            { feature: F.chat, ask: "For each tension, what would have to be true for both sides to hold?" },
            { feature: F.mind, ask: "Make a mind map of the tensions by area, each side its own branch." },
            { feature: F.briefing, ask: "Write a briefing that lays out each tension fairly: both sides with their sources and dates, and what is still unknown." },
            { feature: F.quiz, ask: "Quiz me: for each quoted line, which side of its tension does it belong to?" },
            { feature: F.video, ask: "Explain the three tensions with the most cited lines, side by side." },
        ],
    },
    stretch: {
        name: "A stretch of time",
        forLine: (s) => `Your journal for ${s}: each day as your notebook wrote it, under its date. For looking back over the stretch and planning the next one.`,
        prompts: () => [
            { feature: F.brief, ask: "Give me a short recap of this stretch: what happened, what moved, what stayed open." },
            { feature: F.chat, ask: "What came up on more than one day? Name the days." },
            { feature: F.mind, ask: "Make a mind map of this stretch by theme, with the days under each theme." },
            { feature: F.briefing, ask: "Write a review of this stretch: what was worked on, what changed and what is still open, with dates." },
            { feature: F.video, ask: "Make a short video that walks through this stretch day by day." },
        ],
    },
    area: {
        name: "One project or area",
        forLine: (s) => `One part of your World, ${s}, with everything under it on the map: its readings and what was understood there, each with who it comes from, the source and the date. For thinking about this one project or area.`,
        prompts: (s) => [
            { feature: F.mind, ask: `Make a mind map of ${s}: its main parts and what sits under each.` },
            { feature: F.chat, ask: `What is still open in ${s}, and what was decided? Cite the lines.` },
            { feature: F.deep, ask: `Make a deep dive on ${s}: how it started, how it grew and where it stands, with dates.` },
            { feature: F.study, ask: `Make a study guide someone new could use to get up to speed on ${s}.` },
            { feature: F.cards, ask: `Make flashcards of the key facts, names and dates in ${s}.` },
            { feature: F.discover, ask: `Find outside sources that would add to ${s}.` },
        ],
    },
    meet: {
        name: "Where two areas meet",
        forLine: (s) => `Where two parts of your World meet: ${s}. First what they share (the same understandings, sources and people), then each area in full, each line with who it comes from, the source and the date. For finding what one could lend the other.`,
        prompts: () => [
            { feature: F.chat, ask: "What does the first area know that could help the second, and the other way round? Cite the lines." },
            { feature: F.mind, ask: "Make a mind map with the two areas as branches and what they share in the middle." },
            { feature: F.debate, ask: "Debate how the two areas should fit together: one host speaks for each." },
            { feature: F.briefing, ask: "Write a briefing on where these two areas overlap, where they differ, and one idea that combines them." },
            { feature: F.discover, ask: "Find outside work that spans both areas." },
        ],
    },
    person: {
        name: "A person",
        forLine: (s) => `Everything your World holds that names ${s}: what was said by them or about them, with the source and the date. For getting ready to work with them, or remembering what you share.`,
        prompts: (s) => [
            { feature: F.briefing, ask: `Write a briefing to read before my next conversation with ${s}: what we have worked on, agreed and left open.` },
            { feature: F.chat, ask: `What is still open between me and ${s}? Cite the lines and dates.` },
            { feature: F.mind, ask: `Make a mind map of the subjects ${s} comes up in.` },
            { feature: F.brief, ask: `Give me a short spoken summary of everything here about ${s}, in date order.` },
            { feature: F.cards, ask: `Make flashcards of what I should remember about ${s}.` },
        ],
    },
    source: {
        name: "A repository or source",
        forLine: (s) => `Everything Bevia understood from ${s}, each with who it comes from and the date. For learning it, explaining it or building on it.`,
        prompts: (s) => [
            { feature: F.video, ask: `Make a video that walks someone new through ${s}: how it works and why it was made that way.` },
            { feature: F.study, ask: `Make a study guide of ${s}, with its key decisions and their dates.` },
            { feature: F.quiz, ask: `Quiz me on ${s} so I know I understand it.` },
            { feature: F.mind, ask: `Make a mind map of ${s}: its main parts and how they connect.` },
            { feature: F.chat, ask: `What was decided in ${s}, and what is still open? Cite the lines.` },
            { feature: F.discover, ask: `Find outside sources related to ${s}.` },
        ],
    },
};
export function starterPrompts(kind: BrainstormKind | null | undefined, subject = ""): StarterPrompt[] {
    return kind ? BRAINSTORM[kind].prompts(subject) : [];
}
export function frontOf(markdown: string): Record<string, string> {
    const m = /^---\n([\s\S]*?)\n---/.exec(markdown);
    const out: Record<string, string> = {};
    if (!m)
        return out;
    for (const line of m[1].split("\n")) {
        const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
        if (kv)
            out[kv[1]] = kv[2].trim().replace(/^"(.*)"$/, "$1");
    }
    return out;
}
const tagsOf = (markdown: string): string[] => (frontOf(markdown).tags ?? "").replace(/^\[|\]$/g, "").split(",").map((t) => t.trim()).filter(Boolean);
function wordsOnly(markdown: string): string[] {
    return markdown.replace(/^---\n[\s\S]*?\n---\n?/, "")
        .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2").replace(/\[\[([^\]]+)\]\]/g, (_m, p: string) => (p.split("#")[0].split("/").pop() ?? p))
        .replace(/\[([^\]]*)\]\(obsidian:\/\/[^)]*\)/g, "")
        .split("\n").map((l) => l.replace(/\s\^[\w-]+\s*$/, "").trimEnd());
}
function sectionsOf(lines: readonly string[]): Map<string, string[]> {
    const out = new Map<string, string[]>();
    let cur: string[] | null = null;
    for (const l of lines) {
        const h = /^## (.+)$/.exec(l);
        if (h) {
            cur = [];
            out.set(h[1].trim(), cur);
            continue;
        }
        if (/^# /.test(l)) {
            cur = null;
            continue;
        }
        if (cur)
            cur.push(l);
    }
    return out;
}
const listItems = (lines: readonly string[] | undefined): string[] => (lines ?? []).filter((l) => /^- /.test(l) && !/^- …/.test(l)).map((l) => l.slice(2).trim());
const firstH1 = (lines: readonly string[]): string | null => lines.find((l) => /^# /.test(l))?.slice(2).trim() ?? null;
const isRegion = (p: string) => LEVELS.some(([prefix]) => p.startsWith(prefix));
const visible = (p: string) => p.endsWith(".md") && !(p.split("/").pop() ?? "").startsWith(".");
export function understandingLines(pages: readonly NotebookPage[]): Map<string, string> {
    const byBlock = new Map<string, string>();
    for (const p of pages) {
        for (const raw of p.markdown.split("\n")) {
            const id = /^- .*\s\^([\w-]+)\s*$/.exec(raw)?.[1];
            if (!id || byBlock.has(id))
                continue;
            byBlock.set(id, wordsOnly(raw)[0].slice(2).trim());
        }
    }
    return byBlock;
}
function citedLine(raw: string, byBlock: ReadonlyMap<string, string>): string {
    const block = /\[\[[^\]|#]*#\^([\w-]+)[^\]]*\]\]/.exec(raw)?.[1];
    const words = wordsOnly(raw)[0].replace(/^\s*- /, "").trim();
    return (block && byBlock.get(block)) || words;
}
export interface IdeaStepRead {
    step: string;
    gloss: string;
    said: string;
    source: string;
    at: string;
    where: string;
    note: string;
    raw: string;
}
export interface IdeaRead {
    title: string;
    about: string;
    step: string;
    outcome: string;
    reached: string;
    partOf: string;
    steps: IdeaStepRead[];
    touched: string[];
    before: string[];
    also: string[];
    related: string[];
    links: string[];
}
export function readIdeaPage(page: NotebookPage): IdeaRead | null {
    const fm = frontOf(page.markdown);
    if (fm.type !== "idea")
        return null;
    const lines = wordsOnly(page.markdown);
    const title = firstH1(lines) ?? page.title;
    const top: string[] = [];
    for (const l of lines.slice(lines.findIndex((x) => /^# /.test(x)) + 1)) {
        if (/^## /.test(l))
            break;
        if (l.trim())
            top.push(l.trim());
    }
    const reachedLine = top.find((l) => /^Step: \*\*/.test(l)) ?? "";
    const partLine = top.find((l) => /^Part of: /.test(l)) ?? "";
    const about = top.find((l) => l !== reachedLine && l !== partLine && !/^\*.*\*$/.test(l)) ?? "";
    const sec = sectionsOf(lines);
    const steps = listItems(sec.get("How it evolved")).map((raw): IdeaStepRead => {
        const m = /^\*\*([^*]+)\*\* — (.*)$/.exec(raw);
        const step = m?.[1].trim() ?? "";
        const rest = m?.[2] ?? raw;
        const open = rest.indexOf("“"), close = rest.lastIndexOf("” — ");
        if (!m || open < 0 || close < open)
            return { step, gloss: "", said: "", source: "", at: "", where: "", note: "", raw };
        const gloss = rest.slice(0, open).replace(/[:\s]+$/, "").trim();
        const said = rest.slice(open + 1, close).trim();
        let after = rest.slice(close + 4).trim();
        const paren = /\s(\([^()]*\))$/.exec(after);
        const note = paren ? paren[1].slice(1, -1) : "";
        if (paren)
            after = after.slice(0, paren.index).trim();
        const bits = after.split(" · ");
        const source = bits.shift() ?? "";
        const at = bits.find((b) => /^\d{4}-\d\d-\d\d/.test(b)) ?? "";
        const where = bits.find((b) => /^in /.test(b))?.slice(3) ?? "";
        return { step, gloss, said, source, at, where, note, raw };
    });
    return {
        title, about, step: fm.idea_step ?? "", outcome: fm.idea_outcome ?? "",
        reached: /^Step: \*\*([^*]+)\*\*/.exec(reachedLine)?.[1] ?? "", partOf: partLine.replace(/^Part of: /, ""),
        steps, touched: listItems(sec.get("What it touched")), before: listItems(sec.get("What came before the spark")),
        also: listItems(sec.get("Also seen in")), related: listItems(sec.get("Related Ideas")), links: linkTargets(page.markdown),
    };
}
function stepBlock(s: IdeaStepRead, level = "###"): string[] {
    if (!s.said)
        return [`- ${s.raw}`];
    const head = [s.step, s.at, s.source].filter(Boolean).join(" · ");
    const lead = s.gloss ? `${s.gloss.charAt(0).toUpperCase()}${s.gloss.slice(1)}: ` : "";
    return [`${level} ${head}`, "", `${lead}“${s.said}”${s.where ? ` In ${s.where}.` : ""}${s.note ? ` (${s.note})` : ""}`, ""];
}
function ideaBlock(i: IdeaRead): string[] {
    const L = [`## ${i.title}`, ""];
    if (i.about)
        L.push(i.about, "");
    L.push(`Where it stands: ${i.reached || i.step}.${i.partOf ? ` Part of ${i.partOf}.` : ""}`, "");
    for (const s of i.steps)
        L.push(...stepBlock(s));
    if (i.touched.length)
        L.push(`What it touched: ${i.touched.join("; ")}.`, "");
    if (i.also.length)
        L.push(`Also seen in: ${i.also.join("; ")}.`, "");
    if (i.related.length)
        L.push(`Related Ideas: ${i.related.join("; ")}.`, "");
    if (i.before.length)
        L.push(`What came before the spark: ${i.before.join("; ")}.`, "");
    return L;
}
const aboutLine = (p: NotebookPage): string[] => { const a = aboutOf(p); return a ? [`What it is: ${a}`, ""] : []; };
const lastAt = (i: IdeaRead) => i.steps.map((s) => s.at).filter(Boolean).sort().pop() ?? "";
export function linkTargets(markdown: string): string[] {
    const out: string[] = [];
    for (const m of markdown.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
        const path = `${m[1].trim()}.md`;
        if (!out.includes(path))
            out.push(path);
    }
    return out;
}
export function aboutOf(page: NotebookPage): string {
    for (const l of wordsOnly(page.markdown)) {
        const t = l.trim();
        if (/^#{2,} /.test(t))
            break;
        if (!t || /^#/.test(t) || /^\*[^*].*\*$/.test(t) || /^- /.test(t) || /^>/.test(t))
            continue;
        return t.replace(/^\*\*What this is\*\* — /, "");
    }
    return "";
}
const isArea = (p: string) => isRegion(p) || p.startsWith(CONCERNS_FOLDER);
function sourceSection(page: NotebookPage): string[] {
    const lines = wordsOnly(page.markdown).map((l) => l.trim());
    const where = lines.find((l) => /^Source: /.test(l));
    const dates = lines.find((l) => /(^|· )(Published|File saved|Brought in|Happened|Said): /.test(l));
    const about = aboutOf(page);
    return [`### ${page.title}`, "", ...(about ? [about, ""] : []), ...(where ? [where, ""] : []), ...(dates ? [dates, ""] : [])];
}
type ContextEntry = {
    title: string;
    kind: "area" | "source";
    lines: string[];
    words: number;
};
function contextIndex(pages: readonly NotebookPage[]): Map<string, ContextEntry> {
    const out = new Map<string, ContextEntry>();
    for (const p of pages) {
        const kind = isArea(p.path) ? "area" : p.path.startsWith(SOURCES_FOLDER) ? "source" : null;
        if (!kind)
            continue;
        const a = aboutOf(p);
        const lines = kind === "area" ? [`### ${p.title}`, "", ...(a ? [a, ""] : [])] : sourceSection(p);
        out.set(p.path, { title: p.title, kind, lines, words: wordsIn(lines.join("\n")) });
    }
    return out;
}
function contextSections(paths: Iterable<string>, index: ReadonlyMap<string, ContextEntry>): string[][] {
    const linked = [...new Set(paths)].map((l) => index.get(l)).filter((e): e is ContextEntry => !!e).sort((a, b) => a.title.localeCompare(b.title));
    const areas = linked.filter((e) => e.kind === "area"), sources = linked.filter((e) => e.kind === "source");
    const out: string[][] = [];
    if (areas.length)
        out.push(["## The projects and areas they belong to", ""], ...areas.map((e) => e.lines));
    if (sources.length)
        out.push(["## Their sources", ""], ...sources.map((e) => e.lines));
    return out;
}
function readingSection(page: NotebookPage, heading: string, full: ReadonlyMap<string, string>): {
    text: string[];
    cites: string[];
    sides: [
        string[],
        string[]
    ];
} | null {
    const raw = page.markdown.split("\n");
    const at = raw.findIndex((l) => l.trim() === `## ${heading}`);
    if (at < 0)
        return null;
    const text: string[] = [], cites: string[] = [];
    const sides: [
        string[],
        string[]
    ] = [[], []];
    let side = -1;
    for (const l of raw.slice(at + 1)) {
        if (/^#{1,2} /.test(l))
            break;
        const w = wordsOnly(l)[0];
        if (heading === "Two sides" && /^- /.test(l)) {
            side++;
            continue;
        }
        const item = /^\s*- (.*)$/.exec(w);
        if (item) {
            if (/^…/.test(item[1]))
                continue;
            const line = citedLine(l, full);
            if (heading === "Two sides" && side >= 0 && side < 2)
                sides[side].push(line);
            else
                cites.push(line);
        }
        else if (w.trim())
            text.push(w.trim());
    }
    return { text, cites, sides };
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export function stretchOf(day: string, unit: StretchUnit): {
    from: string;
    to: string;
    label: string;
} {
    const d = new Date(`${day.slice(0, 10)}T12:00:00Z`);
    const iso = (x: Date) => x.toISOString().slice(0, 10);
    const y = d.getUTCFullYear(), m = d.getUTCMonth();
    if (unit === "week") {
        const from = new Date(d);
        from.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
        const to = new Date(from);
        to.setUTCDate(from.getUTCDate() + 6);
        return { from: iso(from), to: iso(to), label: `the week of ${from.getUTCDate()} ${MONTHS[from.getUTCMonth()]} ${from.getUTCFullYear()}` };
    }
    const first = unit === "month" ? m : m - (m % 3);
    const last = unit === "month" ? m : first + 2;
    const from = new Date(Date.UTC(y, first, 1)), to = new Date(Date.UTC(y, last + 1, 0));
    return { from: iso(from), to: iso(to), label: unit === "month" ? `${MONTHS[m]} ${y}` : `${MONTHS[first]} to ${MONTHS[last]} ${y}` };
}
export function journalDayOf(path: string): string | null {
    if (!path.startsWith(JOURNAL_FOLDER))
        return null;
    return /^(\d{4}-\d\d-\d\d)\.md$/.exec(path.split("/").pop() ?? "")?.[1] ?? null;
}
export function brainstormPaths(kind: WholeWorldBrainstorm, allPaths: readonly string[], stretch?: {
    day?: string;
    unit: StretchUnit;
}): string[] {
    const under = (prefix: string) => allPaths.filter((p) => p.startsWith(prefix) && visible(p));
    const index = [...allPaths.filter((p) => isRegion(p) && visible(p)), ...under(SOURCES_FOLDER)];
    if (kind === "ideas")
        return [...under(IDEAS_FOLDER), ...under(CONCERNS_FOLDER), ...index];
    if (kind === "threads")
        return [...under(IDEAS_FOLDER), ...under(CONCERNS_FOLDER), ...index, ...under(ATTENTION_FOLDER)];
    if (kind === "tensions")
        return [...index, ...under(ATTENTION_FOLDER)];
    const day = stretch?.day || newestJournalDay(allPaths);
    if (!day)
        return [];
    const r = stretchOf(day, stretch?.unit ?? "week");
    return allPaths.filter((p) => { const d = journalDayOf(p); return !!d && d >= r.from && d <= r.to; }).sort();
}
export function newestJournalDay(allPaths: readonly string[]): string | null {
    return allPaths.map(journalDayOf).filter((d): d is string => !!d).sort().pop() ?? null;
}
export function journalStretches(allPaths: readonly string[], unit: StretchUnit): Array<{
    day: string;
    label: string;
    days: number;
}> {
    const by = new Map<string, {
        day: string;
        label: string;
        days: number;
    }>();
    for (const d of allPaths.map(journalDayOf).filter((x): x is string => !!x)) {
        const r = stretchOf(d, unit);
        const e = by.get(r.from) ?? { day: r.from, label: r.label, days: 0 };
        e.days++;
        by.set(r.from, e);
    }
    return [...by.values()].sort((a, b) => b.day.localeCompare(a.day));
}
type Packable = string[] | {
    lines: string[];
    links: readonly string[];
};
function packed(title: string, head: (title: string, parts: number) => string[], sections: readonly Packable[], maxWords: number, context?: ReadonlyMap<string, ContextEntry>): Array<{
    name: string;
    text: string;
    words: number;
}> {
    const parts: Array<{
        secs: string[][];
        links: Set<string>;
    }> = [];
    let cur: string[][] = [], links = new Set<string>(), n = 0;
    for (const s of sections) {
        const lines = Array.isArray(s) ? s : s.lines;
        const own = Array.isArray(s) || !context ? [] : s.links.filter((l) => context.has(l));
        const w = wordsIn(lines.join("\n"));
        const added = (set: Set<string>) => own.filter((l) => !set.has(l)).reduce((k, l) => k + context!.get(l)!.words, 0);
        if (cur.length && n + w + added(links) > maxWords) {
            parts.push({ secs: cur, links });
            cur = [];
            links = new Set();
            n = 0;
        }
        n += w + added(links);
        for (const l of own)
            links.add(l);
        cur.push(lines);
    }
    if (cur.length)
        parts.push({ secs: cur, links });
    return parts.map(({ secs, links: ls }, i) => {
        const t = parts.length === 1 ? title : `${title}, part ${i + 1} of ${parts.length}`;
        const all = context ? [...secs, ...contextSections(ls, context)] : secs;
        const text = `${[...head(t, parts.length), ...all.flat()].join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
        return { name: notebookFileName(t), text, words: wordsIn(text) };
    });
}
const titleOnly = (title: string): string[] => [`# ${title}`, ""];
export const PATTERN_STATE = { open: "open", disagree: "may disagree" } as const;
function patternSection(p: NotebookPage, min: number): string[] | null {
    const fm = frontOf(p.markdown);
    const lines = wordsOnly(p.markdown);
    const sec = sectionsOf(lines);
    const cited = listItems(sec.get("Understandings")).filter((l) => l.includes(" — "));
    if (cited.length < min)
        return null;
    const intro: string[] = [];
    for (const l of lines) {
        if (/^## /.test(l))
            break;
        if (l.trim() && !/^# /.test(l))
            intro.push(l.trim());
    }
    const when = [fm.since && `since ${fm.since}`, fm.date && `newest ${fm.date}`].filter(Boolean).join(", ");
    const happening = sec.get("What's happening")?.filter((l) => l.trim()) ?? [];
    return [`## ${p.title}`, "", ...(when ? [`Dates: ${when}.`, ""] : []), ...intro, "", ...(happening.length ? [...happening, ""] : []), "### The lines it rests on", "", ...cited.map((c) => `- ${c}`), ""];
}
const newestFirst = (pages: readonly NotebookPage[]) => [...pages].sort((a, b) => (frontOf(b.markdown).date ?? "").localeCompare(frontOf(a.markdown).date ?? "") || a.title.localeCompare(b.title));
export function brainstormFiles(args: {
    kind: WholeWorldBrainstorm;
    world: string | null;
    pages: readonly NotebookPage[];
    stretch?: {
        day?: string;
        unit: StretchUnit;
    };
    maxWords?: number;
}): Array<{
    name: string;
    text: string;
    words: number;
}> {
    const max = args.maxWords ?? NOTEBOOKLM_MAX_WORDS;
    const base = (name: string) => (args.world ? `${args.world} — ${name}` : name);
    const ideas = () => args.pages.filter((p) => p.path.startsWith(IDEAS_FOLDER)).map(readIdeaPage).filter((i): i is IdeaRead => !!i).sort((a, b) => a.title.localeCompare(b.title));
    if (args.kind === "ideas") {
        const all = ideas();
        if (!all.length)
            return [];
        return packed(base(BRAINSTORM.ideas.name), titleOnly, all.map((i) => ({ lines: ideaBlock(i), links: i.links })), max, contextIndex(args.pages));
    }
    const full = understandingLines(args.pages.filter((p) => isRegion(p.path) || p.path.startsWith(SOURCES_FOLDER)));
    const regions = args.pages.filter((p) => isRegion(p.path)).sort((a, b) => levelOf(b.path) - levelOf(a.path) || a.title.localeCompare(b.title));
    if (args.kind === "threads") {
        const all = ideas();
        const stalled = all.filter((i) => i.step === "spark" || i.step === "hunch").sort((a, b) => lastAt(a).localeCompare(lastAt(b)));
        const waits = all.filter((i) => i.step === "outcome" && i.outcome === "waits").sort((a, b) => lastAt(a).localeCompare(lastAt(b)));
        const open = regions.map((p) => ({ p, s: readingSection(p, "What's still open", full) })).filter((x) => x.s && x.s.cites.length > 0);
        const openPatterns = newestFirst(args.pages.filter((p) => p.path.startsWith(ATTENTION_FOLDER) && frontOf(p.markdown).state === PATTERN_STATE.open))
            .map((p) => patternSection(p, 1)).filter((x): x is string[] => !!x).map((x) => x.map((l) => l.replace(/^(#{2,3}) /, "#$1 ")));
        const ideaThread = (i: IdeaRead) => [`### ${i.title}`, "", ...(i.about ? [i.about, ""] : []), `${i.step === "outcome" ? "Where it stands" : "Stopped at"}: ${i.reached || i.step}${lastAt(i) ? `, last seen ${lastAt(i)}` : ""}.${i.partOf ? ` Part of ${i.partOf}.` : ""}`, "", ...i.steps.flatMap((s) => stepBlock(s, "####"))];
        const sections: Packable[] = [];
        const thread = (i: IdeaRead) => ({ lines: ideaThread(i), links: i.links });
        if (stalled.length)
            sections.push(["## Ideas that stopped at a spark or a hunch", ""], ...stalled.map(thread));
        if (waits.length)
            sections.push(["## Ideas set to wait", ""], ...waits.map(thread));
        if (open.length)
            sections.push(["## Questions left open", ""], ...open.map(({ p, s }) => [`### ${p.title}`, "", ...aboutLine(p), ...s!.text, "", ...s!.cites.map((c) => `- ${c}`), ""]));
        if (openPatterns.length)
            sections.push(["## Patterns still open", ""], ...openPatterns);
        if (!sections.length)
            return [];
        return packed(base(BRAINSTORM.threads.name), titleOnly, sections, max, contextIndex(args.pages));
    }
    if (args.kind === "tensions") {
        const sections: string[][] = [];
        for (const p of regions) {
            const s = readingSection(p, "Two sides", full);
            if (!s || !s.sides[0].length || !s.sides[1].length)
                continue;
            sections.push([`## ${p.title}`, "", ...aboutLine(p), ...s.text, "", "### One side", "", ...s.sides[0].map((c) => `- ${c}`), "", "### The other side", "", ...s.sides[1].map((c) => `- ${c}`), ""]);
        }
        const pulls = (p: NotebookPage) => tagsOf(p.markdown).includes("conflict") || frontOf(p.markdown).state === PATTERN_STATE.disagree;
        for (const p of newestFirst(args.pages.filter((x) => x.path.startsWith(ATTENTION_FOLDER) && pulls(x)))) {
            const sec = patternSection(p, 2);
            if (sec)
                sections.push(sec);
        }
        if (!sections.length)
            return [];
        return packed(base(BRAINSTORM.tensions.name), titleOnly, sections, max);
    }
    const days = args.pages.map((p) => ({ p, day: journalDayOf(p.path) })).filter((x): x is {
        p: NotebookPage;
        day: string;
    } => !!x.day).sort((a, b) => a.day.localeCompare(b.day));
    if (!days.length)
        return [];
    const r = stretchOf(args.stretch?.day || days[days.length - 1].day, args.stretch?.unit ?? "week");
    const inside = days.filter((d) => d.day >= r.from && d.day <= r.to);
    if (!inside.length)
        return [];
    const dayBlock = ({ p, day }: {
        p: NotebookPage;
        day: string;
    }) => {
        const body = p.markdown.replace(/^(---\n[\s\S]*?\n---\n)?\s*# .+\n/, "$1").split("\n").filter((l) => !/^>/.test(l)).join("\n");
        return [`## ${day}`, "", plainPage(body, 1), ""];
    };
    return packed(base(`Journal, ${r.label}`), titleOnly, inside.map(dayBlock), max);
}
export function pageBrainstormKind(path: string): "area" | "person" | "source" | null {
    if (isRegion(path))
        return "area";
    if (NAMES_FOLDERS.some((f) => path.startsWith(f)))
        return "person";
    if (path.startsWith(SOURCES_FOLDER) || path.startsWith(PLACES_FOLDER))
        return "source";
    return null;
}
export function meetFile(args: {
    world: string | null;
    a: {
        title: string;
        pages: readonly NotebookPage[];
    };
    b: {
        title: string;
        pages: readonly NotebookPage[];
    };
}): {
    name: string;
    text: string;
    words: number;
} {
    const shared = (pages: readonly NotebookPage[]) => {
        const own = new Map<string, string>(), linkedTo = new Map<string, string>(), sources = new Map<string, string>(), names = new Map<string, string>();
        for (const p of pages)
            for (const raw of p.markdown.split("\n")) {
                const mine = /\s\^([\w-]+)\s*$/.exec(raw)?.[1];
                const linked = [...raw.matchAll(/\[\[[^\]|#]*#\^([\w-]+)[^\]]*\]\]/g)].map((m) => m[1]);
                const words = /^\s*- /.test(raw) ? wordsOnly(raw)[0].replace(/^\s*- /, "").trim() : null;
                if (words && mine && !own.has(mine))
                    own.set(mine, words);
                if (words)
                    for (const id of linked)
                        if (!linkedTo.has(id))
                            linkedTo.set(id, words);
                for (const m of raw.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g)) {
                    const target = m[1].trim();
                    const label = (m[2] ?? target.split("/").pop() ?? target).trim();
                    if (target.startsWith(SOURCES_FOLDER.slice(0, -1)))
                        sources.set(target, label);
                    else if (NAMES_FOLDERS.some((f) => target.startsWith(f.slice(0, -1))))
                        names.set(target, label);
                }
            }
        return { own, linkedTo, sources, names };
    };
    const A = shared(args.a.pages), B = shared(args.b.pages);
    const ids = (x: typeof A) => new Set([...x.own.keys(), ...x.linkedTo.keys()]);
    const inB = ids(B);
    const both = [...ids(A)].filter((id) => inB.has(id)).map((id) => A.own.get(id) ?? B.own.get(id) ?? A.linkedTo.get(id)!);
    const sources = [...A.sources.keys()].filter((k) => B.sources.has(k)).map((k) => A.sources.get(k)!);
    const names = [...A.names.keys()].filter((k) => B.names.has(k)).map((k) => A.names.get(k)!);
    const subject = `${args.a.title} and ${args.b.title}`;
    const title = args.world ? `${args.world} — where ${subject} meet` : `Where ${subject} meet`;
    const L = titleOnly(title);
    L.push("## Where they meet", "");
    if (!both.length && !sources.length && !names.length)
        L.push("They share no understanding, source or person yet.", "");
    if (both.length)
        L.push("### Understood in both", "", ...[...new Set(both)].map((l) => `- ${l}`), "");
    if (sources.length)
        L.push("### Sources both draw on", "", ...[...new Set(sources)].sort().map((s) => `- ${s}`), "");
    if (names.length)
        L.push("### People, places and things in both", "", ...[...new Set(names)].sort().map((s) => `- ${s}`), "");
    for (const side of [args.a, args.b]) {
        L.push(`## ${side.title}`, "");
        for (const p of side.pages)
            L.push(`### ${p.title}`, "", plainPage(withoutOwnTitle(p.markdown, p.title), 2), "");
    }
    const text = `${L.join("\n").replace(/\n{3,}/g, "\n\n").trim()}\n`;
    return { name: notebookFileName(title), text, words: wordsIn(text) };
}
