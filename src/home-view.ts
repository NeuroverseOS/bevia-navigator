import { ItemView, Notice, Setting, WorkspaceLeaf } from "obsidian";
import type BeviaNavigatorPlugin from "./main";
import { addChatAction, renderChatButton } from "./view";
import { GRAPH_RECIPES, applyGraphRecipe } from "./graph-recipes";
import { downloadForThisComputer, findRunningBevia, openVaultFolder, vaultWorld } from "./discover";
import { beviaStatus } from "./chat-client";
import { checkLocalLink, worldVaultPath } from "./local";
export const BEVIA_HOME_VIEW_TYPE = "bevia-home-view";
export class BeviaHomeView extends ItemView {
    plugin: BeviaNavigatorPlugin;
    constructor(leaf: WorkspaceLeaf, plugin: BeviaNavigatorPlugin) {
        super(leaf);
        this.plugin = plugin;
    }
    getViewType(): string {
        return BEVIA_HOME_VIEW_TYPE;
    }
    getDisplayText(): string {
        return "Bevia Home";
    }
    getIcon(): string {
        return "house";
    }
    async onOpen(): Promise<void> {
        addChatAction(this, this.plugin);
        this.render();
    }
    async onClose(): Promise<void> { }
    render(): void {
        const container = (this.containerEl.children[1] ?? this.containerEl) as HTMLElement;
        container.empty();
        container.addClass("bevia-home");
        const wrap = container.createDiv({ cls: "bevia-home-wrap" });
        wrap.createDiv({ cls: "bevia-label", text: "Bevia" });
        wrap.createEl("h1", { text: "Your vault, connected for you" });
        wrap.createEl("p", {
            cls: "bevia-muted",
            text: "Bevia links your notes for you: what agrees, what changed, what builds on what, and where each idea came " +
                "from, who said it and when. Your AI chats join the same map. Your notes stay exactly as you wrote them; Bevia " +
                "builds the map beside them, with any AI. The Bevia app is free.",
        });
        const local = wrap.createEl("p");
        local.createEl("b", { text: "Everything stays on your computer." });
        local.appendText(" We never see your notes or anything Bevia reads. Only the AI you choose sees it.");
        const paired = !!this.plugin.settings.localToken?.trim() && this.plugin.settings.localPort > 0;
        const steps = wrap.createDiv({ cls: "bevia-home-steps" });
        if (paired) {
            const checking = this.status(wrap, "Checking the connection to the Bevia app…");
            void (async () => {
                let link = await checkLocalLink();
                if (link === "waiting") {
                    if (await this.plugin.allowOwnVault())
                        link = "linked";
                }
                else if (link === "unreachable" || link === "rejected") {
                    this.plugin.settings.localToken = "";
                    await this.plugin.saveSettings();
                    if (await this.plugin.connectHere())
                        return this.render();
                }
                checking.remove();
                if (!this.plugin.settings.localToken?.trim())
                    return this.render();
                this.renderGetApp(steps, true);
                this.step(steps, 2, "Connect this vault", true);
                void this.renderConnected(wrap, steps);
            })();
            return;
        }
        const looking = this.status(wrap, "Looking for the Bevia app on this computer…");
        void (async () => {
            const own = await vaultWorld(this.app.vault.adapter);
            const found = own.known ? (own.running ? [own.port!] : []) : await findRunningBevia();
            looking.remove();
            if (found.length > 0) {
                this.renderGetApp(steps, true);
                this.renderConnectStep(steps);
                this.step(steps, 3, "Read this vault", false, "After you connect.");
            }
            else if (own.known && (await findRunningBevia()).length > 0) {
                this.renderGetApp(steps, true);
                this.step(steps, 2, "Connect this vault", false, "This vault belongs to a World that isn't open in the Bevia app. Open that World there, then come back.");
            }
            else {
                this.renderGetApp(steps, false);
                this.step(steps, 2, "Connect this vault", false, "Once the app is open.");
                this.step(steps, 3, "Read this vault", false, "After you connect.");
            }
        })();
    }
    private status(wrap: HTMLElement, text: string): HTMLElement {
        const box = wrap.createDiv({ cls: "bevia-home-status" });
        box.createSpan({ cls: "bevia-home-dot" });
        box.createSpan({ text });
        return box;
    }
    private step(parent: HTMLElement, n: number, title: string, done: boolean, line?: string): HTMLElement {
        const row = parent.createDiv({ cls: `bevia-home-step${done ? " is-done" : ""}` });
        row.createSpan({ cls: "bevia-home-step-n", text: done ? "✓" : String(n) });
        const body = row.createDiv({ cls: "bevia-home-step-body" });
        body.createEl("b", { text: title });
        if (line)
            body.createEl("p", { cls: "bevia-muted", text: line });
        return body;
    }
    private renderGetApp(steps: HTMLElement, found: boolean): void {
        const dl = downloadForThisComputer();
        const body = this.step(steps, 1, "Get the free Bevia app", found, found
            ? "It's running on this computer. To put it on another computer, download it from bevia.co."
            : "Download it from bevia.co, install it and open it. The app asks you to choose an AI once, which Bevia uses to " +
                "read your notes: a model on this computer, or your own AI key from a service such as Claude, ChatGPT or " +
                "Gemini. Then come back here.");
        const row = body.createDiv({ cls: "bevia-home-row" });
        const get = row.createEl("button", { text: dl.label, cls: found ? "" : "mod-cta" });
        get.onclick = () => window.open(dl.url, "_blank");
        if (!found) {
            const again = row.createEl("button", { text: "I opened it" });
            again.onclick = () => this.render();
        }
    }
    private renderConnectStep(steps: HTMLElement): void {
        const body = this.step(steps, 2, "Connect this vault", false, "The Bevia app is running. No code, nothing to type.");
        const b = body.createEl("button", { text: "Connect this vault", cls: "mod-cta" });
        b.onclick = async () => {
            b.disabled = true;
            try {
                if (await this.plugin.connectHere())
                    this.render();
            }
            finally {
                b.disabled = false;
            }
        };
    }
    private followNewWorld(): void {
        let tries = 0;
        const timer = window.setInterval(async () => {
            tries++;
            const link = await checkLocalLink();
            if (link === "linked" && tries < 36)
                return;
            if (link !== "linked" && (await findRunningBevia()).length === 0 && tries < 36)
                return;
            window.clearInterval(timer);
            this.render();
        }, 5000);
        this.registerInterval(timer);
    }
    private async renderConnected(wrap: HTMLElement, steps: HTMLElement): Promise<void> {
        const own = await vaultWorld(this.app.vault.adapter);
        const readBody = this.step(steps, 3, "Read this vault", false, "Bevia reads the notes here where they are and skips its own pages. Reading starts within a minute and carries on in the app.");
        const where = readBody.createEl("p", { cls: "bevia-muted" });
        const said = readBody.createEl("p", { cls: "bevia-muted" });
        const row = readBody.createDiv({ cls: "bevia-home-row" });
        const vaultName = this.app.vault.getName();
        const fresh = own.known ? null : row.createEl("button", { text: `Start a new World from this vault`, cls: "mod-cta" });
        const add = row.createEl("button", { text: own.known ? "Read this vault" : "Add to the open World", cls: own.known ? "mod-cta" : "" });
        const sayWhere = (world: string | null) => {
            where.empty();
            if (own.known) {
                where.appendText("Your notes go into this vault's own World.");
                return;
            }
            where.appendText(`Start a new World named "${vaultName}" just for this vault, or add these notes to `);
            if (world)
                where.createEl("b", { text: world });
            else
                where.appendText("the World open in the Bevia app");
            where.appendText(world ? ", the World open in the Bevia app." : ".");
            if (world)
                add.setText(`Add to ${world}`);
        };
        sayWhere(null);
        void beviaStatus().then((st) => sayWhere(st.kind === "open" ? st.world : null), () => { });
        const go = async (newWorld: boolean, button: HTMLButtonElement) => {
            for (const b of [fresh, add])
                if (b)
                    b.disabled = true;
            try {
                const r = await this.plugin.readThisVault(newWorld);
                if (!r.ok) {
                    said.setText(r.message);
                    new Notice(r.message, 8000);
                    return;
                }
                if (newWorld) {
                    said.setText(`The Bevia app is starting a new World named "${vaultName}" and will read this vault there. This page reconnects to it when it opens, in about a minute.`);
                    this.followNewWorld();
                }
                else {
                    said.setText("Done. The Bevia app is adding this vault and will start reading it. You can follow it in the app.");
                    button.setText("Read again");
                }
            }
            finally {
                for (const b of [fresh, add])
                    if (b)
                        b.disabled = false;
            }
        };
        if (fresh)
            fresh.onclick = () => void go(true, fresh);
        add.onclick = () => void go(false, add);
        wrap.createEl("h2", { text: "Chat with your World" });
        wrap.createEl("p", { cls: "bevia-muted", text: "Ask answers from your World and shows where each thing came from. Coach helps you think something through." });
        renderChatButton(wrap.createDiv({ cls: "bevia-home-chat" }), this.plugin);
        if (!own.known) {
            wrap.createEl("h2", { text: "Your World" });
            wrap.createEl("p", {
                cls: "bevia-muted",
                text: "Bevia writes your World into its own vault, next to this one, so your notes here stay exactly as they are. " +
                    "It has what Bevia understood, the people, places and things it names, and a link back to where each came from.",
            });
            const openSaid = wrap.createEl("p", { cls: "bevia-muted" });
            const open = wrap.createDiv({ cls: "bevia-home-row" }).createEl("button", { text: "Open your World", cls: "mod-cta" });
            open.onclick = async () => {
                const path = await worldVaultPath();
                if (!path) {
                    openSaid.setText("The Bevia app didn't say where your World is yet. Try again in a moment.");
                    return;
                }
                if (!openVaultFolder(path))
                    openSaid.setText("Your World's vault appears once Bevia has read something. Try again in a few minutes.");
                else
                    openSaid.setText("If Obsidian says it can't find the vault, press Open in Obsidian in the Bevia app once. That adds your World to Obsidian's list.");
            };
            return;
        }
        wrap.createEl("h2", { text: "What you can do here" });
        new Setting(wrap)
            .setName("What Bevia found")
            .setDesc("Beside the note you're reading: what Bevia understood in it, who and what it names, and where it fits.")
            .addButton((b) => b.setButtonText("Open").onClick(() => void this.plugin.activateView()));
        wrap.createEl("h2", { text: "Graph views" });
        wrap.createEl("p", { cls: "bevia-muted", text: "Each opens Obsidian's graph, filtered and colored to show your World one way." });
        for (const recipe of GRAPH_RECIPES) {
            new Setting(wrap)
                .setName(recipe.label)
                .setDesc(recipe.desc)
                .addButton((b) => b.setButtonText("Apply").onClick(() => void applyGraphRecipe(this.plugin, recipe.key)));
        }
        wrap.createEl("h2", { text: "Where your World lives" });
        wrap.createEl("p", {
            cls: "bevia-muted",
            text: "Bevia writes only inside its own Bevia/ folder: 1 Today (your days), 2 Ideas, 3 Dossiers, 4 Map, and World " +
                "(understandings, people, places, things, sources and areas). Your own notes are never touched. You can " +
                "delete the Bevia/ folder at any time and it rebuilds.",
        });
    }
}
