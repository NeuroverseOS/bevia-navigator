import { BEVIA_WORLD_VIEW_TYPE, BeviaWorldView, showInGraph } from "./world-view";
import { FileSystemAdapter, MarkdownView, Menu, Notice, Platform, Plugin, TFile, WorkspaceLeaf } from "obsidian";
import { LOCKED_LINE, READING_BURST, isLockedNote, stillReading } from "./locked-notes";
import { setChatPlace } from "./chat-client";
import { BEVIA_NAVIGATOR_VIEW_TYPE, BeviaNavigatorView, renderGraphButtons, } from "./view";
import { BUTTONS_BLOCK } from "./graph-recipe-data";
import { BEVIA_HOME_VIEW_TYPE, BeviaHomeView, } from "./home-view";
import { BEVIA_ASK_VIEW_TYPE, BeviaChatView, } from "./ask-view";
import { GRAPH_RECIPES, applyGraphRecipe } from "./graph-recipes";
import { autoPairWithLocalEngine, checkLocalLink, requestVaultRead, setLocalRouting, setOwnVaultAllow, type OwnVaultClaim, type VaultReadOutcome } from "./local";
import { engineAnswers, findRunningBevia, vaultWorld } from "./discover";
import { BRAINSTORM, NOTEBOOKLM_FOLDER, brainstormFiles, brainstormPaths, meetFile, newestJournalDay, notebookFile, notebookFileName, pageBrainstormKind, pagesUnder, starterPrompts, stretchOf, wholeWorldFiles, wholeWorldGroups, type NotebookPage, type StarterPrompt, type StretchUnit, type WholeWorldBrainstorm } from "./notebooklm";
import { BeviaNavigatorSettingTab, DEFAULT_SETTINGS, type BeviaNavigatorSettings, } from "./settings";
const FRONT_PAGE = "Bevia/Your World.md";
export default class BeviaNavigatorPlugin extends Plugin {
    settings: BeviaNavigatorSettings = { ...DEFAULT_SETTINGS };
    private async noteChatPlace(): Promise<void> {
        const desktop = Platform.isDesktopApp;
        setChatPlace({ desktop, worldHere: null });
        if (!desktop)
            return;
        try {
            const own = await vaultWorld(this.app.vault.adapter);
            setChatPlace({ desktop, worldHere: own.known && own.port !== null });
        }
        catch { /* ignored */ }
    }
    private reading: {
        resolvedOnce: boolean;
        layoutReadyAt: number | null;
        changedAt: number[];
    } = { resolvedOnce: false, layoutReadyAt: null, changedAt: [] };
    isStillReadingVault(): boolean {
        return stillReading({ ...this.reading, now: Date.now() });
    }
    private lockedPlaced = new Set<string>();
    private lockedSaid = new Set<string>();
    private keepBeviaNotesInReading(): void {
        this.app.workspace.iterateAllLeaves((leaf) => {
            const view = leaf.view;
            if (!(view instanceof MarkdownView) || !view.file)
                return;
            const path = view.file.path;
            if (!isLockedNote(path, this.app.metadataCache.getFileCache(view.file)?.frontmatter))
                return;
            if (view.getMode() === "preview")
                return;
            const state = leaf.getViewState();
            void leaf.setViewState({ ...state, state: { ...(state.state ?? {}), mode: "preview" } });
            if (this.lockedPlaced.has(path) && !this.lockedSaid.has(path)) {
                this.lockedSaid.add(path);
                new Notice(LOCKED_LINE);
            }
            this.lockedPlaced.add(path);
        });
    }
    async onload(): Promise<void> {
        await this.loadSettings();
        void this.noteChatPlace();
        if (this.settings.routeNewNotes)
            void this.routeNewNotesToWorkspace();
        this.registerView(BEVIA_NAVIGATOR_VIEW_TYPE, (leaf) => new BeviaNavigatorView(leaf, this));
        this.registerView(BEVIA_HOME_VIEW_TYPE, (leaf) => new BeviaHomeView(leaf, this));
        this.registerView(BEVIA_ASK_VIEW_TYPE, (leaf) => new BeviaChatView(leaf, this));
        this.registerView(BEVIA_WORLD_VIEW_TYPE, (leaf) => new BeviaWorldView(leaf, this));
        this.addRibbonIcon("globe", "Your World", async () => { await this.openSidebarView(BEVIA_WORLD_VIEW_TYPE); });
        this.addCommand({ id: "bevia-your-world", name: "Your World (levels and their graphs)", callback: async () => { await this.openSidebarView(BEVIA_WORLD_VIEW_TYPE); } });
        this.registerMarkdownCodeBlockProcessor(BUTTONS_BLOCK, (_source, el) => { renderGraphButtons(el, this); });
        this.addCommand({
            id: "bevia-show-in-graph",
            name: "Show this note in the graph",
            checkCallback: (checking) => {
                const file = this.app.workspace.getActiveFile();
                if (!file || file.extension !== "md")
                    return false;
                if (!checking)
                    void showInGraph(this, file.path);
                return true;
            },
        });
        this.registerEvent(this.app.workspace.on("file-menu", (menu, file) => {
            if (!(file instanceof TFile) || file.extension !== "md")
                return;
            menu.addItem((i) => i.setTitle("Show in the graph").setIcon("git-fork").onClick(() => void showInGraph(this, file.path)));
            if (file.path.startsWith("Bevia/"))
                menu.addItem((i) => i.setTitle("Make a NotebookLM file").setIcon("file-output").onClick(async () => { new Notice((await this.makeNotebookLMFile(file)).said, 15000); }));
        }));
        this.registerEvent(this.app.workspace.on("editor-menu", (menu, _editor, view) => {
            const file = view.file;
            if (!file || file.extension !== "md" || !file.path.startsWith("Bevia/"))
                return;
            menu.addItem((i) => i.setTitle("Make a NotebookLM file").setIcon("file-output").onClick(async () => { new Notice((await this.makeNotebookLMFile(file)).said, 15000); }));
            menu.addItem((i) => i.setTitle("Show in the graph").setIcon("git-fork").onClick(() => void showInGraph(this, file.path)));
        }));
        this.registerDomEvent(document, "contextmenu", (evt: MouseEvent) => {
            const target = evt.target instanceof HTMLElement ? evt.target : null;
            if (!target?.closest(".markdown-reading-view, .markdown-preview-view") || target.closest("a"))
                return;
            let file: TFile | null = null;
            this.app.workspace.iterateAllLeaves((leaf) => {
                if (leaf.view instanceof MarkdownView && leaf.view.containerEl.contains(target))
                    file = leaf.view.file;
            });
            const page = file as TFile | null;
            if (!page || page.extension !== "md" || !page.path.startsWith("Bevia/"))
                return;
            evt.preventDefault();
            const menu = new Menu();
            const chosen = window.getSelection()?.toString() ?? "";
            if (chosen.trim())
                menu.addItem((i) => i.setTitle("Copy").setIcon("copy").onClick(() => void navigator.clipboard.writeText(chosen)));
            menu.addItem((i) => i.setTitle("Make a NotebookLM file").setIcon("file-output").onClick(async () => { new Notice((await this.makeNotebookLMFile(page)).said, 15000); }));
            menu.addItem((i) => i.setTitle("Show in the graph").setIcon("git-fork").onClick(() => void showInGraph(this, page.path)));
            menu.showAtMouseEvent(evt);
        });
        this.addCommand({
            id: "bevia-notebooklm-file",
            name: "Make a NotebookLM file from this page",
            checkCallback: (checking) => {
                const file = this.app.workspace.getActiveFile();
                if (!file || file.extension !== "md" || !file.path.startsWith("Bevia/"))
                    return false;
                if (!checking)
                    void this.makeNotebookLMFile(file).then((m) => new Notice(m.said, 15000));
                return true;
            },
        });
        this.addCommand({
            id: "bevia-notebooklm-whole-world",
            name: "Make a NotebookLM file of my whole World",
            callback: async () => { new Notice((await this.makeWholeWorldNotebookLM()).said, 15000); },
        });
        for (const kind of ["ideas", "threads", "tensions"] as const) {
            this.addCommand({ id: `bevia-notebooklm-${kind}`, name: `Make a NotebookLM file: ${BRAINSTORM[kind].name}`, callback: async () => { new Notice((await this.makeBrainstorm(kind)).said, 15000); } });
        }
        for (const unit of ["week", "month", "quarter"] as const) {
            this.addCommand({ id: `bevia-notebooklm-journal-${unit}`, name: `Make a NotebookLM file of my journal: this ${unit}`, callback: async () => { new Notice((await this.makeBrainstorm("stretch", { unit })).said, 15000); } });
        }
        if (!this.settings.worldTreeShown) {
            this.app.workspace.onLayoutReady(async () => {
                await this.openSidebarView(BEVIA_WORLD_VIEW_TYPE);
                new Notice("Your World is on the right: Worldviews, their Continents and Territories. Click any one to open it with its graph.", 12000);
                this.settings.worldTreeShown = true;
                await this.saveSettings();
            });
        }
        this.addRibbonIcon("house", "Open Bevia Home", async () => {
            await this.activateHomeView();
        });
        this.addCommand({
            id: "open-bevia-home",
            name: "Open Bevia Home",
            callback: async () => {
                await this.activateHomeView();
            },
        });
        this.registerObsidianProtocolHandler("bevia-chat", (p) => { void this.chatAbout(p.kind ?? "", p.id ?? ""); });
        this.addRibbonIcon("messages-square", "Bevia Chat", async () => {
            await this.activateAskView();
        });
        this.addCommand({
            id: "open-bevia-ask",
            name: "Open Bevia Chat",
            callback: async () => {
                await this.activateAskView();
            },
        });
        this.addCommand({
            id: "bevia-ask-about-note",
            name: "Ask about this note",
            checkCallback: (checking) => {
                const file = this.app.workspace.getActiveFile();
                if (!file || file.extension !== "md")
                    return false;
                if (!checking)
                    void this.askBevia(`What does my World say about "${file.basename}"?`);
                return true;
            },
        });
        this.addCommand({
            id: "bevia-ask-about-selection",
            name: "Ask about the selected text",
            editorCheckCallback: (checking, editor) => {
                const sel = editor.getSelection().trim();
                if (!sel)
                    return false;
                if (!checking)
                    void this.askBevia(`What does my World say about this: "${sel.slice(0, 500)}"`);
                return true;
            },
        });
        this.addCommand({
            id: "bevia-check-selection",
            name: "Check the selected text",
            editorCheckCallback: (checking, editor) => {
                const sel = editor.getSelection().trim();
                if (!sel)
                    return false;
                if (!checking)
                    void this.withChat((view) => view.checkText(sel.slice(0, 2000)));
                return true;
            },
        });
        this.addCommand({
            id: "bevia-keep-selection",
            name: "Keep the selected text",
            editorCheckCallback: (checking, editor) => {
                const sel = editor.getSelection().trim();
                if (!sel)
                    return false;
                if (!checking)
                    void this.withChat((view) => view.keepText(sel));
                return true;
            },
        });
        for (const recipe of GRAPH_RECIPES) {
            this.addCommand({
                id: `bevia-graph-${recipe.key}`,
                name: `Graph view: ${recipe.label.toLowerCase()}`,
                callback: () => void applyGraphRecipe(this, recipe.key),
            });
        }
        this.addRibbonIcon("compass", "Open Bevia Navigator", async () => {
            await this.activateView();
        });
        this.addCommand({
            id: "open-side-panel",
            name: "Open the side panel",
            callback: async () => {
                await this.activateView();
            },
        });
        this.addSettingTab(new BeviaNavigatorSettingTab(this.app, this));
        this.registerEvent(this.app.workspace.on("active-leaf-change", (leaf) => {
            if (!this.settings.autoUpdate)
                return;
            if (leaf && (leaf.getRoot() as unknown) !== (this.app.workspace.rootSplit as unknown))
                return;
            void this.refreshAllNavigatorViews();
        }));
        this.registerEvent(this.app.workspace.on("file-open", () => {
            if (!this.settings.autoUpdate)
                return;
            void this.refreshAllNavigatorViews();
        }));
        this.registerEvent(this.app.workspace.on("file-open", () => this.keepBeviaNotesInReading()));
        this.registerEvent(this.app.workspace.on("layout-change", () => this.keepBeviaNotesInReading()));
        this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.keepBeviaNotesInReading()));
        this.registerEvent(this.app.metadataCache.on("changed", () => this.keepBeviaNotesInReading()));
        this.registerEvent(this.app.metadataCache.on("changed", () => {
            const now = Date.now();
            this.reading.changedAt.push(now);
            if (this.reading.changedAt.length > READING_BURST.notes * 2)
                this.reading.changedAt.splice(0, this.reading.changedAt.length - READING_BURST.notes * 2);
        }));
        this.registerEvent(this.app.metadataCache.on("resolved", () => { this.reading.resolvedOnce = true; }));
        this.app.workspace.onLayoutReady(() => { this.reading.layoutReadyAt = Date.now(); });
        this.app.workspace.onLayoutReady(async () => {
            void this.openFrontPage();
            if (!this.settings.localToken.trim()) {
                const own = await vaultWorld(this.app.vault.adapter);
                if (own.known && own.running && (await this.connectHere())) {
                    void this.activateView();
                    return;
                }
                void this.activateHomeView();
            }
            else {
                void this.activateView();
            }
        });
        setOwnVaultAllow(() => this.allowOwnVault());
        if (this.settings.localToken)
            void checkLocalLink().then((st) => (st === "waiting" ? this.allowOwnVault() : false));
    }
    async vaultClaim(): Promise<OwnVaultClaim | null> {
        const adapter = this.app.vault.adapter;
        if (!(adapter instanceof FileSystemAdapter))
            return null;
        try {
            const bytes = crypto.getRandomValues(new Uint8Array(32));
            const proof = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
            const proof_path = `${this.manifest.dir}/.bevia-pair-proof`;
            await adapter.write(proof_path, proof);
            return { vault_path: adapter.getBasePath(), proof_path, proof };
        }
        catch {
            return null;
        }
    }
    private async clearClaim(claim: OwnVaultClaim | null): Promise<void> {
        if (!claim)
            return;
        try {
            if (await this.app.vault.adapter.exists(claim.proof_path))
                await this.app.vault.adapter.remove(claim.proof_path);
        }
        catch { /* ignored */ }
    }
    async readThisVault(newWorld = false): Promise<VaultReadOutcome> {
        const s = this.settings;
        if (!s.localToken)
            return { ok: false, message: "Connect this vault first." };
        const claim = await this.vaultClaim();
        if (!claim)
            return { ok: false, message: "Bevia can read a vault that is a folder on this computer only." };
        const outcome = await requestVaultRead(claim, newWorld);
        await this.clearClaim(claim);
        return outcome;
    }
    async allowOwnVault(): Promise<boolean> {
        const s = this.settings;
        if (!s.localToken || (s.localHost && s.localHost !== "127.0.0.1"))
            return false;
        const claim = await this.vaultClaim();
        if (!claim)
            return false;
        const outcome = await autoPairWithLocalEngine(s.localPort, `Obsidian — ${this.app.vault.getName()}`, s.localHost, claim, s.localToken);
        await this.clearClaim(claim);
        if (!outcome.ok || (outcome.pending ?? []).length > 0)
            return false;
        if (outcome.token && outcome.token !== s.localToken) {
            s.localToken = outcome.token;
            s.localSensorId = outcome.sensor_id;
            await this.saveSettings();
        }
        void this.refreshAllNavigatorViews();
        return true;
    }
    async loadSettings(): Promise<void> {
        const stored = ((await this.loadData()) ?? {}) as Partial<BeviaNavigatorSettings> & Record<string, unknown>;
        this.settings = { ...DEFAULT_SETTINGS, ...stored };
        this.applyLocalRouting();
    }
    async saveSettings(): Promise<void> {
        await this.saveData(this.settings);
        this.applyLocalRouting();
    }
    applyLocalRouting(): void {
        setLocalRouting({
            enabled: true,
            port: Number(this.settings.localPort) || 0,
            token: this.settings.localToken ?? "",
            host: this.settings.localHost ?? "127.0.0.1",
        });
    }
    async routeNewNotesToWorkspace(): Promise<void> {
        const WORKSPACE = "Bevia/5 Workspace";
        try {
            if (!this.app.vault.getAbstractFileByPath(WORKSPACE)) {
                await this.app.vault.createFolder(WORKSPACE).catch(() => { });
            }
            const vault = this.app.vault as unknown as {
                getConfig?(key: string): unknown;
                setConfig?(key: string, value: unknown): void;
            };
            if (typeof vault.setConfig !== "function")
                return;
            if (this.settings.priorNewFileLocation === undefined &&
                typeof vault.getConfig === "function") {
                const loc = vault.getConfig("newFileLocation");
                const dir = vault.getConfig("newFileFolderPath");
                this.settings.priorNewFileLocation = typeof loc === "string" ? loc : null;
                this.settings.priorNewFileFolderPath = typeof dir === "string" ? dir : null;
                await this.saveSettings();
            }
            vault.setConfig("newFileLocation", "folder");
            vault.setConfig("newFileFolderPath", WORKSPACE);
        }
        catch (e) {
            console.warn("[Bevia] could not route new notes to Workspace:", e);
        }
    }
    async restoreNewNotesLocation(): Promise<void> {
        try {
            const vault = this.app.vault as unknown as {
                setConfig?(key: string, value: unknown): void;
            };
            if (typeof vault.setConfig !== "function")
                return;
            if (this.settings.priorNewFileLocation != null) {
                vault.setConfig("newFileLocation", this.settings.priorNewFileLocation);
            }
            if (this.settings.priorNewFileFolderPath != null) {
                vault.setConfig("newFileFolderPath", this.settings.priorNewFileFolderPath);
            }
            this.settings.priorNewFileLocation = undefined;
            this.settings.priorNewFileFolderPath = undefined;
            await this.saveSettings();
        }
        catch (e) {
            console.warn("[Bevia] could not restore new-note location:", e);
        }
    }
    async makeWholeWorldNotebookLM(): Promise<Made> {
        const { vault } = this.app;
        const titleOf = (path: string) => path.split("/").pop()!.replace(/\.md$/, "");
        try {
            const groups = wholeWorldGroups(vault.getMarkdownFiles().map((f) => f.path), this.linksOf, titleOf);
            if (!groups.length)
                return said("Your World has no map yet, so there is nothing to put in the file.");
            const read: Array<{
                title: string;
                pages: Array<{
                    title: string;
                    markdown: string;
                }>;
            }> = [];
            for (const g of groups)
                read.push({ title: g.title, pages: await this.readPages(g.paths) });
            const files = wholeWorldFiles({ world: this.worldName(), groups: read });
            const where = await this.saveForNotebookLM(files);
            return said(files.length === 1
                ? `Saved "${files[0].name}" ${where}. Add it to a notebook in NotebookLM as a source.`
                : `Your World is too big for one NotebookLM source, so it is ${files.length} files ${where}. Add them all to the same notebook.`);
        }
        catch (e) {
            return said(`Couldn't make the NotebookLM file: ${(e as Error).message}`);
        }
    }
    async makeBrainstorm(kind: WholeWorldBrainstorm, stretch?: {
        day?: string;
        unit: StretchUnit;
    }): Promise<Made> {
        const { vault } = this.app;
        try {
            const all = vault.getMarkdownFiles().map((f) => f.path);
            const day = stretch?.day || newestJournalDay(all);
            const s = kind === "stretch" && day ? { day, unit: stretch?.unit ?? "week" } : undefined;
            const files = brainstormFiles({ kind, world: this.worldName(), pages: await this.readPages(brainstormPaths(kind, all, s)), stretch: s });
            if (!files.length)
                return said(NOTHING_YET[kind](s ? stretchOf(s.day, s.unit).label : ""));
            const where = await this.saveForNotebookLM(files);
            return said(files.length === 1
                ? `Saved "${files[0].name}" ${where}. Add it to a notebook in NotebookLM as a source.`
                : `It is too big for one NotebookLM source, so it is ${files.length} files ${where}. Add them all to the same notebook.`, starterPrompts(kind, s ? stretchOf(s.day, s.unit).label : ""));
        }
        catch (e) {
            return said(`Couldn't make the NotebookLM file: ${(e as Error).message}`);
        }
    }
    async makeMeetFile(a: TFile, b: TFile): Promise<Made> {
        try {
            const side = async (f: TFile) => ({ title: f.basename, pages: await this.readPages(pagesUnder(f.path, this.linksOf)) });
            const file = meetFile({ world: this.worldName(), a: await side(a), b: await side(b) });
            const where = await this.saveForNotebookLM([file]);
            return said(`Saved "${file.name}" ${where}. Add it to a notebook in NotebookLM as a source.`, starterPrompts("meet", `${a.basename} and ${b.basename}`));
        }
        catch (e) {
            return said(`Couldn't make the NotebookLM file: ${(e as Error).message}`);
        }
    }
    async makeNotebookLMFile(file: TFile): Promise<Made> {
        const pages = await this.readPages(pagesUnder(file.path, this.linksOf));
        const text = notebookFile({ title: file.basename, pages });
        const name = notebookFileName(file.basename);
        let where: string;
        try {
            where = await this.saveForNotebookLM([{ name, text }]);
        }
        catch (e) {
            return said(`Couldn't save the NotebookLM file: ${e instanceof Error ? e.message : String(e)}`);
        }
        const n = pages.length;
        return said(`Saved "${name}" ${where} (${n} page${n === 1 ? "" : "s"}). Add it to a notebook in NotebookLM as a source.`, starterPrompts(pageBrainstormKind(file.path), file.basename));
    }
    linksOf = (path: string): string[] => {
        const { metadataCache } = this.app;
        const links = metadataCache.getCache(path)?.links ?? [];
        return links.map((l) => metadataCache.getFirstLinkpathDest(l.link, path)?.path).filter((p): p is string => !!p);
    };
    async readPages(paths: readonly string[]): Promise<NotebookPage[]> {
        const out: NotebookPage[] = [];
        for (const p of paths) {
            const f = this.app.vault.getAbstractFileByPath(p);
            if (f instanceof TFile)
                out.push({ path: f.path, title: f.basename, markdown: await this.app.vault.cachedRead(f) });
        }
        return out;
    }
    worldName(): string | null {
        return this.app.vault.getName().replace(/^Bevia Vault\s*[—-]\s*/, "") || null;
    }
    async saveForNotebookLM(files: ReadonlyArray<{
        name: string;
        text: string;
    }>): Promise<string> {
        const req = (window as unknown as {
            require?: (n: string) => unknown;
        }).require;
        if (Platform.isDesktopApp && req) {
            const fs = req("fs") as {
                promises: {
                    writeFile(p: string, d: string, enc: string): Promise<void>;
                    mkdir(p: string, o: {
                        recursive: boolean;
                    }): Promise<unknown>;
                };
            };
            const os = req("os") as {
                homedir(): string;
            };
            const path = req("path") as {
                join(...p: string[]): string;
            };
            const dir = path.join(os.homedir(), "Downloads");
            await fs.promises.mkdir(dir, { recursive: true });
            const written: string[] = [];
            for (const f of files) {
                const out = path.join(dir, f.name);
                await fs.promises.writeFile(out, f.text, "utf8");
                written.push(out);
            }
            try {
                (req("electron") as {
                    shell: {
                        showItemInFolder(p: string): void;
                    };
                }).shell.showItemInFolder(written[0]);
            }
            catch { /* ignored */ }
            return "to your Downloads folder";
        }
        const { vault } = this.app;
        if (!vault.getAbstractFileByPath(NOTEBOOKLM_FOLDER))
            await vault.createFolder(NOTEBOOKLM_FOLDER);
        for (const f of files) {
            const out = `${NOTEBOOKLM_FOLDER}/${f.name}`;
            const text = `---\nbevia_generated: true\n---\n${f.text}`;
            const was = vault.getAbstractFileByPath(out);
            if (was instanceof TFile)
                await vault.modify(was, text);
            else
                await vault.create(out, text);
        }
        return `to the ${NOTEBOOKLM_FOLDER} folder in this vault`;
    }
    async openFrontPage(): Promise<void> {
        const adapter = this.app.vault.adapter;
        try {
            if (!(await adapter.exists("Bevia/.bevia-world.json")))
                return;
        }
        catch {
            return;
        }
        const open = () => {
            if (this.app.workspace.getActiveFile())
                return;
            void this.app.workspace.openLinkText(FRONT_PAGE, "", false);
        };
        if (await adapter.exists(FRONT_PAGE)) {
            open();
            return;
        }
        this.registerEvent(this.app.vault.on("create", (file) => { if (file.path === FRONT_PAGE)
            open(); }));
    }
    async activateView(): Promise<void> {
        await this.openSidebarView(BEVIA_NAVIGATOR_VIEW_TYPE);
    }
    async activateAskView(): Promise<void> {
        await this.openSidebarView(BEVIA_ASK_VIEW_TYPE);
    }
    async askBevia(question: string): Promise<void> {
        await this.withChat((view) => view.askQuestion(question));
    }
    async chatAbout(kind: string, id: string): Promise<void> {
        const file = this.app.workspace.getActiveFile();
        await this.withChat((view) => view.startFrom(file, kind && id ? { kind, id } : null));
    }
    graphViewShown(key: string | null): void {
        for (const leaf of this.app.workspace.getLeavesOfType(BEVIA_ASK_VIEW_TYPE))
            if (leaf.view instanceof BeviaChatView)
                leaf.view.viewShown(key);
    }
    private async withChat(act: (view: BeviaChatView) => void): Promise<void> {
        await this.activateAskView();
        const leaf = this.app.workspace.getLeavesOfType(BEVIA_ASK_VIEW_TYPE)[0];
        const view = leaf?.view;
        if (view instanceof BeviaChatView)
            act(view);
    }
    async activateHomeView(): Promise<void> {
        const { workspace } = this.app;
        const existing = workspace.getLeavesOfType(BEVIA_HOME_VIEW_TYPE);
        let leaf: WorkspaceLeaf | null;
        if (existing.length > 0) {
            leaf = existing[0];
            const view = leaf.view;
            if (view instanceof BeviaHomeView)
                view.render();
        }
        else {
            leaf = workspace.getLeaf(true);
            await leaf.setViewState({ type: BEVIA_HOME_VIEW_TYPE, active: true });
        }
        if (leaf)
            void workspace.revealLeaf(leaf);
    }
    private async openSidebarView(viewType: string): Promise<void> {
        const { workspace } = this.app;
        const existing = workspace.getLeavesOfType(viewType);
        let leaf: WorkspaceLeaf | null;
        if (existing.length > 0) {
            leaf = existing[0];
        }
        else {
            leaf = workspace.getRightLeaf(false);
            if (leaf) {
                await leaf.setViewState({ type: viewType, active: true });
            }
        }
        if (leaf) {
            void workspace.revealLeaf(leaf);
        }
    }
    private async refreshAllNavigatorViews(): Promise<void> {
        const leaves = this.app.workspace.getLeavesOfType(BEVIA_NAVIGATOR_VIEW_TYPE);
        for (const leaf of leaves) {
            const view = leaf.view;
            if (view instanceof BeviaNavigatorView) {
                await view.refresh();
            }
        }
    }
    async connectHere(): Promise<boolean> {
        const s = this.settings;
        if (s.localHost && s.localHost !== "127.0.0.1") {
            new Notice("This vault points at another device — connect it from Settings → Bevia Navigator with that device's code.");
            return false;
        }
        const own = await vaultWorld(this.app.vault.adapter);
        if (own.known) {
            if (!own.running || !own.port) {
                new Notice("This vault belongs to a World that isn't open in the Bevia app. Open that World in the app, then connect.", 10000);
                return false;
            }
            if (s.localPort !== own.port) {
                s.localPort = own.port;
                await this.saveSettings();
            }
        }
        else if (!(await engineAnswers(s.localPort))) {
            const found = await findRunningBevia();
            if (found.length === 0) {
                new Notice("The Bevia app isn't running on this computer. Open it, then try again.", 8000);
                return false;
            }
            if (found.length > 1) {
                new Notice(`Bevia is running for ${found.length} Worlds — connecting to the one on port ${found[0]}. You can change the port in settings.`, 10000);
            }
            s.localPort = found[0];
            await this.saveSettings();
        }
        const claim = await this.vaultClaim();
        const outcome = await autoPairWithLocalEngine(s.localPort, `Obsidian — ${this.app.vault.getName()}`, s.localHost, claim);
        await this.clearClaim(claim);
        if (!outcome.ok) {
            new Notice(outcome.message ?? "Couldn't connect to Bevia.", 8000);
            return false;
        }
        s.localToken = outcome.token!;
        s.localSensorId = outcome.sensor_id;
        await this.saveSettings();
        const waiting = (outcome.pending ?? []).length > 0;
        new Notice(waiting
            ? "Almost there: press Allow next to this vault in the Bevia app (Settings › Keys). Until you do, nothing reaches your World."
            : "Connected — this vault now talks to the Bevia app on this computer.", waiting ? 10000 : undefined);
        for (const leaf of this.app.workspace.getLeavesOfType(BEVIA_HOME_VIEW_TYPE)) {
            if (leaf.view instanceof BeviaHomeView)
                leaf.view.render();
        }
        void this.refreshAllNavigatorViews();
        return true;
    }
}
export interface Made {
    said: string;
    prompts: StarterPrompt[];
}
const said = (text: string, prompts: StarterPrompt[] = []): Made => ({ said: text, prompts });
const NOTHING_YET: Record<WholeWorldBrainstorm, (label: string) => string> = {
    ideas: () => "Your notebook has no Ideas yet, so there is nothing to put in the file.",
    threads: () => "Your notebook shows no unfinished threads yet, so there is nothing to put in the file.",
    tensions: () => "Your notebook shows no tensions yet, so there is nothing to put in the file.",
    stretch: (label) => (label ? `Your journal has no days in ${label}, so there is nothing to put in the file.` : "Your journal has no days yet, so there is nothing to put in the file."),
};
