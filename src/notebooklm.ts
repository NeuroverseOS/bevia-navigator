const LEVELS: ReadonlyArray<[
    string,
    number
]> = [
    ["Bevia/World/Worldviews/", 3],
    ["Bevia/World/Continents/", 2],
    ["Bevia/World/Territories/", 1],
];
const levelOf = (path: string): number => LEVELS.find(([p]) => path.startsWith(p))?.[1] ?? 4;
export function pagesUnder(start: string, linksOf: (path: string) => readonly string[]): string[] {
    const out: string[] = [];
    const seen = new Set<string>();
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
    const body = args.pages.map((p) => `## ${p.title}\n\n${plainPage(p.markdown, 1)}`);
    return `${head}\n\n${body.join("\n\n")}\n`;
}
export function notebookFileName(title: string): string {
    const clean = title.replace(/[\\/:*?"<>|#^[\]]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
    return `${clean || "Bevia"} — for NotebookLM.md`;
}
export const NOTEBOOKLM_FOLDER = "For NotebookLM";
