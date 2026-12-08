import { App, Notice, PluginSettingTab, Setting, requireApiVersion, type SettingDefinitionItem } from "obsidian";
import type BeviaNavigatorPlugin from "./main";
import { pairWithLocalEngine, sanitizeLocalHost, checkLocalLink, } from "./local";
import { findRunningBevia } from "./discover";
export interface BeviaNavigatorSettings {
    autoUpdate: boolean;
    routeNewNotes: boolean;
    priorNewFileLocation?: string | null;
    priorNewFileFolderPath?: string | null;
    worldTreeShown?: boolean;
    vaultId?: string;
    localPort: number;
    localHost?: string;
    localToken: string;
    localSensorId?: string;
}
export const DEFAULT_SETTINGS: BeviaNavigatorSettings = {
    autoUpdate: true,
    routeNewNotes: false,
    localPort: 0,
    localHost: "127.0.0.1",
    localToken: "",
};
const INTRO = "The side panel shows what Bevia understood in the note you're reading — " +
    "who and what it names, and where it sits in your World. " +
    "Bevia never modifies your notes; your World arrives as plain markdown in this " +
    "vault's Bevia/ folder.";
const LOCAL_ABOUT = "Bevia runs on your own computer. This plugin talks only to the Bevia app — " +
    "your notes and questions go to it and nowhere else, and your World arrives " +
    "as files the Bevia app writes into this vault.";
const PRIVACY = "Your privacy: this plugin talks only to the Bevia app on your own computer " +
    "(or a device on your own Wi-Fi that you named) — it makes no internet requests. " +
    "Nothing in your vault is modified; your World arrives as files you own and can delete " +
    "any time. Stop everything by disconnecting below or quitting the Bevia app.";
