import { Notice, requestUrl } from "obsidian";
import { mcpCall } from "./mcp-replies";
import { BeviaApiError, LOCAL_ALLOW_ASK, LOCAL_ALLOW_SEND, LOCAL_NOT_ALLOWED_ASK, LOCAL_NOT_ALLOWED_SEND, LOCAL_RECONNECT } from "./errors";
export interface LocalRoutingState {
    enabled: boolean;
    port: number;
    token: string;
    host?: string;
}
let routing: LocalRoutingState = { enabled: true, port: 0, token: "", host: "127.0.0.1" };
export interface OwnVaultClaim {
    vault_path: string;
    proof_path: string;
    proof: string;
}
let allowOwnVault: (() => Promise<boolean>) | null = null;
export function setOwnVaultAllow(fn: (() => Promise<boolean>) | null): void {
    allowOwnVault = fn;
}
export function sanitizeLocalHost(raw: string | undefined | null): string | null {
    const h = (raw ?? "").trim().toLowerCase();
    if (h === "" || h === "127.0.0.1" || h === "localhost")
        return "127.0.0.1";
    const bare = h.replace(/^https?:\/\//, "").replace(/[:/].*$/, "");
    const m = bare.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!m)
        return null;
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (m.slice(1).some((o) => Number(o) > 255))
        return null;
    if (a === 127)
        return "127.0.0.1";
    const isPrivate = a === 10 ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168);
    return isPrivate ? bare : null;
}
export function setLocalRouting(next: LocalRoutingState): void {
    routing = { ...next, host: sanitizeLocalHost(next.host) ?? "127.0.0.1" };
}
export function isLocalMode(): boolean {
    return routing.enabled;
}
export function localRouting(): LocalRoutingState {
    return { ...routing };
}
function localBase(port?: number, host?: string): string {
    const h = sanitizeLocalHost(host ?? routing.host) ?? "127.0.0.1";
    return `http://${h}:${port ?? routing.port}`;
}
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
export async function engineProves(base: string, token: string): Promise<boolean> {
    try {
        const nonce = hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
        const tokenHash = await sha256(token);
        const res = await requestUrl({ url: `${base}/prove?key=${await sha256(tokenHash)}&nonce=${nonce}`, method: "GET", throw: false });
        if (res.status !== 200)
            return false;
        const proof = (res.json as {
            proof?: unknown;
        } | null)?.proof;
        const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(tokenHash), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        const want = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`bevia-proof/v1:${nonce}`)));
        return typeof proof === "string" && proof === want;
    }
    catch {
        return false;
    }
}
async function keyHeader(token = routing.token, base = localBase()): Promise<{
    Authorization: string;
}> {
    if (!token || !(await engineProves(base, token))) {
        throw new BeviaApiError("The Bevia app isn't answering on this computer. Open it (or update it), then try again.", 0);
    }
    return { Authorization: `Bearer ${token}` };
}
export type PairOutcome = {
    ok: true;
    sensor_id: string;
    token: string;
    pending?: string[];
} | {
    ok: false;
    message: string;
};
const PAIR_ERROR_COPY: Record<string, string> = {
    code_expired: "That code expired — press Show a code again under Settings › Share your World › Keys › Reach from my other devices › Pair a phone in the Bevia app.",
    code_mismatch: "That code doesn't match — check the code under Settings › Share your World › Keys › Reach from my other devices › Pair a phone in the Bevia app and try again.",
    no_active_code: "No pairing code is open — press Show a code under Settings › Share your World › Keys › Reach from my other devices › Pair a phone in the Bevia app first.",
};
export async function pairWithLocalEngine(port: number, code: string, name: string, host?: string): Promise<PairOutcome> {
    try {
        const res = await requestUrl({
            url: `${localBase(port, host)}/pair`,
            method: "POST",
            contentType: "application/json",
            body: JSON.stringify({ code, name, kind: "obsidian" }),
            throw: false,
        });
        if (res.status >= 200 && res.status < 300) {
            const j = res.json as {
                sensor_id?: string;
                token?: string;
            } | null;
            if (j?.sensor_id && j?.token) {
                return { ok: true, sensor_id: j.sensor_id, token: j.token };
            }
            return {
                ok: false,
                message: "The Bevia app sent a reply this plugin can't read.",
            };
        }
        let reason = "";
        try {
            reason = (res.json as {
                error?: string;
            })?.error ?? "";
        }
        catch { /* ignored */ }
        return {
            ok: false,
            message: PAIR_ERROR_COPY[reason] ??
                `The Bevia app said no (${res.status}${reason ? ` — ${reason}` : ""}).`,
        };
    }
    catch {
        return {
            ok: false,
            message: `Couldn't reach the Bevia app on port ${port}. Is it running?`,
        };
    }
}
export async function autoPairWithLocalEngine(port: number, name: string, host?: string, claim?: OwnVaultClaim | null, token?: string): Promise<PairOutcome> {
    try {
        const res = await requestUrl({
            url: `${localBase(port, host)}/pair/local`,
            method: "POST",
            contentType: "application/json",
            ...(token ? { headers: await keyHeader(token, localBase(port, host)) } : {}),
            body: JSON.stringify({ name, kind: "obsidian", ...(claim ?? {}) }),
            throw: false,
        });
        if (res.status >= 200 && res.status < 300) {
            const j = res.json as {
                sensor_id?: string;
                token?: string;
                pending?: string[];
            } | null;
            if (j?.sensor_id && j?.token) {
                return { ok: true, sensor_id: j.sensor_id, token: j.token, pending: Array.isArray(j.pending) ? j.pending : [] };
            }
            return {
                ok: false,
                message: "The Bevia app sent a reply this plugin can't read.",
            };
        }
        if (res.status === 403) {
            return {
                ok: false,
                message: "That address isn't this computer — to connect from another " +
                    "device, enter the code from Settings › Share your World › Keys › Reach from my other devices › Pair a phone in the Bevia app.",
            };
        }
        let reason = "";
        try {
            reason = (res.json as {
                error?: string;
            })?.error ?? "";
        }
        catch { /* ignored */ }
        return {
            ok: false,
            message: `The Bevia app said no (${res.status}${reason ? ` — ${reason}` : ""}).`,
        };
    }
    catch {
        return {
            ok: false,
            message: `Couldn't reach the Bevia app on port ${port}. Is it running?`,
        };
    }
}
async function localPost<T>(path: string, body: unknown, retried = false): Promise<T> {
    if (!routing.token) {
        throw new BeviaApiError("Bevia Local isn't paired yet — open Settings → Bevia Local and connect with the code from the desktop app.", 401);
    }
    const res = await requestUrl({
        url: `${localBase()}${path}`,
        method: "POST",
        contentType: "application/json",
        headers: await keyHeader(),
        body: JSON.stringify(body),
        throw: false,
    });
    if (res.status === 401) {
        const state = await refusalOf();
        if (state === "waiting" && !retried && allowOwnVault && (await allowOwnVault()))
            return localPost<T>(path, body, true);
        if (state === "waiting")
            throw new BeviaApiError(path === "/mcp" ? LOCAL_ALLOW_ASK : LOCAL_ALLOW_SEND, 403);
        if (state === "not_allowed")
            throw new BeviaApiError(path === "/mcp" ? LOCAL_NOT_ALLOWED_ASK : LOCAL_NOT_ALLOWED_SEND, 403);
        new Notice(LOCAL_RECONNECT, 8000);
        throw new BeviaApiError(LOCAL_RECONNECT, 401);
    }
    if (res.status >= 400) {
        let detail = "";
        try {
            detail = (res.json as {
                error?: string;
            })?.error ?? "";
        }
        catch {
            detail = res.text?.slice(0, 200) ?? "";
        }
        throw new BeviaApiError(`Bevia Local ${path} returned ${res.status}${detail ? ` — ${detail}` : ""}`, res.status);
    }
    return res.json as T;
}
export async function postLocalMcp(id: number, tool: string, args: Record<string, unknown>): Promise<unknown> {
    return localPost<unknown>("/mcp", mcpCall(id, tool, args));
}
async function refusalOf(): Promise<"waiting" | "not_allowed" | "revoked"> {
    try {
        const res = await requestUrl({
            url: `${localBase()}/whoami`,
            method: "GET",
            headers: await keyHeader(),
            throw: false,
        });
        if (res.status < 200 || res.status >= 300)
            return "revoked";
        const j = res.json as {
            pending?: unknown;
        } | null;
        return Array.isArray(j?.pending) && j.pending.length > 0 ? "waiting" : "not_allowed";
    }
    catch {
        return "revoked";
    }
}
export type LocalLinkState = "linked" | "waiting" | "rejected" | "unreachable" | "unpaired";
export async function checkLocalLink(): Promise<LocalLinkState> {
    if (!routing.token)
        return "unpaired";
    try {
        const res = await requestUrl({
            url: `${localBase()}/whoami`,
            method: "GET",
            headers: await keyHeader(),
            throw: false,
        });
        if (res.status >= 200 && res.status < 300) {
            const j = res.json as {
                capabilities?: string[];
                pending?: string[];
            } | null;
            const can = Array.isArray(j?.capabilities) ? j.capabilities : null;
            if (can && !can.includes("capture") && (j?.pending ?? []).length > 0)
                return "waiting";
            return "linked";
        }
        if (res.status === 401)
            return "rejected";
        return "rejected";
    }
    catch {
        return "unreachable";
    }
}
export type VaultReadOutcome = {
    ok: true;
    worldVault: string | null;
} | {
    ok: false;
    message: string;
    notAllowed?: boolean;
};
export async function requestVaultRead(claim: OwnVaultClaim, newWorld = false): Promise<VaultReadOutcome> {
    if (!routing.token)
        return { ok: false, message: "Connect this vault first." };
    try {
        const res = await requestUrl({
            url: `${localBase()}/vault/read`,
            method: "POST",
            contentType: "application/json",
            headers: await keyHeader(),
            body: JSON.stringify({ ...claim, ...(newWorld ? { new_world: true } : {}) }),
            throw: false,
        });
        if (res.status >= 200 && res.status < 300) {
            const j = res.json as {
                world_vault?: unknown;
            } | null;
            return { ok: true, worldVault: typeof j?.world_vault === "string" ? j.world_vault : null };
        }
        if (res.status === 401)
            return { ok: false, notAllowed: true, message: "Press Allow next to this vault in the Bevia app (Settings → Keys), then try again." };
        if (res.status === 404)
            return { ok: false, message: "This Bevia app is older than this plugin. Update the Bevia app, then try again." };
        return { ok: false, message: "Bevia couldn't start reading this vault. Try again." };
    }
    catch {
        return { ok: false, message: "The Bevia app isn't answering. Open it, then try again." };
    }
}
export async function worldVaultPath(): Promise<string | null> {
    if (!routing.token)
        return null;
    try {
        const res = await requestUrl({ url: `${localBase()}/vault/world`, method: "GET", headers: await keyHeader(), throw: false });
        if (res.status < 200 || res.status >= 300)
            return null;
        const v = (res.json as {
            world_vault?: unknown;
        } | null)?.world_vault;
        return typeof v === "string" && v.trim() ? v : null;
    }
    catch {
        return null;
    }
}
