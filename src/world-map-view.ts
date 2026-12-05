import { isBeviaCopy } from "./locked-notes";
import { ItemView, Notice, TFile, type WorkspaceLeaf } from "obsidian";
import type BeviaNavigatorPlugin from "./main";
import { addChatAction } from "./view";
import * as worldMapRuntime from "world-map-runtime";
import type { WorldMapApi, WorldMapHandle, WorldMapNote } from "./world-map-source";
import { COPYING_WORLD, worldMarkerPresent } from "./world-view";
export const BEVIA_WORLD_MAP_VIEW_TYPE = "bevia-world-map";
export class BeviaWorldMapView extends ItemView {
    private map: WorldMapHandle | null = null;
    private timer: number | null = null;
    constructor(leaf: WorkspaceLeaf, private plugin: BeviaNavigatorPlugin) { super(leaf); }
    getViewType(): string { return BEVIA_WORLD_MAP_VIEW_TYPE; }
    getDisplayText(): string { return "The World map"; }
    getIcon(): string { return "map"; }
    private notes(): Record<string, WorldMapNote> {
        const out: Record<string, WorldMapNote> = {};
        for (const f of this.app.vault.getMarkdownFiles()) {
            if (isBeviaCopy(f.path))
                continue;
            const c = this.app.metadataCache.getFileCache(f);
            if (c?.frontmatter)
                out[f.path] = c;
        }
        return out;
    }
    private resolve = (link: string, from: string): string | null => this.app.metadataCache.getFirstLinkpathDest(String(link ?? "").split("#")[0].split("|")[0], from)?.path ?? null;
    async onOpen(): Promise<void> {
        addChatAction(this, this.plugin);
        const el = this.contentEl;
        el.empty();
        el.addClass("bevia-world-map");
        const copying = await worldMarkerPresent(this.plugin);
        this.map = (worldMapRuntime as unknown as WorldMapApi).bwmMount(el, {
            files: this.notes(),
            resolve: this.resolve,
            open: (path) => {
                const file = this.app.vault.getAbstractFileByPath(path);
                if (!(file instanceof TFile)) {
                    new Notice("That note isn't in the vault yet — Bevia writes it on its next update.");
                    return;
                }
                void this.app.workspace.getLeaf("tab").openFile(file);
            },
            empty: copying ? COPYING_WORLD : "No World in this vault yet. In the Bevia app, turn on this vault for a World; its map draws here.",
        });
        this.registerEvent(this.app.metadataCache.on("resolved", () => {
            if (this.timer !== null)
                window.clearTimeout(this.timer);
            this.timer = window.setTimeout(() => { this.timer = null; this.map?.setFiles(this.notes(), this.resolve); }, 1500);
        }));
    }
    async onClose(): Promise<void> {
        if (this.timer !== null)
            window.clearTimeout(this.timer);
        this.map?.destroy();
        this.map = null;
    }
}
