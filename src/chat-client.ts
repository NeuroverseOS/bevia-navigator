import { BeviaApiError } from "./errors";
import { postLocalMcp } from "./local";
import { closedLineFor, NO_ANSWER_LINE, askReplyOf, checkReplyOf, classify, coachReplyOf, coachWords, keepReplyOf, statusReplyOf, type AskReply, type ChatTurn, type CheckReply, type CoachReply, type KeepReply, type StatusReply, } from "./mcp-replies";
export { coachWords };
export type { AskReply, ChatTurn, CheckReply, CoachReply, KeepReply, StatusReply };
export const ASK_CHAT_PLATFORM = "bevia_ask";
export const COACH_CHAT_PLATFORM = "bevia_coach";
export const KEEP_PLATFORM = "obsidian";
export const askChatThread = (chatId: string): string => `ask-chat:${chatId}`;
export const coachChatThread = (chatId: string): string => `coach-chat:${chatId}`;
export { KEEP_NAME_PLACEHOLDER, KEEP_WHO, keepTurnFor, type KeepWho } from "./keep-who";
import { keepTurnFor, type KeepWho } from "./keep-who";
export const keepThread = (id: string): string => `obsidian-keep:${id}`;
let rpcId = 1;
const nextId = (): number => rpcId++;
let chatPlace: {
    desktop: boolean;
    worldHere: boolean | null;
} = { desktop: true, worldHere: null };
export function setChatPlace(place: {
    desktop: boolean;
    worldHere: boolean | null;
}): void { chatPlace = place; }
function unreachedReason(e: unknown): string {
    if (e instanceof BeviaApiError)
        return e.status >= 500 || e.status === 404 ? NO_ANSWER_LINE : e.message;
    return closedLineFor(chatPlace);
}
export type CaptureState = "saving" | "saved" | "failed";
async function capture(platform: string, threadId: string, turn: Record<string, unknown>): Promise<boolean> {
    try {
        const rpc = await postLocalMcp(nextId(), "bevia_keep", { source_platform: platform, thread_id: threadId, conversation: [turn] });
        return classify(rpc).kind === "ok";
    }
    catch {
        return false;
    }
}
export function captureHers(platform: string, threadId: string, text: string, at: string): Promise<boolean> {
    return capture(platform, threadId, { speaker: "user", declared_role: "user", text, emitted_at: at });
}
export function captureAssistant(platform: string, threadId: string, speaker: string, text: string, at: string, model?: string): Promise<boolean> {
    return capture(platform, threadId, { speaker, declared_role: "assistant", text, emitted_at: at, ...(model ? { model } : {}) });
}
export async function keepNote(id: string, text: string, who: KeepWho = "me", name?: string): Promise<KeepReply> {
    try {
        const rpc = await postLocalMcp(nextId(), "bevia_keep", {
            source_platform: KEEP_PLATFORM,
            thread_id: keepThread(id),
            conversation: [{ ...keepTurnFor(who, name), text, emitted_at: new Date().toISOString() }],
        });
        return keepReplyOf(rpc);
    }
    catch (e) {
        return { kind: "unavailable", reason: unreachedReason(e) };
    }
}
export async function beviaStatus(): Promise<StatusReply> {
    try {
        return statusReplyOf(await postLocalMcp(nextId(), "bevia_status", {}));
    }
    catch (e) {
        return { kind: "unavailable", reason: unreachedReason(e) };
    }
}
export async function checkClaim(claim: string): Promise<CheckReply> {
    try {
        return checkReplyOf(await postLocalMcp(nextId(), "bevia_check", { claim }));
    }
    catch (e) {
        return { kind: "unavailable", reason: unreachedReason(e) };
    }
}
export async function askTurn(args: {
    chatId: string;
    question: string;
    history: ChatTurn[];
    clarification?: {
        answers: string;
        chosen: unknown;
        attempts_used: number;
    } | null;
    said?: string;
    lookingAt?: {
        title: string;
        excerpt: string;
        ref?: {
            kind: string;
            id: string;
        } | null;
        view?: boolean;
        anchors?: string[];
    } | null;
    earlierCited?: string[];
    onCapture?: (state: CaptureState) => void;
}): Promise<AskReply> {
    const thread = askChatThread(args.chatId);
    const hers = args.said?.trim() || (!args.clarification ? args.question.trim() : "");
    const keep = hers.length > 0;
    if (keep) {
        args.onCapture?.("saving");
        const at = new Date().toISOString();
        void captureHers(ASK_CHAT_PLATFORM, thread, hers, at).then((ok) => args.onCapture?.(ok ? "saved" : "failed"));
    }
    let rpc: unknown;
    try {
        rpc = await postLocalMcp(nextId(), "bevia_ask", {
            question: args.question,
            mode: "narrated",
            conversation_id: thread,
            ...((args.history.length || args.lookingAt) ? { conversation: { turns: [
                        ...args.history.map((t, i) => ({ id: `${t.speaker[0]}${i}`, speaker: t.speaker, text: t.text })),
                        ...(args.lookingAt ? [{ id: "looking-at", speaker: "bevia" as const, text: lookingAtLine(args.lookingAt) }] : []),
                    ] } } : {}),
            ...(args.clarification ? { clarification_response: args.clarification } : {}),
            ...(args.lookingAt?.anchors?.length ? { looking_at: { anchors: args.lookingAt.anchors } } : {}),
            ...(args.earlierCited?.length ? { earlier_cited: { anchors: args.earlierCited } } : {}),
        });
    }
    catch (e) {
        return { kind: "unavailable", reason: unreachedReason(e) };
    }
    const reply = askReplyOf(rpc);
    if (keep && reply.kind === "answer") {
        const bevias = [...reply.general, ...reply.reasoning, ...(reply.askBack ? [reply.askBack] : [])];
        if (bevias.length > 0)
            void captureAssistant(ASK_CHAT_PLATFORM, thread, "Bevia", bevias.join(" "), new Date().toISOString(), reply.model);
    }
    return reply;
}
export function lookingAtLine(n: {
    title: string;
    excerpt: string;
    ref?: {
        kind: string;
        id: string;
    } | null;
    view?: boolean;
}): string {
    if (n.view) {
        const shows = n.excerpt.replace(/\s+/g, " ").trim().slice(0, LOOKING_AT_VIEW_EXCERPT);
        return `The person is looking at ${n.title} in their notebook${shows ? `, which shows: ${shows}` : ""}. When they say "this", "these" or "here", they mean what that view shows. Use it as a starting point and look across their whole World.`;
    }
    const excerpt = n.excerpt.replace(/\s+/g, " ").trim().slice(0, LOOKING_AT_EXCERPT);
    const what = n.ref ? ` (Bevia ${n.ref.kind === "world" ? "World summary" : `${n.ref.kind} ${n.ref.id}`})` : "";
    return `The person is looking at the note "${n.title}"${what}${excerpt ? `, which begins: ${excerpt}` : ""}. When they say "this" or "here", they mean that note. Use it as a starting point and look across their whole World.`;
}
export const LOOKING_AT_EXCERPT = 600;
export const LOOKING_AT_VIEW_EXCERPT = 2000;
export async function coachTurn(args: {
    chatId: string;
    message: string;
    goal: string;
    thread: Array<{
        speaker: "her" | "coach";
        text: string;
    }>;
    onCapture?: (state: CaptureState) => void;
}): Promise<CoachReply> {
    const threadId = coachChatThread(args.chatId);
    args.onCapture?.("saving");
    void captureHers(COACH_CHAT_PLATFORM, threadId, args.message, new Date().toISOString()).then((ok) => args.onCapture?.(ok ? "saved" : "failed"));
    let rpc: unknown;
    try {
        rpc = await postLocalMcp(nextId(), "bevia_coach", {
            message: args.message,
            ...(args.goal.trim() ? { mission: { goal: args.goal.trim() } } : {}),
            ...(args.thread.length ? { thread: args.thread } : {}),
        });
    }
    catch (e) {
        return { kind: "unavailable", reason: unreachedReason(e) };
    }
    const reply = coachReplyOf(rpc);
    if (reply.kind === "reply")
        void captureAssistant(COACH_CHAT_PLATFORM, threadId, "Coach", coachWords(reply), new Date().toISOString(), reply.model);
    return reply;
}
