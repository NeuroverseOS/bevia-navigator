import { Notice } from "obsidian";
import type BeviaNavigatorPlugin from "./main";
import { GRAPH_RECIPES, type GraphRecipe } from "./graph-recipe-data";
export { GRAPH_RECIPES, type GraphRecipe };
const graphConfigPath = (plugin: BeviaNavigatorPlugin): string => `${plugin.app.vault.configDir}/graph.json`;
let chosenRecipe: string | null = null;
export async function currentGraphRecipe(plugin: BeviaNavigatorPlugin): Promise<string | null> {
    if (chosenRecipe)
        return chosenRecipe;
    try {
        const adapter = plugin.app.vault.adapter;
        if (!(await adapter.exists(graphConfigPath(plugin))))
            return null;
        const config = JSON.parse(await adapter.read(graphConfigPath(plugin))) as Record<string, unknown>;
        const groups = JSON.stringify(config.colorGroups ?? []);
        const hit = GRAPH_RECIPES.find((r) => (r.search ?? "") === (config.search ?? "") && JSON.stringify(r.groups) === groups);
        return hit?.key ?? null;
    }
    catch {
        return null;
    }
}
export async function applyGraphRecipe(plugin: BeviaNavigatorPlugin, recipeKey: string): Promise<void> {
    const recipe = GRAPH_RECIPES.find((r) => r.key === recipeKey);
    if (!recipe) {
        new Notice(`Bevia: unknown graph recipe "${recipeKey}".`);
        return;
    }
    if (recipe.needsFolder && !plugin.app.vault.getMarkdownFiles().some((f) => f.path.startsWith(recipe.needsFolder!) && !f.basename.startsWith("."))) {
        new Notice(`Bevia: ${recipe.emptySays ?? "nothing to show yet."}`, 8000);
        return;
    }
    const adapter = plugin.app.vault.adapter;
    let config: Record<string, unknown> = {};
    try {
        if (await adapter.exists(graphConfigPath(plugin))) {
            const raw = await adapter.read(graphConfigPath(plugin));
            config = JSON.parse(raw) as Record<string, unknown>;
        }
    }
    catch {
        config = {};
    }
    config.colorGroups = recipe.groups;
    config.search = recipe.search ?? "";
    config.showOrphans = recipe.showOrphans ?? true;
    try {
        await adapter.write(graphConfigPath(plugin), JSON.stringify(config, null, 2));
    }
    catch (e) {
        new Notice(`Bevia: couldn't update the graph view (${(e as Error).message}).`);
        return;
    }
    chosenRecipe = recipe.key;
    try {
        const core = (plugin.app as unknown as {
            internalPlugins?: {
                getPluginById?: (id: string) => {
                    instance?: {
                        options?: Record<string, unknown>;
                        saveOptions?: () => void;
                    };
                } | null;
            };
        }).internalPlugins?.getPluginById?.("graph")?.instance;
        if (core) {
            core.options = { ...(core.options ?? {}), ...config };
            core.saveOptions?.();
        }
    }
    catch { /* ignored */ }
    const mainArea = plugin.app.workspace.rootSplit as unknown;
    const allGraphs = plugin.app.workspace.getLeavesOfType("graph");
    const graphs = allGraphs.filter((leaf) => (leaf.getRoot() as unknown) === mainArea);
    for (const leaf of allGraphs)
        if (!graphs.includes(leaf)) {
            try {
                leaf.detach();
            }
            catch { /* ignored */ }
        }
    for (const leaf of graphs) {
        try {
            const engine = (leaf.view as unknown as {
                dataEngine?: {
                    setOptions?: (o: Record<string, unknown>) => void;
                };
            }).dataEngine;
            engine?.setOptions?.(config);
        }
        catch { /* ignored */ }
    }
    let live = false;
    if (graphs.length === 0) {
        await plugin.app.workspace.getLeaf("tab").setViewState({ type: "graph", active: true });
        live = true;
    }
    else {
        for (const leaf of graphs) {
            try {
                await leaf.setViewState({ type: "empty" });
                await leaf.setViewState({ type: "graph", active: leaf === graphs[0] });
                live = true;
            }
            catch { /* ignored */ }
        }
        void plugin.app.workspace.revealLeaf(graphs[0]);
    }
    new Notice(live ? `Bevia: the graph shows ${recipe.label.toLowerCase()}.` : `Bevia: graph set to ${recipe.label.toLowerCase()}. Reopen the graph to see it.`);
}
