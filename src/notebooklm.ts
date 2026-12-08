const LEVELS: ReadonlyArray<[
    string,
    number
]> = [
    ["Bevia/World/Worldviews/", 3],
    ["Bevia/World/Continents/", 2],
    ["Bevia/World/Territories/", 1],
];
const SOURCES_FOLDER = "Bevia/World/Sources/";
export const PLACES_FOLDER = "Bevia/World/Where it came from/";
const levelOf = (path: string): number => LEVELS.find(([p]) => path.startsWith(p))?.[1] ?? 4;
export function pagesUnder(start: string, linksOf: (path: string) => readonly string[], seen: Set<string> = new Set()): string[] {
    if (start.startsWith(SOURCES_FOLDER))
        return [start];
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
    world: string | null;
    madeOn: string;
    pages: ReadonlyArray<{
        title: string;
        markdown: string;
    }>;
}): string {
    const from = args.world ? `the Bevia World "${args.world}"` : "a Bevia World";
    const head = [
        `# ${args.title}`,
        "",
        `From ${from}, made ${args.madeOn}. Each understanding says who it comes from, the source and its date.`,
        "Add this file to a notebook in NotebookLM as a source.",
    ].join("\n");
    const body = args.pages.map((p) => `## ${p.title}\n\n${plainPage(withoutOwnTitle(p.markdown, p.title), 1)}`);
    return `${head}\n\n${body.join("\n\n")}\n`;
}
function withoutOwnTitle(markdown: string, title: string): string {
    return markdown.replace(/^(---\n[\s\S]*?\n---\n)?\s*# (.+)\n/, (m, fm: string | undefined, h: string) => h.trim() === title.trim() ? (fm ?? "") : m);
}
export const NOTEBOOKLM_MAX_WORDS = 450000;
const wordsIn = (s: string): number => s.split(/\s+/).filter(Boolean).length;
export function wholeWorldFiles(args: {
    world: string | null;
    madeOn: string;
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
        let text = notebookFile({ title, world: args.world, madeOn: args.madeOn, pages });
        if (parts.length > 1) {
            text = text.replace("Add this file to a notebook", `The World is too big for one NotebookLM source, so it comes in ${parts.length} parts; add them all to the same notebook to have the whole World. Add this file to a notebook`);
        }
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
