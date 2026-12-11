import { STILL_READING_LINE, isBeviaCopy } from "./locked-notes";
import { GRAPH_RECIPES, applyGraphRecipe, currentGraphRecipe } from "./graph-recipes";
import { FileSystemAdapter, FuzzySuggestModal, ItemView, TFile, WorkspaceLeaf, type App } from "obsidian";
import type BeviaNavigatorPlugin from "./main";
import type { Made } from "./main";
import { COPYING_WORLD, worldMarkerPresent } from "./world-view";
import { BRAINSTORM, IDEAS_FOLDER, PLACES_FOLDER, journalDayOf, stretchOf } from "./notebooklm";
export const BEVIA_NAVIGATOR_VIEW_TYPE = "bevia-navigator-view";
const ROOT = "Bevia/";
const SHOWN = 8;
type Kind = "matter" | "territory" | "continent" | "worldview" | "source" | "person" | "place" | "thing";
const KINDS: readonly Kind[] = ["matter", "territory", "continent", "worldview", "source", "person", "place", "thing"];
const REGION_KINDS: readonly Kind[] = ["territory", "continent", "worldview"];
const NAME_KINDS: readonly Kind[] = ["person", "place", "thing"];
const LABEL: Record<Kind, [
    string,
    string
]> = {
    matter: ["understanding", "understandings"],
    territory: ["territory", "territories"],
    continent: ["continent", "continents"],
    worldview: ["worldview", "worldviews"],
    source: ["source", "sources"],
    person: ["person", "people"],
    place: ["place", "places"],
    thing: ["thing", "things"],
};
const count = (n: number, k: Kind): string => `${n} ${LABEL[k][n === 1 ? 0 : 1]}`;
interface WorldIndex {
    kindOf: Map<string, Kind>;
    byKind: Map<Kind, TFile[]>;
    out: (path: string) => string[];
    into: (path: string) => string[];
}
export const CHAT_BUTTON_LABEL = "Chat with your World";
export const CHAT_BUTTON_TITLE = "Ask about your World or think something through with Coach. Starts from the note you have open.";
export function renderChatButton(parent: HTMLElement, plugin: BeviaNavigatorPlugin, cta = true): HTMLButtonElement {
    const b = parent.createEl("button", { cls: cta ? "mod-cta bevia-chat-open" : "bevia-chat-open", text: CHAT_BUTTON_LABEL, attr: { title: CHAT_BUTTON_TITLE } });
    b.onclick = () => void plugin.activateAskView();
    return b;
}
export function addChatAction(view: ItemView, plugin: BeviaNavigatorPlugin): void {
    view.addAction("messages-square", CHAT_BUTTON_LABEL, () => void plugin.activateAskView());
}
export function renderGraphButtons(wrap: HTMLElement, plugin: BeviaNavigatorPlugin): void {
    const world = wrap.createDiv({ cls: "bevia-nav-graph-row" });
    renderChatButton(world, plugin);
    const row = wrap.createDiv({ cls: "bevia-nav-graph-row" });
    row.createEl("p", { cls: "bevia-nav-muted", text: "See the graph as" });
    const buttons = new Map<string, HTMLButtonElement>();
    const key = wrap.createDiv({ cls: "bevia-nav-legend" });
    const countOf = (query: string): number => {
        const files = plugin.app.vault.getMarkdownFiles();
        const path = /^path:"([^"]+)"$/.exec(query)?.[1];
        if (path)
            return files.filter((f) => f.path.startsWith(`${path}/`) || f.path === `${path}.md` || f.path.startsWith(`${path} (part `)).length;
        const tag = /^tag:#(\S+)$/.exec(query)?.[1];
        if (!tag)
            return 0;
        return files.filter((f) => { const t: unknown = plugin.app.metadataCache.getFileCache(f)?.frontmatter?.tags; return Array.isArray(t) && t.includes(tag); }).length;
    };
    const drawKey = (recipeKey: string | null) => {
        key.empty();
        const r = GRAPH_RECIPES.find((x) => x.key === recipeKey);
        if (!r?.legend)
            return;
        r.groups.forEach((g, i) => {
            const label = r.legend?.[i];
            if (!label)
                return;
            const n = countOf(g.query);
            const line = key.createDiv({ cls: "bevia-nav-legend-row" });
            const dot = line.createSpan({ cls: "bevia-nav-legend-dot" });
            dot.style.background = `#${g.color.rgb.toString(16).padStart(6, "0")}`;
            line.createSpan({ text: `${label} · ${n.toLocaleString()}` });
            if (n === 0)
                line.addClass("bevia-nav-muted");
        });
    };
    const mark = (k: string | null) => { for (const [kk, b] of buttons)
        b.toggleClass("is-active", kk === k); drawKey(k); };
    for (const recipe of GRAPH_RECIPES) {
        const b = row.createEl("button", { text: recipe.label, attr: { title: recipe.desc } });
        buttons.set(recipe.key, b);
        b.onclick = () => { mark(recipe.key); void applyGraphRecipe(plugin, recipe.key).then(() => plugin.graphViewShown(recipe.key)); };
    }
    void currentGraphRecipe(plugin).then(mark);
    if (plugin.isStillReadingVault()) {
        const line = wrap.createEl("p", { cls: "bevia-nav-muted bevia-nav-reading", text: STILL_READING_LINE });
        wrap.prepend(line);
        const held = [...buttons.values()];
        for (const b of held)
            b.disabled = true;
        const timer = window.setInterval(() => {
            if (!wrap.isConnected) {
                window.clearInterval(timer);
                return;
            }
            if (plugin.isStillReadingVault())
                return;
            window.clearInterval(timer);
            line.remove();
            for (const b of held)
                b.disabled = false;
        }, 2000);
    }
}
export class BeviaNavigatorView extends ItemView {
    plugin: BeviaNavigatorPlugin;
    constructor(leaf: WorkspaceLeaf, plugin: BeviaNavigatorPlugin) {
        super(leaf);
        this.plugin = plugin;
    }
    getViewType(): string {
        return BEVIA_NAVIGATOR_VIEW_TYPE;
    }
    getDisplayText(): string {
        return "What Bevia found";
    }
    getIcon(): string {
        return "compass";
    }
    async onOpen(): Promise<void> {
        addChatAction(this, this.plugin);
        await this.refresh();
    }
    async onClose(): Promise<void> { }
    async refresh(): Promise<void> {
        const container = (this.containerEl.children[1] ?? this.containerEl) as HTMLElement;
        container.empty();
        container.addClass("bevia-navigator");
        const wrap = container.createDiv({ cls: "bevia-nav-wrap" }) as HTMLElement;
        const world = this.index();
        if (world.kindOf.size === 0)
            return await this.renderNoWorldYet(wrap);
        this.graphRow(wrap);
        const active = this.app.workspace.getActiveFile();
        if (!active || active.extension !== "md")
            return this.renderOverview(wrap, world);
        const kind = world.kindOf.get(active.path);
        if (kind)
            return this.renderWorldNote(wrap, active, kind, world);
        if (active.path.startsWith(PLACES_FOLDER))
            return this.renderPlace(wrap, active);
        if (active.path.startsWith(IDEAS_FOLDER))
            return this.renderIdea(wrap, active);
        const day = journalDayOf(active.path);
        if (day)
            return this.renderDay(wrap, day);
        if (active.path.startsWith(ROOT))
            return this.renderOverview(wrap, world);
        const sources = this.sourcesOf(active, world);
        if (sources.length === 0)
            return this.renderNothingYet(wrap, active);
        await this.renderFound(wrap, active, sources, world);
    }
    rerenderFromCache(): void {
        void this.refresh();
    }
    private index(): WorldIndex {
        const kindOf = new Map<string, Kind>();
        const byKind = new Map<Kind, TFile[]>();
        for (const file of this.app.vault.getMarkdownFiles()) {
            if (!file.path.startsWith(ROOT) || isBeviaCopy(file.path))
                continue;
            const t: unknown = this.app.metadataCache.getFileCache(file)?.frontmatter?.type;
            if (typeof t !== "string" || !(KINDS as readonly string[]).includes(t))
                continue;
            kindOf.set(file.path, t as Kind);
            const list = byKind.get(t as Kind) ?? [];
            list.push(file);
            byKind.set(t as Kind, list);
        }
        const resolved = this.app.metadataCache.resolvedLinks;
        const inbound = new Map<string, string[]>();
        for (const from of kindOf.keys()) {
            for (const to of Object.keys(resolved[from] ?? {})) {
                if (to === from || !kindOf.has(to))
                    continue;
                const list = inbound.get(to) ?? [];
                list.push(from);
                inbound.set(to, list);
            }
        }
        return {
            kindOf,
            byKind,
            out: (p) => Object.keys(resolved[p] ?? {}).filter((to) => to !== p && kindOf.has(to)),
            into: (p) => inbound.get(p) ?? [],
        };
    }
    private sourcesOf(file: TFile, world: WorldIndex): TFile[] {
        const adapter = this.app.vault.adapter;
        const abs = adapter instanceof FileSystemAdapter ? `${adapter.getBasePath()}/${file.path}` : null;
        return (world.byKind.get("source") ?? []).filter((s) => {
            const a: unknown = this.app.metadataCache.getFileCache(s)?.frontmatter?.address;
            if (typeof a !== "string")
                return false;
            return a === file.path || a === abs || (a.startsWith("vault:") && a.endsWith(`:${file.path}`));
        });
    }
    private ofKind(paths: Iterable<string>, kinds: readonly Kind[], world: WorldIndex): string[] {
        const seen = new Set<string>();
        for (const p of paths)
            if (kinds.includes(world.kindOf.get(p) as Kind))
                seen.add(p);
        return [...seen];
    }
    private titleOf(path: string): string {
        const f = this.app.vault.getAbstractFileByPath(path);
        if (!(f instanceof TFile))
            return path;
        const cache = this.app.metadataCache.getFileCache(f);
        const label: unknown = cache?.frontmatter?.label;
        if (typeof label === "string" && label.trim())
            return label.trim();
        const h = cache?.headings?.find((x) => x.level === 1)?.heading;
        return h?.trim() || f.basename;
    }
    private async statedCount(path: string): Promise<number | null> {
        const f = this.app.vault.getAbstractFileByPath(path);
        if (!(f instanceof TFile))
            return null;
        try {
            const m = (await this.app.vault.cachedRead(f)).match(/^(\d+) understandings? /m);
            return m ? Number(m[1]) : null;
        }
        catch {
            return null;
        }
    }
    private eyebrow(parent: HTMLElement, label: string): void {
        parent.createDiv({ cls: "bevia-label", text: label });
    }
    private list(parent: HTMLElement, heading: string, paths: string[], world: WorldIndex, total?: number): void {
        if (paths.length === 0)
            return;
        parent.createEl("h4", { text: heading });
        const ul = parent.createEl("ul", { cls: "bevia-nav-list" });
        for (const p of paths.slice(0, SHOWN)) {
            const li = ul.createEl("li");
            const a = li.createEl("a", { text: this.titleOf(p), href: "#" });
            a.onclick = (e) => {
                e.preventDefault();
                void this.app.workspace.openLinkText(p, "", false);
            };
            const k = world.kindOf.get(p);
            if (k && k !== "matter")
                li.createSpan({ cls: "bevia-nav-kind", text: ` — ${LABEL[k][0]}` });
        }
        const all = Math.max(total ?? 0, paths.length);
        if (all > SHOWN)
            ul.createEl("li", { cls: "bevia-nav-muted", text: `…and ${all - SHOWN} more` });
    }
    private lines(parent: HTMLElement, heading: string, items: string[], total: number): void {
        if (items.length === 0)
            return;
        parent.createEl("h4", { text: heading });
        const ul = parent.createEl("ul", { cls: "bevia-nav-list" });
        for (const t of items.slice(0, SHOWN))
            ul.createEl("li", { text: t });
        const all = Math.max(total, items.length);
        if (all > SHOWN)
            ul.createEl("li", { cls: "bevia-nav-muted", text: `…and ${all - SHOWN} more` });
    }
    private async linesOf(path: string): Promise<string[]> {
        const f = this.app.vault.getAbstractFileByPath(path);
        if (!(f instanceof TFile))
            return [];
        try {
            const body = (await this.app.vault.cachedRead(f)).replace(/^---\n[\s\S]*?\n---\n/, "");
            return body
                .split("\n")
                .filter((l) => l.startsWith("- ") && !l.startsWith("- …"))
                .map((l) => l.slice(2).replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, "$1").replace(/\[\[([^\]]+)\]\]/g, "$1").trim());
        }
        catch {
            return [];
        }
    }
    private axis(parent: HTMLElement, label: string, value: unknown): void {
        const vals = (Array.isArray(value) ? value : [value]).map(String).filter((v) => v && v !== "unestablished" && v !== "undefined");
        if (vals.length === 0)
            return;
        const p = parent.createEl("p", { cls: "bevia-nav-muted" });
        p.createEl("b", { text: `${label}: ` });
        p.appendText(vals.slice(0, 3).join(" · ") + (vals.length > 3 ? ` · +${vals.length - 3}` : ""));
    }
    private askButton(parent: HTMLElement, question: string, cta = true): void {
        const b = parent.createEl("button", { text: "Ask about this", cls: cta ? "mod-cta" : "" });
        b.onclick = () => void this.plugin.askBevia(question);
    }
    private pageButtons(parent: HTMLElement, question: string, file: TFile, covers = "This page and everything under it on the map", meet = false): void {
        const row = parent.createDiv({ cls: "bevia-nav-actions" });
        this.askButton(row, question);
        const said = this.saidLine(parent);
        this.fileButton(row, said, "Make a NotebookLM file", `${covers}, as one file to add to NotebookLM.`, () => this.plugin.makeNotebookLMFile(file));
        if (meet) {
            const b = row.createEl("button", { text: "Where it meets another area" });
            b.title = "Pick a second area: one file with what the two share, then both in full.";
            b.onclick = () => new AreaPicker(this.app, file, this.areasOtherThan(file), (other) => {
                said.setText("Making the file…");
                void this.plugin.makeMeetFile(file, other).then((m) => this.showMade(said, m));
            }).open();
        }
    }
    private saidLine(parent: HTMLElement): HTMLElement {
        return parent.createDiv({ cls: "bevia-nav-muted bevia-nav-said", attr: { role: "status" } });
    }
    private showMade(said: HTMLElement, m: Made): void {
        said.empty();
        said.createEl("p", { text: m.said });
        if (!m.prompts.length)
            return;
        said.createEl("p", { text: "To try in NotebookLM:" });
        for (const p of m.prompts) {
            const row = said.createDiv({ cls: "bevia-nav-prompt", attr: { style: "display:flex;gap:8px;align-items:flex-start;margin:4px 0" } });
            row.createSpan({ text: `${p.feature}: ${p.ask}`, attr: { style: "flex:1" } });
            const b = row.createEl("button", { text: "Copy" });
            b.title = "Copy this to paste into NotebookLM.";
            b.onclick = async () => {
                await navigator.clipboard.writeText(p.ask);
                b.setText("Copied");
                window.setTimeout(() => b.setText("Copy"), 1500);
            };
        }
    }
    private fileButton(row: HTMLElement, said: HTMLElement, text: string, title: string, make: () => Promise<Made>, cta = false): void {
        const b = row.createEl("button", { text, cls: cta ? "mod-cta" : "" });
        b.title = title;
        b.onclick = async () => {
            b.disabled = true;
            said.setText("Making the file…");
            try {
                this.showMade(said, await make());
            }
            finally {
                b.disabled = false;
            }
        };
    }
    private brainstormButtons(wrap: HTMLElement, kinds: ReadonlyArray<"ideas" | "threads" | "tensions">): void {
        const row = wrap.createDiv({ cls: "bevia-nav-actions" });
        const said = this.saidLine(wrap);
        for (const k of kinds)
            this.fileButton(row, said, BRAINSTORM[k].name, BRAINSTORM[k].forLine(""), () => this.plugin.makeBrainstorm(k));
    }
    private areasOtherThan(file: TFile): TFile[] {
        const kinds = ["worldview", "continent", "territory"];
        return this.app.vault.getMarkdownFiles().filter((f) => f.path !== file.path && kinds.includes(String(this.app.metadataCache.getFileCache(f)?.frontmatter?.type ?? "")));
    }
    private renderIdea(wrap: HTMLElement, file: TFile): void {
        this.eyebrow(wrap, "Idea");
        wrap.createEl("h3", { text: this.titleOf(file.path) });
        wrap.createEl("p", { cls: "bevia-nav-muted", text: "Brainstorm with your Ideas in NotebookLM. The file saves to your Downloads folder." });
        this.brainstormButtons(wrap, ["ideas", "threads"]);
    }
    private renderDay(wrap: HTMLElement, day: string): void {
        this.eyebrow(wrap, "Journal");
        wrap.createEl("h3", { text: day });
        wrap.createEl("p", { cls: "bevia-nav-muted", text: "Make a NotebookLM file of your journal around this day." });
        const row = wrap.createDiv({ cls: "bevia-nav-actions" });
        const said = this.saidLine(wrap);
        for (const unit of ["week", "month", "quarter"] as const) {
            this.fileButton(row, said, `This ${unit}`, `Your journal for ${stretchOf(day, unit).label}.`, () => this.plugin.makeBrainstorm("stretch", { day, unit }));
        }
    }
    private renderPlace(wrap: HTMLElement, file: TFile): void {
        this.eyebrow(wrap, "Where it came from");
        const title = this.titleOf(file.path);
        wrap.createEl("h3", { text: title });
        wrap.createEl("p", { cls: "bevia-nav-muted", text: "Make a NotebookLM file of everything Bevia read from here, and nothing from anywhere else." });
        this.pageButtons(wrap, `What does my World say about "${title}"?`, file, "Everything read from this place");
    }
    private async renderNoWorldYet(wrap: HTMLElement): Promise<void> {
        this.eyebrow(wrap, "Bevia");
        renderChatButton(wrap.createDiv({ cls: "bevia-nav-graph-row" }), this.plugin);
        if (await worldMarkerPresent(this.plugin)) {
            wrap.createEl("h3", { text: "Reading your World" });
            wrap.createEl("p", { cls: "bevia-nav-muted", text: COPYING_WORLD });
            return;
        }
        wrap.createEl("h3", { text: "Your World isn't in this vault yet" });
        wrap.createEl("p", {
            cls: "bevia-nav-muted",
            text: "When the Bevia app on this computer writes your World here, a Bevia/ folder appears: what was understood, " +
                "who and what it names, and where it came from. Then this panel shows what Bevia found in the note you're reading.",
        });
        const btn = wrap.createEl("button", { text: "Open Bevia Home", cls: "mod-cta" });
        btn.onclick = () => void this.plugin.activateHomeView();
    }
    private renderOverview(wrap: HTMLElement, world: WorldIndex): void {
        this.eyebrow(wrap, "Your World");
        wrap.createEl("h3", { text: "In this vault" });
        const parts = KINDS.map((k) => [k, world.byKind.get(k)?.length ?? 0] as const)
            .filter(([, n]) => n > 0)
            .map(([k, n]) => count(n, k));
        wrap.createEl("p", { cls: "bevia-nav-muted", text: parts.join(" · ") });
        wrap.createEl("p", { cls: "bevia-nav-muted", text: "Open any note to see what Bevia found in it." });
        const row = wrap.createDiv({ cls: "bevia-nav-actions" });
        const said = this.saidLine(wrap);
        this.fileButton(row, said, "Make a NotebookLM file of my whole World", "Every Worldview with everything under it, as files to add to NotebookLM.", () => this.plugin.makeWholeWorldNotebookLM());
        wrap.createEl("p", { cls: "bevia-nav-muted", text: "Or a file to brainstorm with:" });
        this.brainstormButtons(wrap, ["ideas", "threads", "tensions"]);
    }
    private graphRow(wrap: HTMLElement): void {
        renderGraphButtons(wrap, this.plugin);
    }
    private async renderFound(wrap: HTMLElement, file: TFile, sources: TFile[], world: WorldIndex): Promise<void> {
        this.eyebrow(wrap, "What Bevia found");
        const matter = this.ofKind(sources.flatMap((s) => world.out(s.path)), ["matter"], world);
        let total = matter.length;
        for (const s of sources)
            total = Math.max(total, (await this.statedCount(s.path)) ?? 0);
        wrap.createEl("h3", { text: total === 0 ? "Read — nothing found to keep yet" : `${count(total, "matter")} in this note` });
        if (matter.length > 0)
            this.list(wrap, "Understood", matter, world, total);
        else
            this.lines(wrap, "Understood", (await Promise.all(sources.map((s) => this.linesOf(s.path)))).flat(), total);
        const holders = [...matter.flatMap((m) => world.into(m)), ...sources.flatMap((s) => world.into(s.path))];
        this.list(wrap, "Names", this.ofKind(holders, NAME_KINDS, world), world);
        const regions = this.ofKind([...matter.flatMap((m) => world.out(m)), ...holders], REGION_KINDS, world);
        this.list(wrap, "Sits in", regions, world);
        this.askButton(wrap, `What does my World say about "${file.basename}"?`);
    }
    private renderNothingYet(wrap: HTMLElement, file: TFile): void {
        this.eyebrow(wrap, "Bevia");
        wrap.createEl("h3", { text: "Nothing found in this note yet" });
        wrap.createEl("p", {
            cls: "bevia-nav-muted",
            text: `Either "${file.basename}" hasn't been read yet, or it was read and Bevia found nothing in it to keep. ` +
                "To have Bevia read your notes, open Bevia Home and press Read this vault.",
        });
    }
    private async renderWorldNote(wrap: HTMLElement, file: TFile, kind: Kind, world: WorldIndex): Promise<void> {
        this.eyebrow(wrap, LABEL[kind][0][0].toUpperCase() + LABEL[kind][0].slice(1));
        const fm = this.app.metadataCache.getFileCache(file)?.frontmatter ?? {};
        const title = this.titleOf(file.path);
        wrap.createEl("h3", { text: title });
        if (kind === "matter") {
            this.axis(wrap, "Who", fm.who);
            this.axis(wrap, "When", fm.when);
            this.axis(wrap, "Where", fm.where);
            const into = world.into(file.path);
            this.list(wrap, "From", this.ofKind(into, ["source"], world), world);
            this.list(wrap, "Names", this.ofKind(into, NAME_KINDS, world), world);
            this.list(wrap, "Sits in", this.ofKind(world.out(file.path), REGION_KINDS, world), world);
            this.pageButtons(wrap, `Tell me more about: ${title}`, file);
            return;
        }
        if (REGION_KINDS.includes(kind)) {
            const out = world.out(file.path);
            const into = world.into(file.path);
            const members = this.ofKind(out, ["matter"], world);
            const held = Array.isArray(fm.members) && kind === "territory" ? fm.members.length : members.length;
            if (held > 0)
                wrap.createEl("p", { cls: "bevia-nav-muted", text: `Holds ${count(held, "matter")}${members.length === 0 ? ", listed in this note" : ""}.` });
            this.list(wrap, "Part of", this.ofKind(into, REGION_KINDS, world), world);
            this.list(wrap, "Contains", this.ofKind(out, REGION_KINDS, world), world);
            this.list(wrap, "Understood here", members, world);
            this.pageButtons(wrap, `What does my World say about "${title}"?`, file, undefined, true);
            return;
        }
        if (kind === "source")
            this.axis(wrap, "Address", fm.address);
        if (Array.isArray(fm.aliases))
            this.axis(wrap, "Also called", fm.aliases);
        const matter = this.ofKind(world.out(file.path), ["matter"], world);
        const total = (await this.statedCount(file.path)) ?? matter.length;
        if (matter.length > 0)
            this.list(wrap, kind === "source" ? "Understood from it" : "Named in", matter, world, total);
        else if (total > 0)
            wrap.createEl("p", { cls: "bevia-nav-muted", text: `${count(total, "matter")}, listed in this note.` });
        if (kind === "source")
            this.list(wrap, "Sits in", this.ofKind(world.into(file.path), REGION_KINDS, world), world);
        this.pageButtons(wrap, `What does my World say about "${title}"?`, file);
    }
}
class AreaPicker extends FuzzySuggestModal<TFile> {
    constructor(app: App, private from: TFile, private areas: TFile[], private chosen: (f: TFile) => void) {
        super(app);
        this.setPlaceholder(`Where does "${from.basename}" meet… (type an area's name)`);
    }
    getItems(): TFile[] { return this.areas; }
    getItemText(f: TFile): string { return f.basename; }
    onChooseItem(f: TFile): void { this.chosen(f); }
}
