import { ItemView, TFile, WorkspaceLeaf } from "obsidian";
import type BeviaNavigatorPlugin from "./main";
import { askTurn, beviaStatus, checkClaim, coachTurn, coachWords, keepNote, KEEP_NAME_PLACEHOLDER, KEEP_WHO, type KeepWho, type AskReply, type CaptureState, type ChatTurn, type CheckReply, type CoachReply, LOOKING_AT_VIEW_EXCERPT, } from "./chat-client";
import { isBeviaCopy, pageAnchors, understandingAnchor } from "./locked-notes";
import { GRAPH_RECIPES, currentGraphRecipe } from "./graph-recipes";
import { keepLine, noteForSource, sourceAndDate, statusLine, whoseWords, type SourcedItem } from "./mcp-replies";
export const BEVIA_ASK_VIEW_TYPE = "bevia-ask-view";
type Mode = "ask" | "coach";
export const ASK_CAN_ANSWER_NOTEBOOK = "I answer one question at a time from your World. Open a page and ask about it to go deeper. To talk it through, use your own AI app connected to Bevia.";
const GENERAL_LEGEND = "Grey sentences are general knowledge, not from your World.";
const REASONING_LEGEND = "Blue sentences are Bevia's reasoning from what it found, not something your World says.";
const SHOWN_CITES = 6;
const newId = (): string => window.crypto?.randomUUID?.() ?? `chat-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export class BeviaChatView extends ItemView {
    plugin: BeviaNavigatorPlugin;
    private mode: Mode = "ask";
    private askChat = newId();
    private coachChat = newId();
    private askHistory: ChatTurn[] = [];
    private card: HTMLElement | null = null;
    private coachHistory: Array<{
        speaker: "her" | "coach";
        text: string;
    }> = [];
    private goal = "";
    private busy = false;
    private pendingClarify: {
        question: string;
        id: string;
        attemptsUsed: number;
        box: HTMLElement;
        buttons: HTMLButtonElement[];
    } | null = null;
    private threadEl: HTMLElement | null = null;
    private inputEl: HTMLTextAreaElement | null = null;
    private sendEl: HTMLButtonElement | null = null;
    private keepEl: HTMLButtonElement | null = null;
    private statusEl: HTMLElement | null = null;
    private statusText = "";
    private pending: {
        kind: "ask" | "check" | "keep";
        text: string;
    } | null = null;
    private saved: Record<Mode, HTMLElement | null> = { ask: null, coach: null };
    private lookingAt: TFile | null = null;
    private offered: TFile | null = null;
    private lookingView: string | null = null;
    private offeredView: string | null = null;
    private refs = new Map<string, {
        kind: string;
        id: string;
    }>();
    private lookingEl: HTMLElement | null = null;
    constructor(leaf: WorkspaceLeaf, plugin: BeviaNavigatorPlugin) {
        super(leaf);
        this.plugin = plugin;
    }
    getViewType(): string {
        return BEVIA_ASK_VIEW_TYPE;
    }
    getDisplayText(): string {
        return "Bevia Chat";
    }
    getIcon(): string {
        return "messages-square";
    }
    async onOpen(): Promise<void> {
        this.noteOpened(this.app.workspace.getActiveFile());
        this.registerEvent(this.app.workspace.on("file-open", (f) => this.noteOpened(f)));
        this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => {
            if (leaf?.view?.getViewType() === "graph")
                void currentGraphRecipe(this.plugin).then((k) => this.viewShown(k));
        }));
        this.render();
        void this.refreshStatus();
        if (this.pending) {
            const p = this.pending;
            this.pending = null;
            if (p.kind === "ask")
                this.askQuestion(p.text);
            else if (p.kind === "check")
                this.checkText(p.text);
            else
                this.keepText(p.text);
        }
    }
    async onClose(): Promise<void> {
        this.threadEl = null;
        this.inputEl = null;
        this.sendEl = null;
        this.keepEl = null;
        this.statusEl = null;
    }
    askQuestion(question: string): void {
        if (!this.inputEl) {
            this.pending = { kind: "ask", text: question };
            return;
        }
        if (this.mode !== "ask")
            this.switchMode("ask");
        this.inputEl.value = question;
        void this.send();
    }
    checkText(claim: string): void {
        if (!this.inputEl) {
            this.pending = { kind: "check", text: claim };
            return;
        }
        if (this.mode !== "ask")
            this.switchMode("ask");
        void this.check(claim);
    }
    keepText(text: string): void {
        if (!this.inputEl) {
            this.pending = { kind: "keep", text };
            return;
        }
        if (this.mode !== "ask")
            this.switchMode("ask");
        this.askWhoWrote(text);
    }
    private askWhoWrote(text: string): void {
        if (this.busy || !this.threadEl)
            return;
        this.threadEl.querySelector(".bevia-chat-empty")?.remove();
        this.appendLabelled("Keep this", text);
        const box = this.threadEl.createDiv({ cls: "bevia-chat-reply" });
        this.label(box, "Who wrote this?");
        const opts = box.createDiv({ cls: "bevia-chat-options" });
        for (const o of KEEP_WHO) {
            const b = opts.createEl("button", { text: o.label });
            b.onclick = () => { box.remove(); void this.keep(text, o.who, false); };
        }
        const row = opts.createDiv({ cls: "bevia-chat-keep-name" });
        const input = row.createEl("input", { attr: { type: "text", placeholder: KEEP_NAME_PLACEHOLDER } });
        const go = row.createEl("button", { text: "Keep" });
        const keepAsTheirs = () => { box.remove(); void this.keep(text, "someone_else", false, input.value); };
        go.onclick = keepAsTheirs;
        input.onkeydown = (e: KeyboardEvent) => { if (e.key === "Enter") {
            e.preventDefault();
            keepAsTheirs();
        } };
        this.scrollToEnd();
    }
    private render(): void {
        const root = this.contentEl;
        this.pendingClarify = null;
        root.empty();
        root.addClass("bevia-chat");
        const header = root.createDiv({ cls: "bevia-chat-header" });
        const tabs = header.createDiv({ cls: "bevia-chat-tabs" });
        for (const m of ["ask", "coach"] as Mode[]) {
            const b = tabs.createEl("button", { text: m === "ask" ? "Ask" : "Coach", cls: m === this.mode ? "bevia-chat-tab is-active" : "bevia-chat-tab" });
            b.onclick = () => this.switchMode(m);
        }
        const fresh = header.createEl("button", { text: this.mode === "ask" ? "Clear" : "New conversation", cls: "bevia-chat-new" });
        fresh.onclick = () => this.newChat();
        this.statusEl = root.createEl("p", { cls: "bevia-chat-status bevia-chat-muted bevia-chat-small", text: this.statusText });
        this.lookingEl = root.createDiv({ cls: "bevia-chat-looking bevia-chat-small" });
        this.drawLooking();
        if (this.mode === "coach") {
            const goal = root.createEl("input", { cls: "bevia-chat-goal", attr: { type: "text", placeholder: "Your goal (optional) — what Coach should help with" } });
            goal.value = this.goal;
            goal.oninput = () => (this.goal = goal.value);
        }
        this.threadEl = root.createDiv({ cls: "bevia-chat-thread" });
        const kept = this.saved[this.mode];
        if (kept && kept.childElementCount > 0) {
            for (const child of Array.from(kept.childNodes))
                this.threadEl.appendChild(child);
        }
        else {
            this.renderEmpty();
        }
        this.saved[this.mode] = this.threadEl;
        const composer = root.createDiv({ cls: "bevia-chat-composer" });
        this.inputEl = composer.createEl("textarea", {
            attr: { rows: "2", placeholder: this.mode === "ask" ? "Ask a new question about your World" : "Talk it through with Coach…" },
        });
        const actions = composer.createDiv({ cls: "bevia-chat-actions" });
        this.sendEl = actions.createEl("button", { text: this.mode === "ask" ? "Ask" : "Send", cls: "mod-cta" });
        this.sendEl.onclick = () => void this.send();
        this.keepEl = null;
        if (this.mode === "ask") {
            this.keepEl = actions.createEl("button", { text: "Keep", attr: { title: "Keep what you typed in your World as a note" } });
            this.keepEl.onclick = () => {
                const text = this.inputEl?.value.trim() ?? "";
                if (!text)
                    return void this.inputEl?.focus();
                if (this.inputEl)
                    this.inputEl.value = "";
                void this.keep(text);
            };
        }
        if (this.mode === "ask") {
            composer.createEl("p", { cls: "bevia-ask-hint", text: "Each question starts fresh." });
            root.insertBefore(composer, this.threadEl);
            composer.addClass("is-top");
        }
        this.inputEl.addEventListener("keydown", (ev) => {
            if (ev.key === "Enter" && !ev.shiftKey && !ev.isComposing) {
                ev.preventDefault();
                void this.send();
            }
        });
        this.scrollToEnd();
    }
    startFrom(f: TFile | null, ref: {
        kind: string;
        id: string;
    } | null): void {
        if (f && ref)
            this.refs.set(f.path, ref);
        if (this.mode !== "ask")
            this.switchMode("ask");
        if (!f)
            return;
        if (this.askHistory.length === 0) {
            this.lookingAt = f;
            this.offered = null;
            this.lookingView = null;
            this.offeredView = null;
        }
        else if (f.path !== this.lookingAt?.path)
            this.offered = f;
        this.drawLooking();
        this.inputEl?.focus();
    }
    private noteOpened(f: TFile | null): void {
        if (!f || f.extension !== "md")
            return;
        if (this.askHistory.length === 0) {
            this.lookingAt = f;
            this.offered = null;
            this.lookingView = null;
            this.offeredView = null;
        }
        else if (f.path !== this.lookingAt?.path) {
            this.offered = f;
            this.offeredView = null;
        }
        this.drawLooking();
    }
    viewShown(key: string | null): void {
        if (!key || !GRAPH_RECIPES.some((r) => r.key === key))
            return;
        if (this.askHistory.length === 0) {
            this.lookingView = key;
            this.lookingAt = null;
            this.offered = null;
            this.offeredView = null;
        }
        else if (key !== this.lookingView) {
            this.offeredView = key;
            this.offered = null;
        }
        this.drawLooking();
    }
    private drawLooking(): void {
        const el = this.lookingEl;
        if (!el)
            return;
        el.empty();
        if (this.mode !== "ask") {
            el.hide();
            return;
        }
        el.show();
        const viewName = (k: string) => `the ${GRAPH_RECIPES.find((r) => r.key === k)?.label ?? k} graph`;
        if (this.lookingView) {
            el.createSpan({ cls: "bevia-chat-muted", text: `Looking at: ${viewName(this.lookingView)}` });
            const clear = el.createEl("button", { cls: "bevia-chat-looking-clear", text: "✕", attr: { title: "Don't use this view", "aria-label": "Don't use this view" } });
            clear.onclick = () => { this.lookingView = null; this.drawLooking(); };
        }
        else if (this.lookingAt) {
            el.createSpan({ cls: "bevia-chat-muted", text: "Looking at: " });
            const name = el.createEl("a", { text: this.lookingAt.basename, attr: { href: "#" } });
            const file = this.lookingAt;
            name.onclick = (ev) => { ev.preventDefault(); void this.app.workspace.getLeaf(false).openFile(file); };
            const clear = el.createEl("button", { cls: "bevia-chat-looking-clear", text: "✕", attr: { title: "Don't use this note", "aria-label": "Don't use this note" } });
            clear.onclick = () => { this.lookingAt = null; this.drawLooking(); };
        }
        else {
            el.createSpan({ cls: "bevia-chat-muted", text: "Not looking at a note." });
        }
        if (this.offeredView && this.offeredView !== this.lookingView) {
            const offer = this.offeredView;
            const use = el.createEl("button", { cls: "bevia-chat-looking-use", text: `Use ${viewName(offer)} instead` });
            use.onclick = () => { this.lookingView = offer; this.lookingAt = null; this.offeredView = null; this.drawLooking(); };
        }
        if (this.offered && this.offered.path !== this.lookingAt?.path) {
            const offer = this.offered;
            const use = el.createEl("button", { cls: "bevia-chat-looking-use", text: `Use “${offer.basename}” instead` });
            use.onclick = () => { this.lookingAt = offer; this.lookingView = null; this.offered = null; this.drawLooking(); };
        }
    }
    private async lookingAtNow(): Promise<{
        title: string;
        excerpt: string;
        ref?: {
            kind: string;
            id: string;
        } | null;
        view?: boolean;
        anchors?: string[];
    } | null> {
        if (this.lookingView)
            return this.viewNow(this.lookingView);
        const f = this.lookingAt;
        if (!f)
            return null;
        try {
            const text = await this.app.vault.cachedRead(f);
            const body = text.replace(/^---\n[\s\S]*?\n---\n/, "");
            return { title: f.basename, excerpt: body.slice(0, 2000), ref: this.refs.get(f.path) ?? null, anchors: this.anchorsOf(f) };
        }
        catch {
            return { title: f.basename, excerpt: "" };
        }
    }
    private async viewNow(key: string): Promise<{
        title: string;
        excerpt: string;
        view: true;
    }> {
        const r = GRAPH_RECIPES.find((x) => x.key === key);
        const title = `the ${r?.label ?? key} graph`;
        if (!r)
            return { title, excerpt: "", view: true };
        const files = this.app.vault.getMarkdownFiles();
        const parts: string[] = [r.desc];
        let room = LOOKING_AT_VIEW_EXCERPT;
        for (const g of r.groups) {
            if (room <= 0)
                break;
            const path = /^path:"([^"]+)"$/.exec(g.query)?.[1];
            const tag = /^tag:#(\S+)$/.exec(g.query)?.[1];
            const hits = path
                ? files.filter((f) => f.path === `${path}.md` || f.path.startsWith(`${path}/`))
                : tag ? files.filter((f) => { const t: unknown = this.app.metadataCache.getFileCache(f)?.frontmatter?.tags; return Array.isArray(t) && t.includes(tag); }) : [];
            if (path) {
                for (const f of hits.slice(0, 12)) {
                    if (room <= 0)
                        break;
                    const body = (await this.app.vault.cachedRead(f)).replace(/^---\n[\s\S]*?\n---\n/, "").slice(0, Math.min(room, 700));
                    parts.push(`${f.basename}: ${body}`);
                    room -= body.length;
                }
            }
            else if (hits.length > 0 && g === r.groups[0]) {
                const names = hits.slice(0, 40).map((f) => f.basename).join("; ");
                parts.push(`${hits.length} shown, among them: ${names}`);
                room -= names.length;
            }
        }
        return { title, excerpt: parts.join("\n"), view: true };
    }
    private switchMode(m: Mode): void {
        if (m === this.mode || this.busy)
            return;
        this.mode = m;
        this.render();
    }
    private newChat(): void {
        if (this.busy)
            return;
        if (this.mode === "ask") {
            this.askChat = newId();
            this.askHistory = [];
            this.card = null;
            if (this.offeredView) {
                this.lookingView = this.offeredView;
                this.lookingAt = null;
            }
            else if (this.offered || !this.lookingView) {
                this.lookingAt = this.offered ?? this.app.workspace.getActiveFile() ?? this.lookingAt;
                this.lookingView = null;
            }
            this.offered = null;
            this.offeredView = null;
        }
        else {
            this.coachChat = newId();
            this.coachHistory = [];
        }
        this.saved[this.mode] = null;
        this.render();
        void this.refreshStatus();
    }
    private async refreshStatus(): Promise<void> {
        const line = statusLine(await beviaStatus());
        this.statusText = line;
        this.statusEl?.setText(line);
    }
    private renderEmpty(): void {
        const el = this.threadEl!.createDiv({ cls: "bevia-chat-empty" });
        if (this.mode === "ask") {
            el.createEl("p", { text: "Ask anything. What comes from your World links to where it came from; general knowledge is shown in grey." });
            el.createEl("p", { text: ASK_CAN_ANSWER_NOTEBOOK });
        }
        else {
            el.createEl("p", { text: "Coach helps you think something through. It asks one question at a time, and gives options only when you ask for advice." });
        }
        el.createEl("p", { cls: "bevia-chat-muted", text: "This chat is kept in your World and read like any conversation." });
    }
    private async send(): Promise<void> {
        if (this.busy || !this.inputEl || !this.threadEl)
            return;
        const text = this.inputEl.value.trim();
        if (!text) {
            this.inputEl.focus();
            return;
        }
        this.threadEl.querySelector(".bevia-chat-empty")?.remove();
        this.inputEl.value = "";
        this.setBusy(true);
        const pending = this.mode === "ask" ? this.pendingClarify : null;
        if (pending)
            this.settleClarify(pending, null);
        const savedEl = pending ? this.appendMineAfter(text, pending.box) : this.appendMine(text);
        const onCapture = (s: CaptureState): void => this.showCapture(savedEl, s);
        const wait = pending ? this.appendWaitingAfter("Bevia is looking…", savedEl) : this.appendWaiting(this.mode === "ask" ? "Bevia is looking…" : "Coach is thinking…");
        try {
            if (pending) {
                const reply = await askTurn({ chatId: this.askChat, question: pending.question, said: text, lookingAt: await this.lookingAtNow(), clarification: { answers: pending.id, chosen: { kind: "referent", label: text }, attempts_used: pending.attemptsUsed }, onCapture });
                wait.remove();
                this.askHistory.push({ speaker: "person", text });
                if (reply.kind === "answer" && reply.text)
                    this.askHistory.push({ speaker: "bevia", text: reply.text });
                this.appendAsk(reply, pending.question, savedEl);
                if (reply.kind === "unavailable")
                    void this.refreshStatus();
            }
            else if (this.mode === "ask") {
                const reply = await askTurn({ chatId: this.askChat, question: text, lookingAt: await this.lookingAtNow(), onCapture });
                wait.remove();
                this.askHistory.push({ speaker: "person", text });
                if (reply.kind === "answer" && reply.text)
                    this.askHistory.push({ speaker: "bevia", text: reply.text });
                this.appendAsk(reply);
                if (reply.kind === "unavailable")
                    void this.refreshStatus();
            }
            else {
                const reply = await coachTurn({ chatId: this.coachChat, message: text, goal: this.goal, thread: this.coachHistory, onCapture });
                wait.remove();
                this.coachHistory.push({ speaker: "her", text });
                if (reply.kind === "reply")
                    this.coachHistory.push({ speaker: "coach", text: coachWords(reply) });
                this.appendCoach(reply);
                if (reply.kind === "unavailable")
                    void this.refreshStatus();
            }
        }
        finally {
            this.setBusy(false);
            this.scrollToEnd();
        }
    }
    private async choose(question: string, answers: string, chosen: unknown, attemptsUsed: number, label: string, at?: HTMLElement, picked?: HTMLButtonElement[]): Promise<void> {
        if (this.busy || !this.threadEl)
            return;
        const pending = this.pendingClarify && this.pendingClarify.box === at ? this.pendingClarify : null;
        if (pending)
            this.settleClarify(pending, picked ?? null);
        this.setBusy(true);
        const mine = at ? this.appendMineAfter(label, at) : this.appendMine(label);
        mine.querySelector(".bevia-chat-saved")?.remove();
        const wait = this.appendWaitingAfter("Bevia is looking…", mine);
        try {
            const reply = await askTurn({ chatId: this.askChat, question, lookingAt: await this.lookingAtNow(), clarification: { answers, chosen, attempts_used: attemptsUsed } });
            wait.remove();
            if (reply.kind === "answer" && reply.text)
                this.askHistory.push({ speaker: "bevia", text: reply.text });
            this.appendAsk(reply, question, mine);
        }
        finally {
            this.setBusy(false);
            this.scrollToEnd();
        }
    }
    private async check(claim: string): Promise<void> {
        if (this.busy || !this.threadEl)
            return;
        this.threadEl.querySelector(".bevia-chat-empty")?.remove();
        this.setBusy(true);
        this.appendLabelled("Check this", claim);
        const wait = this.appendWaiting("Bevia is checking…");
        try {
            const reply = await checkClaim(claim);
            wait.remove();
            this.appendCheck(reply);
            if (reply.kind === "unavailable")
                void this.refreshStatus();
        }
        finally {
            this.setBusy(false);
            this.scrollToEnd();
        }
    }
    private async keep(text: string, who: KeepWho = "me", show = true, name?: string): Promise<void> {
        if (this.busy || !this.threadEl)
            return;
        this.threadEl.querySelector(".bevia-chat-empty")?.remove();
        this.setBusy(true);
        if (show)
            this.appendLabelled("Keep this", text);
        const wait = this.appendWaiting("Saving…");
        try {
            const reply = await keepNote(newId(), text, who, name);
            wait.remove();
            const box = this.threadEl.createDiv({ cls: "bevia-chat-reply" });
            const theirs = (name ?? "").trim();
            const whose = who === "me" ? "as yours" : who === "me_and_ai" ? "as yours with an AI" : theirs ? `as ${theirs}’s` : "as someone else’s";
            box.createEl("p", { cls: "bevia-chat-muted", text: reply.kind === "kept" ? (reply.kept > 0 ? `${keepLine(reply)} Saved ${whose}.` : keepLine(reply)) : reply.reason });
            if (reply.kind === "unavailable")
                void this.refreshStatus();
        }
        finally {
            this.setBusy(false);
            this.scrollToEnd();
        }
    }
    private setBusy(b: boolean): void {
        this.busy = b;
        for (const btn of this.pendingClarify?.buttons ?? [])
            btn.disabled = b;
        if (this.sendEl)
            this.sendEl.disabled = b;
        if (this.keepEl)
            this.keepEl.disabled = b;
    }
    private appendLabelled(what: string, text: string): void {
        const box = this.threadEl!.createDiv({ cls: "bevia-chat-mine" });
        this.label(box, what);
        box.createEl("p", { text });
        this.scrollToEnd();
    }
    private settleClarify(p: NonNullable<BeviaChatView["pendingClarify"]>, picked: HTMLButtonElement[] | null): void {
        for (const btn of p.buttons) {
            btn.disabled = true;
            btn.toggleClass("mod-cta", !!picked?.includes(btn));
        }
        if (this.pendingClarify === p)
            this.pendingClarify = null;
    }
    private appendMineAfter(text: string, at: HTMLElement): HTMLElement {
        const box = this.bubble(text);
        at.insertAdjacentElement("afterend", box);
        return box;
    }
    private appendWaitingAfter(text: string, at: HTMLElement): HTMLElement {
        const el = this.appendWaiting(text);
        at.insertAdjacentElement("afterend", el);
        return el;
    }
    private appendMine(text: string): HTMLElement {
        if (this.mode === "ask")
            return this.newCard(text);
        return this.bubble(text);
    }
    private newCard(text: string): HTMLElement {
        const t = this.threadEl!;
        t.querySelector(".bevia-ask-earlier-label")?.remove();
        const earlier = Array.from(t.querySelectorAll<HTMLElement>(".bevia-ask-card"));
        for (const c of earlier)
            c.addClass("is-earlier");
        const card = createDiv({ cls: "bevia-ask-card" });
        const q = card.createEl("p", { cls: "bevia-ask-q", text });
        q.onclick = () => { if (card.hasClass("is-earlier"))
            card.toggleClass("is-open", !card.hasClass("is-open")); };
        card.createSpan({ cls: "bevia-chat-saved" });
        t.prepend(card);
        if (earlier.length > 0)
            card.insertAdjacentElement("afterend", createDiv({ cls: "bevia-ask-earlier-label", text: "Earlier questions" }));
        this.card = card;
        this.scrollToEnd();
        return card;
    }
    private bubble(text: string): HTMLElement {
        const box = this.threadEl!.createDiv({ cls: "bevia-chat-mine" });
        box.createEl("p", { text });
        box.createSpan({ cls: "bevia-chat-saved" });
        this.scrollToEnd();
        return box;
    }
    private showCapture(box: HTMLElement, s: CaptureState): void {
        const el = box.querySelector(".bevia-chat-saved");
        if (!el)
            return;
        el.setText(s === "saving" ? "Saving…" : s === "saved" ? "Saved to your World" : "Not saved to your World");
        el.toggleClass("is-failed", s === "failed");
    }
    private appendWaiting(text: string): HTMLElement {
        const el = (this.mode === "ask" && this.card ? this.card : this.threadEl!).createEl("p", { cls: "bevia-chat-muted", text });
        this.scrollToEnd();
        return el;
    }
    private label(parent: HTMLElement, text: string): void {
        parent.createDiv({ cls: "bevia-label", text });
    }
    private appendAsk(r: AskReply, question = "", at?: HTMLElement): void {
        const box = (!at && this.card ? this.card : this.threadEl!).createDiv({ cls: "bevia-chat-reply" });
        if (at)
            at.insertAdjacentElement("afterend", box);
        if (r.kind === "unavailable") {
            box.createEl("p", { cls: "bevia-chat-muted", text: r.reason });
            return;
        }
        if (r.kind === "clarify") {
            this.label(box, "Bevia needs one thing first");
            box.createEl("p", { text: r.question });
            const opts = box.createDiv({ cls: "bevia-chat-options" });
            const asked = question || this.askHistory.filter((t) => t.speaker === "person").slice(-1)[0]?.text || "";
            if (r.multiple) {
                const picked: typeof r.options = [];
                const pickedEls: HTMLButtonElement[] = [];
                const go = box.createEl("button", { text: "Ask", cls: "mod-cta" });
                go.disabled = true;
                const buttons: HTMLButtonElement[] = [];
                for (const o of r.options) {
                    const b = opts.createEl("button", { text: o.label });
                    buttons.push(b);
                    b.onclick = () => {
                        const at = picked.indexOf(o);
                        if (at >= 0) {
                            picked.splice(at, 1);
                            pickedEls.splice(at, 1);
                            b.removeClass("mod-cta");
                        }
                        else {
                            picked.push(o);
                            pickedEls.push(b);
                            b.addClass("mod-cta");
                        }
                        go.disabled = picked.length === 0;
                    };
                }
                opts.after(go);
                go.onclick = () => { if (picked.length)
                    void this.choose(asked, r.id, picked.map((o) => o.value), r.attemptsUsed, picked.map((o) => o.label).join(" and "), box, [...pickedEls]); };
                this.pendingClarify = { question: asked, id: r.id, attemptsUsed: r.attemptsUsed, box, buttons: [...buttons, go] };
            }
            else {
                const buttons: HTMLButtonElement[] = [];
                for (const o of r.options) {
                    const b = opts.createEl("button", { text: o.label });
                    buttons.push(b);
                    b.onclick = () => void this.choose(asked, r.id, o.value, r.attemptsUsed, o.label, box, [b]);
                }
                this.pendingClarify = { question: asked, id: r.id, attemptsUsed: r.attemptsUsed, box, buttons };
            }
            return;
        }
        this.label(box, r.cited.length > 0 ? "From your World" : "Answer");
        this.markedText(box.createEl("p", { cls: "bevia-chat-text" }), r.text || "No answer came back.", r.general, r.reasoning);
        if (r.general.some((g) => r.text.includes(g)))
            box.createEl("p", { cls: "bevia-chat-muted bevia-chat-small", text: GENERAL_LEGEND });
        if (r.reasoning.some((g) => r.text.includes(g)))
            box.createEl("p", { cls: "bevia-chat-muted bevia-chat-small", text: REASONING_LEGEND });
        if (r.text) {
            const copy = box.createEl("button", { cls: "bevia-chat-copy", text: "Copy" });
            copy.onclick = () => {
                void navigator.clipboard.writeText(r.text).then(() => { copy.setText("Copied"); window.setTimeout(() => copy.setText("Copy"), 1500); }, () => copy.setText("Couldn't copy"));
            };
        }
        if (r.sources && r.sources.length > 0) {
            const fold = box.createEl("details", { cls: "bevia-chat-sources" });
            fold.createEl("summary", { text: `Where this came from (${r.sources.length})` });
            const list = fold.createEl("ul");
            for (const line of r.sources)
                list.createEl("li", { cls: "bevia-chat-small", text: line.replace(/^\d+\.\s*/, "") });
        }
        if (r.pages && r.pages.length > 0) {
            const row = box.createDiv({ cls: "bevia-chat-where" });
            for (const pg of r.pages) {
                const b = row.createEl("button", { text: pg.name });
                b.onclick = () => void this.app.workspace.openLinkText(pg.path, "", false);
            }
        }
        const asked = question || this.askHistory.filter((t) => t.speaker === "person").slice(-1)[0]?.text || "";
        if (r.cited.length === 0)
            return;
        void this.homesOf(r.cited).then((homes) => {
            this.whereToFind(box, asked, r.cited, homes);
            this.cites(box, r.cited, r.considered, new Map(Object.entries(r.labels)), homes);
            this.scrollToEnd();
        });
    }
    private whereToFind(parent: HTMLElement, question: string, cited: string[], homes: Map<string, {
        file: TFile;
        anchor: string;
    }>): void {
        const q = ` ${question.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
        const pages: TFile[] = [];
        for (const f of this.app.vault.getMarkdownFiles()) {
            if (!/^Bevia\/(World\/(People|Places|Things)|3 Dossiers)\//.test(f.path) || isBeviaCopy(f.path))
                continue;
            const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
            const names = [f.basename.replace(/\s+\([0-9a-f]{8}\)$/, ""), ...(Array.isArray(fm?.aliases) ? fm.aliases.filter((a: unknown): a is string => typeof a === "string") : [])];
            if (names.some((n) => { const w = n.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(); return w.length >= 3 && q.includes(` ${w} `); }))
                pages.push(f);
        }
        pages.sort((a, b) => b.basename.length - a.basename.length);
        const counted = new Map<TFile, number>();
        for (const id of cited) {
            const h = homes.get(id)?.file;
            if (h)
                counted.set(h, (counted.get(h) ?? 0) + 1);
        }
        const regions = [...counted.entries()].sort((a, b) => b[1] - a[1]).map(([f]) => f);
        const links = [...new Set([...pages.slice(0, 3), ...regions])].slice(0, 6);
        if (links.length === 0)
            return;
        const wrap = parent.createDiv({ cls: "bevia-chat-where" });
        this.label(wrap, "Where to find it");
        const ul = wrap.createEl("ul");
        for (const f of links) {
            const a = ul.createEl("li").createEl("a", { text: this.headingOf(f) ?? f.basename, href: "#" });
            a.onclick = (e) => {
                e.preventDefault();
                void this.app.workspace.getLeaf(false).openFile(f);
            };
        }
    }
    private appendCoach(r: CoachReply): void {
        const box = this.threadEl!.createDiv({ cls: "bevia-chat-reply" });
        if (r.kind === "unavailable") {
            box.createEl("p", { cls: "bevia-chat-muted", text: r.reason });
            return;
        }
        this.label(box, "Coach");
        if (r.say)
            box.createEl("p", { cls: "bevia-chat-text", text: r.say });
        if (r.question)
            box.createEl("p", { cls: "bevia-chat-text bevia-chat-question", text: r.question });
        if (r.options.length > 0) {
            const ol = box.createEl("ol");
            for (const o of r.options)
                ol.createEl("li", { text: o });
        }
        if (r.evidence.length > 0) {
            const ids = r.evidence.map((e) => e.matterId);
            void this.homesOf(ids).then((homes) => { this.cites(box, ids, 0, new Map(r.evidence.map((e) => [e.matterId, e.label])), homes); this.scrollToEnd(); });
        }
    }
    private appendCheck(r: CheckReply): void {
        const box = this.threadEl!.createDiv({ cls: "bevia-chat-reply" });
        if (r.kind === "unavailable") {
            box.createEl("p", { cls: "bevia-chat-muted", text: r.reason });
            return;
        }
        const notes = this.app.vault.getMarkdownFiles().map((f) => ({ path: f.path, name: f.name }));
        const group = (title: string, items: SourcedItem[]): void => {
            if (items.length === 0)
                return;
            const wrap = box.createDiv({ cls: "bevia-chat-where" });
            this.label(wrap, title);
            const ul = wrap.createEl("ul");
            for (const it of items)
                this.sourcedItem(ul.createEl("li"), it, notes);
        };
        group("In your World near this (Bevia doesn't judge whether these back it up)", r.related);
        if (r.disagreements.length > 0) {
            const wrap = box.createDiv({ cls: "bevia-chat-where" });
            this.label(wrap, "Disagreements your World already holds");
            const ul = wrap.createEl("ul");
            for (const d of r.disagreements) {
                const li = ul.createEl("li");
                this.sourcedItem(li.createDiv(), d.a, notes);
                this.sourcedItem(li.createDiv(), d.b, notes);
                if (d.why)
                    li.createDiv({ cls: "bevia-chat-muted bevia-chat-small", text: d.why });
            }
        }
        group("What backs it up", r.supports);
        group("What pushes back", r.pushesBack);
        if (r.related.length === 0 && r.disagreements.length === 0 && r.supports.length === 0 && r.pushesBack.length === 0 && r.gaps.length === 0 && !r.note) {
            box.createEl("p", { cls: "bevia-chat-muted", text: "Bevia found nothing in your World on this. A search can miss things; try saying it another way." });
        }
        if (r.gaps.length > 0 || r.note) {
            const wrap = box.createDiv({ cls: "bevia-chat-where" });
            this.label(wrap, "What your World says nothing about");
            if (r.gaps.length > 0) {
                const ul = wrap.createEl("ul");
                for (const g of r.gaps)
                    ul.createEl("li", { text: g });
            }
            if (r.note)
                wrap.createEl("p", { cls: "bevia-chat-muted bevia-chat-small", text: r.note });
        }
    }
    private sourcedItem(li: HTMLElement, it: SourcedItem, notes: ReadonlyArray<{
        path: string;
        name: string;
    }>): void {
        li.appendText(it.said);
        const whose = whoseWords(it);
        if (whose)
            li.createSpan({ cls: "bevia-chat-muted", text: ` — ${whose}` });
        const where = sourceAndDate(it);
        if (!where)
            return;
        const meta = li.createSpan({ cls: "bevia-chat-muted" });
        meta.appendText(whose ? " · " : " — ");
        const path = noteForSource(it.source, notes);
        const file = path ? this.app.vault.getAbstractFileByPath(path) : null;
        if (file instanceof TFile && it.source) {
            const a = meta.createEl("a", { text: it.source, href: "#" });
            a.onclick = (e) => {
                e.preventDefault();
                void this.app.workspace.getLeaf(false).openFile(file);
            };
            if (it.date)
                meta.appendText(`, ${it.date.slice(0, 10)}`);
        }
        else {
            meta.appendText(where);
        }
    }
    private markedText(el: HTMLElement, text: string, general: string[], reasoning: string[] = []): void {
        const kinds = new Map<string, "general" | "reasoning">();
        for (const g of general.map((x) => x.trim()).filter(Boolean))
            kinds.set(g, "general");
        for (const g of reasoning.map((x) => x.trim()).filter(Boolean))
            kinds.set(g, "reasoning");
        const marks = [...kinds.keys()].sort((a, b) => b.length - a.length);
        let runs: Array<{
            t: string;
            k: "general" | "reasoning" | null;
        }> = [{ t: text, k: null }];
        for (const m of marks) {
            runs = runs.flatMap((r) => r.k || !r.t.includes(m)
                ? [r]
                : r.t.split(m).flatMap((part, i) => (i === 0 ? [{ t: part, k: null }] : [{ t: m, k: kinds.get(m)! }, { t: part, k: null }])).filter((x) => x.t.length > 0));
        }
        for (const r of runs) {
            if (r.k === "general")
                el.createSpan({ cls: "bevia-chat-general", text: r.t, attr: { title: "General knowledge — not from your World" } });
            else if (r.k === "reasoning")
                el.createSpan({ cls: "bevia-chat-reasoning", text: r.t, attr: { title: "Bevia's reasoning from what it found — not something your World says" } });
            else
                el.appendText(r.t);
        }
    }
    private cites(parent: HTMLElement, ids: string[], considered: number, labels: Map<string, string> | undefined, homes: Map<string, {
        file: TFile;
        anchor: string;
    }>): void {
        const det = parent.createEl("details", { cls: "bevia-chat-cites" });
        det.createEl("summary", {
            text: `Based on ${ids.length} understanding${ids.length === 1 ? "" : "s"}${considered > 0 ? ` · ${considered} more checked` : ""}`,
        });
        const ul = det.createEl("ul");
        for (const id of ids.slice(0, SHOWN_CITES)) {
            const li = ul.createEl("li");
            const home = homes.get(id);
            const text = labels?.get(id) || (home ? `An understanding in ${home.file.basename}` : "An understanding not in this vault yet");
            if (home) {
                const a = li.createEl("a", { text, href: "#" });
                a.onclick = (e) => {
                    e.preventDefault();
                    void this.app.workspace.openLinkText(`${home.file.path}#^${home.anchor}`, "", false);
                };
            }
            else {
                li.createSpan({ text, cls: "bevia-chat-muted" });
            }
        }
        if (ids.length > SHOWN_CITES)
            ul.createEl("li", { cls: "bevia-chat-muted", text: `…and ${ids.length - SHOWN_CITES} more` });
    }
    private async homesOf(ids: string[]): Promise<Map<string, {
        file: TFile;
        anchor: string;
    }>> {
        const out = new Map<string, {
            file: TFile;
            anchor: string;
        }>();
        if (ids.length === 0)
            return out;
        const wanted = new Map<string, string>();
        for (const id of new Set(ids))
            wanted.set(await understandingAnchor(id), id);
        for (const f of this.app.vault.getMarkdownFiles()) {
            if (!f.path.startsWith("Bevia/World/") || isBeviaCopy(f.path))
                continue;
            const blocks = this.app.metadataCache.getFileCache(f)?.blocks;
            if (!blocks)
                continue;
            for (const anchor of Object.keys(blocks)) {
                const id = wanted.get(anchor);
                if (id && !out.has(id))
                    out.set(id, { file: f, anchor });
            }
            if (out.size === wanted.size)
                break;
        }
        return out;
    }
    private anchorsOf(f: TFile): string[] {
        const mc = this.app.metadataCache;
        const cache = mc.getFileCache(f);
        const links = [...(cache?.links ?? []), ...(cache?.embeds ?? [])].map((l) => l.link);
        return pageAnchors({ blocks: Object.keys(cache?.blocks ?? {}), links }, () => links
            .map((l) => mc.getFirstLinkpathDest(l.split("#")[0], f.path))
            .filter((t): t is TFile => !!t && t.path.startsWith("Bevia/") && t.path !== f.path)
            .map((t) => Object.keys(mc.getFileCache(t)?.blocks ?? {})));
    }
    private headingOf(f: TFile): string | null {
        return this.app.metadataCache.getFileCache(f)?.headings?.find((h) => h.level === 1)?.heading ?? null;
    }
    private scrollToEnd(): void {
        const t = this.threadEl;
        if (t)
            window.requestAnimationFrame(() => (t.scrollTop = this.mode === "ask" ? 0 : t.scrollHeight));
    }
}
