import { ItemView, Notice, TFile, setIcon, type WorkspaceLeaf } from "obsidian";
import type BeviaNavigatorPlugin from "./main";
import { addChatAction, renderChatButton } from "./view";
import { ATTRIBUTION_PARTS, attributionCountsFrom, attributionShares } from "./attribution-graph";
export const BEVIA_WORLD_VIEW_TYPE = "bevia-world-tree";
const LEVELS = { worldview: "Bevia/World/Worldviews/", continent: "Bevia/World/Continents/", territory: "Bevia/World/Territories/" } as const;
export const COPYING_WORLD = "Bevia is still reading what you added. Your World appears here as soon as it understands the first things, then updates within a minute of each change.";
export async function worldMarkerPresent(plugin: BeviaNavigatorPlugin): Promise<boolean> {
    try {
        return await plugin.app.vault.adapter.exists("Bevia/.bevia-world.json");
    }
    catch {
        return false;
    }
}
export function childrenIn(resolved: Record<string, Record<string, number>>, from: string, folder: string): string[] {
    return Object.keys(resolved[from] ?? {}).filter((p) => p.startsWith(folder)).sort((a, b) => a.localeCompare(b));
}
export async function showInGraph(plugin: BeviaNavigatorPlugin, path: string): Promise<void> {
    const { workspace, vault } = plugin.app;
    const file = vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
        new Notice("That note isn't in the vault yet — Bevia writes it on its next update.");
        return;
    }
    await workspace.getLeaf(false).openFile(file);
    const existing = workspace.getLeavesOfType("localgraph")[0];
    const leaf = existing ?? workspace.getRightLeaf(false) ?? workspace.getLeaf("split");
    await leaf.setViewState({
        type: "localgraph",
        active: false,
        state: { file: path, options: { localJumps: 2, localBacklinks: true, localForelinks: true, localInterlinks: false, showTags: false, showAttachments: false, hideUnresolved: true, showOrphans: false } },
    });
    void workspace.revealLeaf(leaf);
}
export class BeviaWorldView extends ItemView {
    private graphEl: HTMLElement | null = null;
    constructor(leaf: WorkspaceLeaf, private plugin: BeviaNavigatorPlugin) { super(leaf); }
    getViewType(): string { return BEVIA_WORLD_VIEW_TYPE; }
    getDisplayText(): string { return "Your World"; }
    getIcon(): string { return "globe"; }
    async onOpen(): Promise<void> {
        addChatAction(this, this.plugin);
        this.render();
        this.registerEvent(this.app.metadataCache.on("resolved", () => this.render()));
        this.registerEvent(this.app.workspace.on("file-open", () => this.renderGraph()));
    }
    renderGraph(): void {
        const el = this.graphEl;
        if (!el)
            return;
        el.empty();
        const cache = this.app.metadataCache;
        const fm = (f: TFile | null | undefined) => (f ? cache.getFileCache(f)?.frontmatter : undefined);
        const front = this.app.vault.getMarkdownFiles().find((f) => f.path.startsWith("Bevia/") && !f.path.includes("/", 6) && fm(f)?.type === "start_here");
        const open = this.app.workspace.getActiveFile();
        const rows: Array<{
            icon: string;
            hover: string;
            counts: number[] | null;
            onclick?: () => void;
        }> = [
            { icon: "globe", hover: "Your whole World", counts: attributionCountsFrom(fm(front)), onclick: front ? () => void this.app.workspace.getLeaf(false).openFile(front) : undefined },
            { icon: "file-text", hover: open ? open.basename : "", counts: open && open !== front ? attributionCountsFrom(fm(open)) : null },
        ];
        for (const r of rows) {
            if (!r.counts)
                continue;
            const row = el.createDiv({ cls: "bevia-attr-row" });
            row.setAttr("aria-label", r.hover);
            row.title = r.hover;
            setIcon(row.createSpan({ cls: "bevia-attr-icon" }), r.icon);
            const bar = row.createDiv({ cls: "bevia-attr-bar" });
            const shares = attributionShares(r.counts);
            r.counts.forEach((n, i) => {
                if (n <= 0)
                    return;
                const part = bar.createDiv({ cls: `bevia-attr-part ${ATTRIBUTION_PARTS[i].cls}` });
                part.style.width = `${shares[i]}%`;
                part.title = `${ATTRIBUTION_PARTS[i].hover}: ${n.toLocaleString()}`;
                part.setAttr("aria-label", part.title);
            });
            if (r.onclick) {
                row.addClass("bevia-attr-click");
                row.onclick = r.onclick;
            }
        }
    }
    render(): void {
        const el = this.contentEl;
        el.empty();
        el.addClass("bevia-world-tree");
        el.createEl("h4", { text: "Your World" });
        renderChatButton(el.createDiv({ cls: "bevia-world-chat" }), this.plugin);
        el.createEl("p", { cls: "bevia-world-hint", text: "Click any part of your World to open it with its graph beside it." });
        this.graphEl = el.createDiv({ cls: "bevia-attr" });
        this.renderGraph();
        const resolved = this.app.metadataCache.resolvedLinks;
        const worldviews = this.app.vault.getMarkdownFiles().map((f) => f.path).filter((p) => p.startsWith(LEVELS.worldview)).sort((a, b) => a.localeCompare(b));
        if (worldviews.length === 0) {
            const empty = el.createEl("p", { text: "No Worldviews yet. Bevia writes them here as it reads your sources." });
            const anyWorldNote = this.app.vault.getMarkdownFiles().some((f) => f.path.startsWith("Bevia/World/") && !f.name.startsWith("."));
            if (!anyWorldNote)
                void worldMarkerPresent(this.plugin).then((on) => { if (on)
                    empty.setText(COPYING_WORLD); });
            return;
        }
        const name = (p: string) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/, "");
        const row = (parent: HTMLElement, path: string, kind: string, kids: string[], childFolder: string | null) => {
            const item = parent.createDiv({ cls: `bevia-world-item bevia-world-${kind}` });
            const line = item.createDiv({ cls: "bevia-world-line" });
            const twist = line.createSpan({ cls: "bevia-world-twist", text: kids.length ? "▸" : " " });
            const label = line.createSpan({ cls: "bevia-world-label", text: name(path) });
            line.createSpan({ cls: "bevia-world-count", text: kids.length ? ` ${kids.length}` : "" });
            label.title = `Open ${name(path)} with its graph`;
            label.onclick = () => void showInGraph(this.plugin, path);
            const box = item.createDiv({ cls: "bevia-world-children" });
            box.hide();
            let built = false;
            twist.onclick = () => {
                if (!kids.length)
                    return;
                if (!built && childFolder) {
                    for (const k of kids) {
                        const grand = childFolder === LEVELS.continent ? childrenIn(resolved, k, LEVELS.territory) : [];
                        row(box, k, childFolder === LEVELS.continent ? "continent" : "territory", grand, childFolder === LEVELS.continent ? LEVELS.territory : null);
                    }
                    built = true;
                }
                const open = box.isShown();
                if (open)
                    box.hide();
                else
                    box.show();
                twist.setText(open ? "▸" : "▾");
            };
        };
        for (const wv of worldviews)
            row(el, wv, "worldview", childrenIn(resolved, wv, LEVELS.continent), LEVELS.continent);
    }
}
