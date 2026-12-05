export const ATTRIBUTION_KEY = "bevia_attribution";
export const ATTRIBUTION_PARTS: ReadonlyArray<{
    cls: string;
    hover: string;
}> = [
    { cls: "bevia-attr-you", hover: "Yours" },
    { cls: "bevia-attr-ai", hover: "Yours, with an AI" },
    { cls: "bevia-attr-others", hover: "Others named in your sources" },
    { cls: "bevia-attr-unknown", hover: "Not recorded" },
];
export function attributionCountsFrom(frontmatter: unknown): [
    number,
    number,
    number,
    number
] | null {
    const v = frontmatter && typeof frontmatter === "object" ? (frontmatter as Record<string, unknown>)[ATTRIBUTION_KEY] : undefined;
    if (!Array.isArray(v) || v.length !== 4)
        return null;
    const n = v.map((x) => (typeof x === "number" ? x : typeof x === "string" && /^\d+$/.test(x.trim()) ? Number(x) : NaN));
    if (n.some((x) => !Number.isFinite(x) || x < 0))
        return null;
    return n.reduce((a, b) => a + b, 0) > 0 ? (n as [
        number,
        number,
        number,
        number
    ]) : null;
}
export function attributionShares(counts: readonly number[]): number[] {
    const total = counts.reduce((a, b) => a + b, 0);
    if (total <= 0)
        return counts.map(() => 0);
    const raw = counts.map((c) => (c > 0 ? Math.max((c / total) * 100, 1.5) : 0));
    const sum = raw.reduce((a, b) => a + b, 0);
    return raw.map((x) => Math.round((x / sum) * 1000) / 10);
}
