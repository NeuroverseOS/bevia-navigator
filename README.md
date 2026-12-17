# Bevia Navigator

Your vault, connected for you.

Bevia reads your notes and finds how they connect: what agrees, what
changed, what builds on what. It writes those connections into your vault
as linked notes, each one showing where it came from, who said it and
when. Your notes stay exactly as you wrote them; Bevia builds the map
beside them, and keeps it current as you write.

Then use it as private AI memory: chat with your vault in Obsidian's
sidebar, or let your AI apps ask it, with every answer citing your own
notes. It runs on your computer, with any AI.

**Everything stays on your computer.** We never see your notes or anything
Bevia reads. Only the AI you choose sees it.

The app sends us one small usage report a day: counts such as "the app
started" or "a job failed", a random install id, the version and the
platform. Never your notes, names, paths, questions or answers. Every
field it can send is listed at https://bevia.co/privacy.

## What you need

- **The free Bevia app** on the same computer (Mac or Windows). Bevia Home
  in the plugin has the download button.
- **An AI you choose,** picked once in the app when you first open it.
  Bevia uses it to read your notes. Either a model on your own computer
  (for example through Ollama or LM Studio), or your own AI key from a
  service such as Claude, ChatGPT or Gemini, which that service bills
  you for. Bevia doesn't sell or include an AI.

## What it does

- **What Bevia found** (side panel) — open any note and see what was
  understood in it, who and what it names, and where it sits. Open a
  Bevia note and see where it came from. Read entirely from the files
  already in your vault, so it works even when the engine is off.
- **Bevia Chat: Ask and Coach** — ask your World a question in Obsidian's
  sidebar. Ask answers one question at a time: Bevia searches your World,
  writes what it found in plain words, and shows where each part came
  from. Each question stands on its own; it is not a running conversation.
  To talk something through with an AI that remembers the conversation,
  connect your own AI app (Claude, ChatGPT, Cursor and others) to Bevia
  over MCP: it can ask Bevia for researched answers or explore your World
  itself. Coach helps you think something through, one question at a time,
  with an optional goal. Both chats are kept in your World and read like
  any conversation. A line at the top says whether Bevia is open and which
  World. "Ask about this note" and "Ask about the selected text" are in the
  command palette.
- **Check and Keep** — select a sentence and run "Check the selected
  text" to see what in your World backs it up, what pushes back, and
  what it says nothing about, each with its source. "Keep the selected
  text", or the Keep button under the chat box, keeps a passage or a
  note in your World as your own words. These answer through the same
  connection an AI app uses, so Obsidian gets what any connected app
  gets: answers with their sources, never your whole World.
- **Bevia Home: get started in three steps** — download the free Bevia
  app for this computer, connect this vault with one button, and press
  **Read this vault**. The app reads your notes where they are and
  writes your World into its own vault, so this one stays exactly as it
  is. Reading is one-way: nothing ever modifies your notes.
- **Graph views** — one-click color lenses for Obsidian's graph:
  structure only (the regions), who/where/what (people, places,
  things), where it came from (sources), and by kind.
- **The `Bevia/` folder** — your World, written by the Bevia app
  as plain markdown with working `[[wikilinks]]`. Delete it any time;
  it rebuilds. Your own notes are never touched.

## Free

The plugin is free. So is the Bevia app it pairs with: **free to use**,
proprietary, not open source, under the Type 5 Free Application License —
for your own World, including for your work. Read every source
you like: this vault, your AI conversations, your repos, your meetings.
There is nothing to unlock, no trial, and no per-source limit.

If Bevia helps you and you'd like to support it: [ko-fi.com/bevia](https://ko-fi.com/bevia).

Building your own tools against Bevia's published interfaces is free too,
and what you build is yours to sell. Only commercializing *Bevia itself* —
redistributing, reselling, white-labeling, embedding the engine, or hosting
it for others — needs a separate agreement.

## Disclosures — network use, account, and payment

Please read before installing:

- **Network use.** This plugin makes **no internet requests.** Every
  network call goes to the Bevia engine on **your own machine**
  (`http://127.0.0.1:<port>`) or — only if you type one in — a
  private-LAN address on your own Wi-Fi (`10.x` / `172.16–31.x` /
  `192.168.x`), for three things: pairing, asking the app to read this
  vault, and chat (Ask, Check, Keep and Coach).
  Public hosts are refused in code (`sanitizeLocalHost`). No
  telemetry, no analytics, no ads. The one external link, the download
  button, opens bevia.co's download for your computer in your browser;
  the plugin itself never calls it.
- **Files read outside the vault (desktop only).** To connect without
  a typed port, the plugin reads the Bevia app's small `engine-port`
  files from the app's own data folder (on a Mac,
  `~/Library/Application Support/com.bevia.capture*/`) and asks
  `127.0.0.1:<port>/health` whether Bevia answers there. It reads
  nothing else outside this vault.
- **Companion app, not open source.** The plugin needs the Bevia app
  running on your computer. The app is free to use, proprietary, and
  not open source (this plugin's own code is open). Without the app,
  the plugin shows how to get it and does nothing else — no request
  leaves the machine either way.
- **Desktop only.** Finding the app and reading the vault need
  Obsidian's desktop app.
- **No account.** There is no sign-in and no token from a website.
  Connecting is one click in Obsidian against the Bevia app on your own
  machine; the plugin proves which vault it is by writing a one-time
  value into its own folder, and the vault can then send notes and ask
  questions (never read your whole World). A code is needed only when
  pairing across your own Wi-Fi. Remove the connection any time in the
  Bevia app under Settings → Share your World → Keys.
- **Payment.** There is none. The plugin is free and the Bevia app is
  free to use; no trial, no licence key, no per-source limit, and nothing
  is sold inside this plugin.
- **What Bevia writes.** The Bevia app only writes inside its own
  `Bevia/` folder; it never edits your existing notes. This plugin
  writes nothing into your notes at all. The optional "Send new notes
  to the Workspace folder" setting rewrites one core Obsidian config
  value (default new-note location) and restores it when turned off.

## Endpoints called, and what leaves the vault

All requests go to the engine on your machine (or your own LAN device):

| Engine endpoint | When | What is sent |
|---|---|---|
| `/pair` · `/pair/local` | You connect the vault | The vault's name; the engine answers with this vault's own token |
| `/vault/read` | You press "Read this vault" | This vault's folder path and a one-time value the plugin just wrote into its own folder, which proves the vault is this one. The Bevia app then reads your notes where they are; the plugin sends no note text |
| `/vault/world` | You press "Open your World" | Nothing but this vault's token; the app answers with the folder your World's vault is written into, which the plugin then opens in Obsidian |
| `/mcp` | You open Bevia Chat, or use Ask, Check, Keep or Coach | Opening the chat asks only whether Bevia is open and which World. Ask and Coach send your message, the chat so far, and Coach's goal line; each of your messages (and Bevia's or Coach's general words) is kept as a turn of that chat in your World. Check sends the selected sentence (not kept). Keep sends the passage or note you chose to keep |
| `/whoami` | Settings opens (pairing health check) | Only the vault's pairing token |

The Navigator side panel itself sends **nothing** — it reads the map
files already in the vault through Obsidian's metadata cache.

## Ground rules — what this plugin will and won't do

- **Bevia never edits your notes.** Sources are immutable. Everything
  the Bevia app writes lands inside the `Bevia/` folder it owns — the
  map, plus the user-owned `Bevia/5 Workspace` (yours from the moment
  it's created; never overwritten or removed).
- **The Navigator is bidirectional** — both intake AND projection —
  but the intake side respects the source rule absolutely, and only
  runs when you tell it to.
- **You control the loop.** Disable auto-update in settings,
  disconnect the pairing, close the panel, or quit the Bevia app —
  any one of them stops everything.
- **The map is Bevia's understanding, not your vault.** Two layers:
  your thinking (the notes), Bevia's understanding (the territories).
  They sit side by side and influence each other only through the
  changes *you* make.

## Install

1. Install **Bevia Navigator** from Settings → Community plugins, or
   drop `main.js`, `manifest.json` and `styles.css` from the latest
   release into `<your vault>/.obsidian/plugins/bevia-navigator/`.
2. Open **Bevia Home** (the house icon, or "Open Bevia Home" in the
   command palette) and follow its three steps: get the free app,
   connect this vault, read this vault.

## Changes

- **0.8.41** — A Support link (Ko-fi) on the plugin's page in Obsidian. Nothing else changed.
- **0.8.33** — The Everything graph view draws your whole World: the worldviews, continents and territories (which hold your understandings), and the people, places and things named, each in its own colour. It no longer draws every note in the vault, such as Emerging, Shifted, connections, sources and the journal.
- **0.8.32** — The Big picture graph view no longer draws the Your World page. It is the overview of your World, not something that connects it, so the view shows only the worldviews and the continents each one holds.
- **0.8.31** — The Connections graph view shows which territories disagree, changed, build on, repeat or echo each other: each connection sits between the territories it joins, coloured by its kind. Sources are no longer drawn there; each connection's note names its understandings with their sources and dates. Needs a notebook written by a current Bevia app. A new **Everything** view brings back the whole vault, as Obsidian first shows it. The "Open the map" view is gone; the graph views cover it.
- **0.8.30** — "Check the selected text" shows what your World holds near the sentence, and any disagreements your World already holds, each with its source. (It had been looking for groups the Bevia app no longer sends, so it showed nothing.)
- **0.8.29** — Fixes from Obsidian's automated review: needs Obsidian 1.7.2 or later; panel text sizes come from the stylesheet; the side panel command's id no longer repeats the plugin's id (rebind its hotkey if you set one).
- **0.8.28** — Ready for Obsidian's community store: the World map is now built into the plugin like the rest of its code, and its styles load from styles.css; graph views use your vault's own settings folder; the side panel command is "Open the side panel"; small fixes for pop-out windows.
- **0.8.27** — Bevia Home is three steps for someone who starts in
  Obsidian: a download button for this computer, Connect this vault (no
  Allow in the app), and a new **Read this vault** button, so you no
  longer go into the app at all to start reading. Your World is written into its own vault. Desktop only.

- **0.8.10** — The Things view draws the 300 things the most sources name.
- **0.8.9** — Seven graph views in place of thirteen, each small enough to draw quickly: Big picture, People, Places, Things (the 300 the most sources name), Sources, Ideas (each idea with the sources it came from) and Patterns. The whole map is on "Open the map".
- **0.8.8** — The panel's buttons work on the first press.
- **0.8.7** — A "See the graph as" button always shows the graph in the middle of the window. A graph tab left in a sidebar is closed and the view opens in the main area.
- **0.8.6** — Bevia's notes are for reading: they open in reading view
  and stay there (your own notes go in 5 Workspace). Each understanding
  is now a line in its area's note, and an answer's citations open at
  that line. The vault no longer holds a note per understanding.
  While Obsidian is still reading a large vault, the panel says so and
  the graph buttons wait until it has finished.
- **0.8.5** — When Bevia Chat gets no answer, it says why: on a phone or
  tablet, on a computer that doesn't hold this vault's World, or because
  Bevia is closed. Your World's notes open in all three.
- **0.8.4** — Bevia Chat answers through the same connection an AI app
  uses. New: a status line (Bevia open, which World), "Check the
  selected text", "Keep the selected text" and a Keep button. When
  Bevia isn't running, the chat says "Open Bevia, then ask again."

## Development

```bash
npm install
npm run build   # bundles src/main.ts → main.js
```

The plugin builds with esbuild; `npm run dev` watches. Set
`BEVIA_VAULT_DIR` (or create a `.vault-dir` file) to auto-install the
build into a local vault for testing.