export class BeviaNavigatorSettingTab extends PluginSettingTab {
    plugin: BeviaNavigatorPlugin;
    constructor(app: App, plugin: BeviaNavigatorPlugin) {
        super(app, plugin);
        this.plugin = plugin;
    }
    private get paired(): boolean { return !!this.plugin.settings.localToken?.trim(); }
    private get onLocalHost(): boolean { const h = this.plugin.settings.localHost; return !h || h === "127.0.0.1"; }
    private refresh(): void {
        if (requireApiVersion("1.13.0"))
            this.update();
        else
            this.display();
    }
    getSettingDefinitions(): SettingDefinitionItem[] {
        return [
            { name: "What Bevia Navigator does", desc: INTRO, searchable: false },
            {
                type: "group",
                heading: "Bevia Local",
                items: [
                    { name: "Connection", desc: LOCAL_ABOUT, aliases: ["pair", "paired", "status"], render: (row) => this.statusRow(row) },
                    { name: "Bevia app port", aliases: ["port"], render: (row) => this.portRow(row) },
                    { name: "Bevia app address", aliases: ["address", "Wi-Fi", "another device"], render: (row) => this.addressRow(row) },
                    { name: "Connect to Bevia", aliases: ["connect", "pair"], visible: () => this.onLocalHost, render: (row) => this.connectHereRow(row) },
                    { name: "Pairing code", aliases: ["code", "connect"], visible: () => !this.onLocalHost, render: (row) => this.pairingCodeRow(row) },
                    { name: "Disconnect from Bevia", aliases: ["disconnect", "forget"], visible: () => this.paired, render: (row) => this.disconnectRow(row) },
                ],
            },
            {
                type: "group",
                heading: "Notes",
                items: [
                    { name: "Auto-update on note change", render: (row) => this.autoUpdateRow(row) },
                    { name: "Send new notes to the Workspace folder", aliases: ["new note location", "Workspace"], render: (row) => this.routeNotesRow(row) },
                ],
            },
            { name: "Your privacy", desc: PRIVACY, searchable: false },
        ];
    }
    display(): void {
        const { containerEl } = this;
        containerEl.empty();
        containerEl.createEl("p").setText(INTRO);
        new Setting(containerEl).setName("Bevia Local").setHeading();
        containerEl.createEl("p").setText(LOCAL_ABOUT);
        this.statusRow(new Setting(containerEl).setName("Connection"));
        this.portRow(new Setting(containerEl));
        this.addressRow(new Setting(containerEl));
        if (this.onLocalHost)
            this.connectHereRow(new Setting(containerEl));
        else
            this.pairingCodeRow(new Setting(containerEl));
        if (this.paired)
            this.disconnectRow(new Setting(containerEl));
        new Setting(containerEl).setName("Notes").setHeading();
        this.autoUpdateRow(new Setting(containerEl));
        this.routeNotesRow(new Setting(containerEl));
        containerEl.createEl("p").setText(PRIVACY);
    }
    private statusRow(row: Setting): void {
        const s = this.plugin.settings;
        row.setName("Connection").setDesc(this.paired
            ? `This vault is paired (port ${s.localPort}). Nothing leaves this machine.`
            : "Not paired yet — install the Bevia app, then connect below.");
        if (this.paired) {
            void checkLocalLink().then((state) => {
                if (state === "linked")
                    row.setDesc(`Connected (port ${s.localPort}) — the Bevia app knows this vault. Nothing leaves this computer.`);
                else if (state === "waiting")
                    row.setDesc("Almost connected: open the Bevia app, go to Settings › Keys, and press Allow next to this vault. Nothing reaches your World until you do.");
                else if (state === "rejected")
                    row.setDesc("The Bevia app on this computer no longer knows this vault, often because the app was reinstalled. Your notes won't reach your World until you connect again. To fix: press Disconnect below, then connect again.");
                else if (state === "unreachable")
                    row.setDesc(`The Bevia app isn't answering on port ${s.localPort}. Is it running on this computer?`);
            });
        }
        if (!s.localPort) {
            void findRunningBevia().then(async (found) => {
                if (found.length === 0 || this.plugin.settings.localPort)
                    return;
                this.plugin.settings.localPort = found[0];
                await this.plugin.saveSettings();
                this.refresh();
            });
        }
    }
    private portRow(row: Setting): void {
        const s = this.plugin.settings;
        row
            .setName("Bevia app port")
            .setDesc("Filled in for you when the Bevia app is running on this computer. Change it only if you run more than one World.")
            .addText((text) => text
            .setPlaceholder("Found automatically")
            .setValue(s.localPort > 0 ? String(s.localPort) : "")
            .onChange(async (value) => {
            const n = parseInt(value.trim(), 10);
            s.localPort = Number.isFinite(n) && n > 0 && n <= 65535 ? n : 0;
            await this.plugin.saveSettings();
            this.plugin.applyLocalRouting();
        }));
    }
    private addressRow(row: Setting): void {
        const s = this.plugin.settings;
        row
            .setName("Bevia app address")
            .setDesc("Leave blank if the Bevia app runs on THIS device. To reach it from " +
            "another device on the same Wi-Fi (iPad or phone), enter the app's " +
            "local network address, e.g. 192.168.1.42. Only your own machine or " +
            "local network is allowed — nothing else.")
            .addText((text) => text
            .setPlaceholder("127.0.0.1 (this device)")
            .setValue(s.localHost && s.localHost !== "127.0.0.1" ? s.localHost : "")
            .onChange(async (value) => {
            const clean = sanitizeLocalHost(value);
            if (value.trim() && clean === null) {
                new Notice("That address isn't your machine or a local-network address — " +
                    "Bevia only talks to 127.0.0.1 or a 10.x / 172.16–31.x / 192.168.x device.", 8000);
                return;
            }
            const wasLocal = this.onLocalHost;
            s.localHost = clean ?? "127.0.0.1";
            await this.plugin.saveSettings();
            this.plugin.applyLocalRouting();
            if (wasLocal !== this.onLocalHost)
                this.refresh();
        }));
    }
    private connectHereRow(row: Setting): void {
        row
            .setName(this.paired ? "Connect again" : "Connect to Bevia")
            .setDesc("The Bevia app on this computer — no code. Bevia finds the app for you; if the app asks, press Allow next to this vault (Settings › Keys).")
            .addButton((btn) => btn
            .setButtonText("Connect")
            .setCta()
            .onClick(async () => {
            btn.setDisabled(true);
            try {
                await this.plugin.connectHere();
                this.refresh();
            }
            finally {
                btn.setDisabled(false);
            }
        }));
    }
    private pairingCodeRow(row: Setting): void {
        const s = this.plugin.settings;
        let pairingCode = "";
        row
            .setName("Pairing code")
            .setDesc("Connecting from another device — in the Bevia app, turn on Settings › Keys › Reach from my other " +
            "devices, press Show a code under Pair a phone, enter that code here, then press Connect.")
            .addText((text) => {
            text.setPlaceholder("Code from the Bevia app").onChange((value) => {
                pairingCode = value.trim();
            });
        })
            .addButton((btn) => btn
            .setButtonText("Connect")
            .setCta()
            .onClick(async () => {
            if (!s.localPort) {
                new Notice("Enter the Bevia app port first — it's the number after the colon in the address the Bevia app shows under Settings › Share your World › Keys › Reach from my other devices › Pair a phone.");
                return;
            }
            if (!pairingCode) {
                new Notice("Enter the pairing code from the Bevia app.");
                return;
            }
            btn.setDisabled(true);
            try {
                const outcome = await pairWithLocalEngine(s.localPort, pairingCode, `Obsidian — ${this.app.vault.getName()}`, s.localHost);
                if (!outcome.ok) {
                    new Notice(outcome.message ?? "Couldn't connect to Bevia.", 8000);
                    return;
                }
                s.localToken = outcome.token!;
                s.localSensorId = outcome.sensor_id;
                await this.plugin.saveSettings();
                this.plugin.applyLocalRouting();
                const waiting = (outcome.pending ?? []).length > 0;
                new Notice(waiting
                    ? "Almost there: press Allow next to this vault in the Bevia app (Settings › Keys). Until you do, nothing reaches your World."
                    : "Connected — this vault now talks to the Bevia app.", waiting ? 10000 : undefined);
                this.refresh();
            }
            finally {
                btn.setDisabled(false);
            }
        }));
    }
    private disconnectRow(row: Setting): void {
        const s = this.plugin.settings;
        row
            .setName("Disconnect from Bevia")
            .setDesc("Forget this vault's connection. Nothing reaches the Bevia app until you connect again.")
            .addButton((btn) => btn
            .setButtonText("Disconnect")
            .then((b) => { if (requireApiVersion("1.13.0"))
            b.setDestructive();
        else
            b.buttonEl.addClass("mod-warning"); })
            .onClick(async () => {
            s.localToken = "";
            s.localSensorId = undefined;
            await this.plugin.saveSettings();
            this.plugin.applyLocalRouting();
            new Notice("Disconnected from the Bevia app.");
            this.refresh();
        }));
    }
    private autoUpdateRow(row: Setting): void {
        row
            .setName("Auto-update on note change")
            .setDesc("When on, the sidebar refreshes whenever you open a different note. Turn off if you'd rather click the refresh button each time.")
            .addToggle((toggle) => toggle.setValue(this.plugin.settings.autoUpdate).onChange(async (value) => {
            this.plugin.settings.autoUpdate = value;
            await this.plugin.saveSettings();
        }));
    }
    private routeNotesRow(row: Setting): void {
        row
            .setName("Send new notes to the Workspace folder")
            .setDesc("Off by default. When on, Bevia changes Obsidian's core “Default location for " +
            "new notes” to Bevia/5 Workspace, so new notes — including the empty ones " +
            "Obsidian creates when you click an unresolved [[link]] — land in the user-owned " +
            "Workspace instead of the vault root. Turning it off restores your previous setting.")
            .addToggle((toggle) => toggle.setValue(this.plugin.settings.routeNewNotes).onChange(async (value) => {
            this.plugin.settings.routeNewNotes = value;
            await this.plugin.saveSettings();
            if (value)
                await this.plugin.routeNewNotesToWorkspace();
            else
                await this.plugin.restoreNewNotesLocation();
        }));
    }
}
