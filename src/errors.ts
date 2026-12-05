export class BeviaApiError extends Error {
    constructor(message: string, public status: number) {
        super(message);
        this.name = "BeviaApiError";
    }
}
export const LOCAL_RECONNECT = "Reconnect to Bevia — open Settings → Bevia Local and pair again with the port the Bevia app shows.";
export const LOCAL_ALLOW_ASK = "This vault is waiting to be let in. Press Allow next to it in the Bevia app (Settings › Keys) so you can ask here.";
export const LOCAL_ALLOW_SEND = "This vault is waiting to be let in. Press Allow next to it in the Bevia app (Settings › Keys) so your notes reach your World.";
export const LOCAL_NOT_ALLOWED_ASK = "The Bevia app on this computer knows this vault, but doesn't let it ask yet.";
export const LOCAL_NOT_ALLOWED_SEND = "The Bevia app on this computer knows this vault, but doesn't let it send notes yet.";
