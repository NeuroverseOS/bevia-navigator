import { Platform, requestUrl, type DataAdapter } from "obsidian";
const APP_IDS = ["com.bevia.capture", "com.bevia.capture.acceptance"];
type NodeFs = {
    readdirSync(p: string): string[];
    readFileSync(p: string, enc: string): string;
    existsSync(p: string): boolean;
};
function nodeRequire<T>(name: string): T | null {
    try {
        const req = (window as unknown as {
            require?: (n: string) => unknown;
        }).require;
        return req ? (req(name) as T) : null;
    }
    catch {
        return null;
    }
}
function dataRoots(home: string): string[] {
    if (Platform.isMacOS)
        return APP_IDS.map((id) => `${home}/Library/Application Support/${id}`);
    if (Platform.isWin) {
        const appData = (window as unknown as {
            process?: {
                env?: Record<string, string>;
            };
        }).process?.env?.APPDATA ?? `${home}\\AppData\\Roaming`;
        return APP_IDS.map((id) => `${appData}\\${id}`);
    }
    return APP_IDS.map((id) => `${home}/.local/share/${id}`);
}
function pinnedPorts(): number[] {
    if (!Platform.isDesktopApp)
        return [];
    const fs = nodeRequire<NodeFs>("fs");
    const os = nodeRequire<{
        homedir(): string;
    }>("os");
    if (!fs || !os)
        return [];
    const sep = Platform.isWin ? "\\" : "/";
    const files: string[] = [];
    for (const root of dataRoots(os.homedir())) {
        if (!fs.existsSync(root))
            continue;
        files.push(`${root}${sep}local-engine${sep}engine-port`);
        const worlds = `${root}${sep}worlds`;
        try {
            for (const w of fs.readdirSync(worlds))
                files.push(`${worlds}${sep}${w}${sep}engine-port`);
        }
        catch { /* ignored */ }
    }
    const ports = new Set<number>();
    for (const f of files) {
        try {
            const n = parseInt(fs.readFileSync(f, "utf8").trim(), 10);
            if (Number.isFinite(n) && n >= 1024 && n <= 65535)
                ports.add(n);
        }
        catch { /* ignored */ }
    }
    return [...ports];
}
export async function engineAnswers(port: number): Promise<boolean> {
    if (!port)
        return false;
    try {
        const res = await requestUrl({ url: `http://127.0.0.1:${port}/health`, method: "GET", throw: false });
        return res.status === 200 && (res.json as {
            service?: string;
        })?.service === "bevia-local";
    }
    catch {
        return false;
    }
}
export async function findRunningBevia(): Promise<number[]> {
    const ports = pinnedPorts();
    const live = await Promise.all(ports.map(async (p) => ((await engineAnswers(p)) ? p : 0)));
    return live.filter((p) => p > 0);
}
export async function vaultWorld(adapter: DataAdapter): Promise<{
    known: boolean;
    port: number | null;
    running: boolean;
}> {
    let marker: {
        app?: unknown;
        world_dir?: unknown;
    } | null = null;
    try {
        marker = JSON.parse(await adapter.read("Bevia/.bevia-world.json")) as {
            app?: unknown;
            world_dir?: unknown;
        };
    }
    catch {
        return { known: false, port: null, running: false };
    }
    if (!marker || typeof marker.app !== "string" || typeof marker.world_dir !== "string" || !Platform.isDesktopApp)
        return { known: false, port: null, running: false };
    if (!/^[A-Za-z0-9.-]+$/.test(marker.app) || marker.world_dir.includes(".."))
        return { known: false, port: null, running: false };
    const fs = nodeRequire<NodeFs>("fs");
    const os = nodeRequire<{
        homedir(): string;
    }>("os");
    if (!fs || !os)
        return { known: true, port: null, running: false };
    const root = dataRoots(os.homedir()).find((r) => r.endsWith(marker.app as string)) ??
        dataRoots(os.homedir())[0].replace(/[^/\\]+$/, marker.app);
    const sep = Platform.isWin ? "\\" : "/";
    try {
        const n = parseInt(fs.readFileSync(`${root}${sep}${marker.world_dir.split("/").join(sep)}${sep}engine-port`, "utf8").trim(), 10);
        if (!Number.isFinite(n) || n < 1024 || n > 65535)
            return { known: true, port: null, running: false };
        return { known: true, port: n, running: await engineAnswers(n) };
    }
    catch {
        return { known: true, port: null, running: false };
    }
}
export function downloadForThisComputer(): {
    url: string;
    label: string;
} {
    const arch = (window as unknown as {
        process?: {
            arch?: string;
        };
    }).process?.arch;
    if (Platform.isMacOS) {
        return arch === "x64"
            ? { url: "https://www.bevia.co/download/mac-intel", label: "Download Bevia for Mac (Intel)" }
            : { url: "https://www.bevia.co/download/mac", label: "Download Bevia for Mac" };
    }
    if (Platform.isWin)
        return { url: "https://www.bevia.co/download/windows", label: "Download Bevia for Windows" };
    return { url: "https://www.bevia.co/download", label: "Get the free Bevia app" };
}
export function openVaultFolder(path: string): boolean {
    if (!Platform.isDesktopApp)
        return false;
    const fs = nodeRequire<NodeFs>("fs");
    if (!fs || !fs.existsSync(path))
        return false;
    const electron = nodeRequire<{
        ipcRenderer?: {
            sendSync(channel: string, ...args: unknown[]): unknown;
        };
    }>("electron");
    try {
        if (electron?.ipcRenderer) {
            electron.ipcRenderer.sendSync("vault-open", path, false);
            return true;
        }
    }
    catch { /* ignored */ }
    window.open(`obsidian://open?path=${encodeURIComponent(path)}`);
    return true;
}
