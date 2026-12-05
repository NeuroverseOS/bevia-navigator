export const BEVIA_ROOT = "Bevia/";
export const HER_WORKSPACE = "Bevia/5 Workspace/";
export const LOCKED_LINE = "Bevia wrote this note. Your own notes go in 5 Workspace.";
export function isLockedNote(path: string, frontmatter: Record<string, unknown> | null | undefined): boolean {
    if (!path.toLowerCase().endsWith(".md"))
        return false;
    if (!path.startsWith(BEVIA_ROOT) || path.startsWith(HER_WORKSPACE))
        return false;
    return !!frontmatter && frontmatter["bevia_managed"] === true;
}
export function isBeviaCopy(path: string): boolean {
    return /\(Bevia copy\)\.md$/i.test(path);
}
export async function understandingAnchor(id: string): Promise<string> {
    const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id)));
    return `u-${[...bytes.slice(0, 5)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
export const STILL_READING_LINE = "Obsidian is still reading your vault. The graphs will work when it finishes.";
export const READING_BURST = { notes: 40, withinMs: 3000, startupMs: 15000 } as const;
export function stillReading(s: {
    resolvedOnce: boolean;
    layoutReadyAt: number | null;
    changedAt: readonly number[];
    now: number;
}): boolean {
    const recent = s.changedAt.filter((t) => s.now - t <= READING_BURST.withinMs).length;
    if (recent >= READING_BURST.notes)
        return true;
    if (s.resolvedOnce)
        return false;
    return s.layoutReadyAt === null || s.now - s.layoutReadyAt < READING_BURST.startupMs;
}
