export const CLOSED_LINE = "Bevia is closed. Open Bevia, then ask again.";
export const CLOSED_PHONE_LINE = "Bevia Chat only works on the computer where Bevia is running, not on a phone or tablet. Your World's notes still open here.";
export const CLOSED_ELSEWHERE_LINE = "Bevia isn't running on this computer, or this vault's World lives on another one. Bevia Chat only works where Bevia is open. Your World's notes still open here.";
export function closedLineFor(place: {
    desktop: boolean;
    worldHere: boolean | null;
}): string {
    if (!place.desktop)
        return CLOSED_PHONE_LINE;
    return place.worldHere === false ? CLOSED_ELSEWHERE_LINE : CLOSED_LINE;
}
export const NO_ANSWER_LINE = "Bevia couldn't answer that just now. Try again in a moment.";
export const NOT_READY_LINE = "Bevia is still reading this World. Ask again once its first map is drawn.";
export function mcpCall(id: number, tool: string, args: Record<string, unknown>): Record<string, unknown> {
    return { jsonrpc: "2.0", id, method: "tools/call", params: { name: tool, arguments: args } };
}
export type ToolOutcome = {
    kind: "ok";
    payload: Record<string, unknown>;
} | {
    kind: "refused";
    reason: string;
} | {
    kind: "unknown_tool";
} | {
    kind: "transport";
    reason: string;
};
function unwrapToolText(text: string): unknown {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    const raw = (fenced ? fenced[1] : text).trim();
    try {
        return JSON.parse(raw);
    }
    catch {
        return null;
    }
}
export function classify(rpc: unknown): ToolOutcome {
    if (!rpc || typeof rpc !== "object")
        return { kind: "transport", reason: "Bevia sent no reply" };
    const r = rpc as Record<string, unknown>;
    if (r.error && typeof r.error === "object") {
        const e = r.error as {
            message?: string;
        };
        return { kind: "transport", reason: e.message ?? "Bevia turned the request down" };
    }
    const result = r.result as Record<string, unknown> | undefined;
    if (!result)
        return { kind: "transport", reason: "Bevia's reply was empty" };
    const content = Array.isArray(result.content) ? (result.content as Array<{
        type?: string;
        text?: string;
    }>) : [];
    const text = content.find((c) => c?.type === "text" && typeof c.text === "string")?.text ?? "";
    if (result.isError === true) {
        if (/^Unknown tool:/i.test(text))
            return { kind: "unknown_tool" };
        return { kind: "refused", reason: text || "Bevia turned the request down without a reason" };
    }
    const structured = result.structuredContent && typeof result.structuredContent === "object" && !Array.isArray(result.structuredContent)
        ? { text, ...(result.structuredContent as Record<string, unknown>) }
        : null;
    const payload = structured ?? unwrapToolText(text);
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return { kind: "transport", reason: "Bevia's reply could not be read" };
    }
    return { kind: "ok", payload: payload as Record<string, unknown> };
}
export function reasonOf(text: string): string {
    if (/^not available yet:/i.test(text.trim()))
        return NOT_READY_LINE;
    try {
        const p = JSON.parse(text) as {
            refused?: unknown;
            allowance_refusal?: unknown;
            error?: unknown;
        };
        for (const v of [p.allowance_refusal, p.refused, p.error])
            if (typeof v === "string" && v.trim())
                return v;
    }
    catch { /* ignored */ }
    return text;
}
function stringsOf(v: unknown): string[] {
    if (!Array.isArray(v))
        return [];
    return v
        .map((x) => (typeof x === "string" ? x : typeof (x as {
        text?: unknown;
    })?.text === "string" ? (x as {
        text: string;
    }).text : ""))
        .map((x) => x.trim())
        .filter(Boolean);
}
export interface AskOption {
    label: string;
    value: unknown;
}
export type AskReply = {
    kind: "answer";
    text: string;
    sources?: string[];
    general: string[];
    reasoning: string[];
    cited: string[];
    considered: number;
    labels: Record<string, string>;
    askBack: string | null;
    gaps: string[];
    model?: string;
    pages?: Array<{
        name: string;
        path: string;
    }>;
} | {
    kind: "clarify";
    question: string;
    id: string;
    options: AskOption[];
    attemptsUsed: number;
    multiple: boolean;
} | {
    kind: "unavailable";
    reason: string;
};
export interface ChatTurn {
    speaker: "person" | "bevia";
    text: string;
}
function citedOf(p: Record<string, unknown>): {
    cited: string[];
    considered: number;
    labels: Record<string, string>;
} {
    const all = Array.isArray(p.citations) ? (p.citations as Array<{
        id?: unknown;
        index?: unknown;
        text?: unknown;
    }>) : [];
    const used = new Set(((p.answer_prose as {
        sentences?: Array<{
            rows?: unknown;
        }>;
    } | undefined)?.sentences ?? [])
        .flatMap((s): unknown[] => (Array.isArray(s.rows) ? (s.rows as unknown[]) : []))
        .map(Number));
    const usedOnes = all.filter((c) => used.has(Number(c.index)));
    const cited = [...new Set(usedOnes.map((c) => (typeof c.id === "string" ? c.id : null)).filter((x): x is string => !!x))];
    const labels: Record<string, string> = {};
    for (const c of usedOnes) {
        if (typeof c.id === "string" && typeof c.text === "string" && c.text.trim())
            labels[c.id] = c.text.replace(/\s*\(dated [^)]*\)\s*$/, "").trim();
    }
    return { cited, considered: Math.max(0, all.length - cited.length), labels };
}
export function askReplyOf(rpc: unknown): AskReply {
    const out = classify(rpc);
    if (out.kind === "unknown_tool")
        return { kind: "unavailable", reason: "This Bevia app doesn't have Ask yet — update the app." };
    if (out.kind !== "ok")
        return { kind: "unavailable", reason: reasonOf(out.reason) };
    const p = out.payload;
    const refusal = p.ai_refusal as {
        line?: unknown;
    } | undefined;
    if (refusal && typeof refusal.line === "string" && refusal.line.trim())
        return { kind: "unavailable", reason: refusal.line.trim() };
    const cl = p.clarification as Record<string, unknown> | undefined;
    if (p.posture === "clarify" && cl && typeof cl === "object") {
        const choices = Array.isArray(cl.choices) ? (cl.choices as Array<{
            label?: unknown;
            value?: unknown;
        }>) : [];
        const ctx = (p.clarification_context ?? {}) as {
            attempts_used?: unknown;
        };
        return {
            kind: "clarify",
            question: typeof cl.question === "string" ? cl.question : "",
            id: typeof cl.id === "string" ? cl.id : "",
            options: choices.filter((c) => typeof c.label === "string").map((c) => ({ label: c.label as string, value: c.value })),
            attemptsUsed: typeof ctx.attempts_used === "number" ? ctx.attempts_used : 1,
            multiple: cl.multiple === true,
        };
    }
    const plain = typeof p.answer_plain === "string" ? p.answer_plain.trim() : "";
    const md = typeof p.answer_md === "string" ? p.answer_md.trim() : "";
    const ov = p.world_overview as {
        worldviews?: Array<{
            name?: unknown;
            page?: unknown;
        }>;
        made_of?: unknown;
    } | undefined;
    const madeOf = ov ? stringsOf(ov.made_of) : [];
    const pages = ov && Array.isArray(ov.worldviews) ? ov.worldviews.filter((w) => typeof w.name === "string" && typeof w.page === "string").map((w) => ({ name: w.name as string, path: (w.page as string).replace(/\.md$/, "") })) : [];
    const general = stringsOf(p.general_said).length > 0 ? stringsOf(p.general_said) : stringsOf((p.answer_prose as {
        general?: unknown;
    } | undefined)?.general);
    const askBack = typeof p.ask_back === "string" && p.ask_back.trim() ? p.ask_back.trim() : null;
    const proseLines = stringsOf((p.answer_prose as {
        sentences?: unknown;
    } | undefined)?.sentences);
    const reasoning = stringsOf(p.reasoning_said).length > 0 ? stringsOf(p.reasoning_said) : stringsOf((p.answer_prose as {
        reasoning?: unknown;
    } | undefined)?.reasoning);
    const prose = proseLines.length > 0 ? [proseLines.join(" "), reasoning.join(" "), general.join(" ")].filter(Boolean).join("\n\n") : "";
    const narrated = (p.narration as {
        ok?: unknown;
    } | undefined)?.ok === true && plain ? plain : "";
    const sourcesSaid = stringsOf(p.sources_said);
    return {
        kind: "answer",
        text: [narrated || prose || plain || md, madeOf.length > 0 ? `What your World is made of:\n${madeOf.map((x) => `- ${x}`).join("\n")}` : ""].filter(Boolean).join("\n\n"),
        general: narrated ? [] : general,
        reasoning: narrated ? [] : reasoning,
        ...(narrated && sourcesSaid.length ? { sources: sourcesSaid } : {}),
        ...citedOf(p),
        askBack,
        gaps: stringsOf(p.honest_gaps),
        ...(pages.length > 0 ? { pages } : {}),
        ...(typeof p.writer_model === "string" && p.writer_model.trim() ? { model: p.writer_model.trim() } : {}),
    };
}
export type CoachReply = {
    kind: "reply";
    say: string | null;
    question: string;
    options: string[];
    evidence: Array<{
        matterId: string;
        label: string;
    }>;
    model?: string;
} | {
    kind: "unavailable";
    reason: string;
};
export function coachReplyOf(rpc: unknown): CoachReply {
    const out = classify(rpc);
    if (out.kind === "unknown_tool")
        return { kind: "unavailable", reason: "This Bevia app doesn't have Coach yet — update the app." };
    if (out.kind !== "ok")
        return { kind: "unavailable", reason: reasonOf(out.reason) };
    const c = out.payload.coach as Record<string, unknown> | undefined;
    const said = (v: unknown) => typeof v === "string" && v.trim().length > 0;
    if (!c || !(said(c.question) || said(c.say) || (Array.isArray(c.options) && (c.options as unknown[]).some(said))))
        return { kind: "unavailable", reason: "Coach's reply was empty." };
    const ev = Array.isArray(c.evidence) ? (c.evidence as Array<Record<string, unknown>>) : [];
    const model = out.payload.model;
    return {
        kind: "reply",
        ...(typeof model === "string" && model.trim() ? { model: model.trim() } : {}),
        say: typeof c.say === "string" && c.say.trim() ? c.say.trim() : null,
        question: typeof c.question === "string" ? c.question.trim() : "",
        options: Array.isArray(c.options) ? (c.options as unknown[]).filter((o): o is string => typeof o === "string" && o.trim().length > 0) : [],
        evidence: ev
            .filter((e) => typeof e.matter_id === "string" && e.matter_id)
            .map((e) => ({ matterId: e.matter_id as string, label: typeof e.label === "string" && e.label ? e.label : typeof e.text === "string" ? e.text : "" })),
    };
}
export function coachWords(r: Extract<CoachReply, {
    kind: "reply";
}>): string {
    return [r.say, r.question, ...r.options.map((o) => `- ${o}`)].filter(Boolean).join("\n");
}
export interface SourcedItem {
    said: string;
    source: string | null;
    date: string | null;
    saidBy?: string | null;
    speakerGroup?: string | null;
    basis?: string | null;
}
export function whoseWords(it: Pick<SourcedItem, "saidBy" | "speakerGroup" | "basis">): string | null {
    const folder = it.basis === "folder_default";
    switch (it.speakerGroup) {
        case "her": return "your words";
        case "her_with_ai": return "you with an AI";
        case "her_folder": return "from your files";
        case "her_story": return folder ? "a story in your files" : "your story";
        case "ai": return "an AI's reply";
        case "others": {
            if (it.basis !== "recorded_speaker" || !it.saidBy)
                return null;
            const names = it.saidBy.split(", ").map((n) => n.replace(/\s*\([^)]*\)\s*$/, "").trim()).filter(Boolean);
            return names.length > 0 ? [...new Set(names)].join(", ") : null;
        }
        default: return null;
    }
}
export type CheckReply = {
    kind: "check";
    related: SourcedItem[];
    disagreements: Array<{
        a: SourcedItem;
        b: SourcedItem;
        why: string | null;
    }>;
    supports: SourcedItem[];
    pushesBack: SourcedItem[];
    gaps: string[];
    note: string | null;
} | {
    kind: "unavailable";
    reason: string;
};
function itemsOf(v: unknown): SourcedItem[] {
    if (!Array.isArray(v))
        return [];
    return (v as Array<Record<string, unknown>>)
        .filter((x) => x && typeof x.said === "string" && (x.said).trim())
        .map((x) => ({
        said: (x.said as string).trim(),
        source: typeof x.source === "string" && x.source.trim() ? x.source.trim() : null,
        date: typeof x.own_date === "string" && x.own_date.trim() ? x.own_date.trim() : typeof x.date === "string" && x.date.trim() ? x.date.trim() : null,
        saidBy: typeof x.said_by === "string" && x.said_by.trim() ? x.said_by.trim() : null,
        speakerGroup: typeof x.speaker_group === "string" && x.speaker_group ? x.speaker_group : null,
        basis: typeof x.basis === "string" && x.basis ? x.basis : null,
    }));
}
function disagreementsOf(v: unknown): Array<{
    a: SourcedItem;
    b: SourcedItem;
    why: string | null;
}> {
    if (!Array.isArray(v))
        return [];
    const out: Array<{
        a: SourcedItem;
        b: SourcedItem;
        why: string | null;
    }> = [];
    for (const d of v as Array<Record<string, unknown>>) {
        const ends = itemsOf(d?.between);
        if (ends.length !== 2)
            continue;
        out.push({ a: ends[0], b: ends[1], why: typeof d.why === "string" && d.why.trim() ? d.why.trim() : null });
    }
    return out;
}
export function checkReplyOf(rpc: unknown): CheckReply {
    const out = classify(rpc);
    if (out.kind === "unknown_tool")
        return { kind: "unavailable", reason: "This Bevia app doesn't have Check yet — update the app." };
    if (out.kind !== "ok")
        return { kind: "unavailable", reason: reasonOf(out.reason) };
    const p = out.payload;
    const nothing = (p.nothing_on_it ?? {}) as {
        gaps?: unknown;
        note?: unknown;
    };
    return {
        kind: "check",
        related: itemsOf(p.related),
        disagreements: disagreementsOf(p.recorded_disagreements),
        supports: itemsOf(p.supports),
        pushesBack: itemsOf(p.pushes_back),
        gaps: stringsOf(nothing.gaps),
        note: typeof nothing.note === "string" && nothing.note.trim() ? nothing.note.trim() : null,
    };
}
export type KeepReply = {
    kind: "kept";
    kept: number;
    skipped: number;
} | {
    kind: "unavailable";
    reason: string;
};
export function keepReplyOf(rpc: unknown): KeepReply {
    const out = classify(rpc);
    if (out.kind === "unknown_tool")
        return { kind: "unavailable", reason: "This Bevia app doesn't have Keep yet — update the app." };
    if (out.kind !== "ok")
        return { kind: "unavailable", reason: reasonOf(out.reason) };
    const p = out.payload;
    const n = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    return { kind: "kept", kept: n(p.kept ?? p.remembered), skipped: n(p.skipped) };
}
export function keepLine(r: Extract<KeepReply, {
    kind: "kept";
}>): string {
    if (r.kept > 0)
        return "Kept in your World.";
    if (r.skipped > 0)
        return "Already kept in your World.";
    return "Nothing was kept.";
}
export type StatusReply = {
    kind: "open";
    world: string | null;
    waiting: number | null;
} | {
    kind: "unavailable";
    reason: string;
};
export function statusReplyOf(rpc: unknown): StatusReply {
    const out = classify(rpc);
    if (out.kind === "unknown_tool")
        return { kind: "open", world: null, waiting: null };
    if (out.kind !== "ok")
        return { kind: "unavailable", reason: reasonOf(out.reason) };
    const p = out.payload;
    const turnsWaiting: unknown = (p.reading as {
        turns_waiting?: unknown;
    } | null | undefined)?.turns_waiting;
    return {
        kind: "open",
        world: typeof p.world === "string" && p.world.trim() ? p.world.trim() : null,
        waiting: typeof turnsWaiting === "number" ? turnsWaiting : null,
    };
}
export function statusLine(s: StatusReply): string {
    if (s.kind !== "open")
        return s.reason;
    return [
        "Bevia is open",
        s.world,
        s.waiting !== null && s.waiting > 0 ? `${s.waiting} waiting to be read` : null,
    ].filter(Boolean).join(" · ");
}
export function noteForSource(source: string | null, notes: ReadonlyArray<{
    path: string;
    name: string;
}>): string | null {
    const s = (source ?? "").trim();
    if (!s)
        return null;
    const hits = notes.filter((n) => !n.path.startsWith("Bevia/") && (n.name === s || n.name === `${s}.md`));
    return hits.length === 1 ? hits[0].path : null;
}
export function sourceAndDate(it: SourcedItem): string {
    return [it.source, it.date ? it.date.slice(0, 10) : null].filter(Boolean).join(", ");
}
