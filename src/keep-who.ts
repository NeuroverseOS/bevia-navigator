export type KeepWho = "me" | "me_and_ai" | "someone_else";
export const KEEP_WHO: ReadonlyArray<{
    who: KeepWho;
    label: string;
}> = [
    { who: "me", label: "Me" },
    { who: "me_and_ai", label: "Me and AI" },
];
export const KEEP_NAME_PLACEHOLDER = "Someone else: their name";
export function keepTurnFor(who: KeepWho, name?: string): {
    speaker: string;
    declared_role: string;
} {
    if (who === "me_and_ai")
        return { speaker: "assistant", declared_role: "assistant" };
    if (who === "someone_else") {
        const n = (name ?? "").trim();
        return n ? { speaker: n, declared_role: "author" } : { speaker: "Someone else", declared_role: "other" };
    }
    return { speaker: "user", declared_role: "user" };
}
