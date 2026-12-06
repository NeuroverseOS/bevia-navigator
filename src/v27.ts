const SVG_NS = "http://www.w3.org/2000/svg";
export type BvState = "strengthening" | "emergence" | "recurring" | "anomaly" | "unverified";
function stateVar(state: BvState, slot: "dot" | "ink" | "tint" | "rail"): string {
    return `var(--bv-${state}-${slot})`;
}
export function v27Root(parent: HTMLElement): HTMLElement {
    const root = parent.createDiv({ cls: "bevia-v27" });
    return root;
}
export function aperture(parent: HTMLElement, opts: {
    size?: number;
    stroke?: number;
    color?: string;
    pip?: boolean;
    state?: BvState;
    cls?: string;
} = {}): SVGSVGElement {
    const size = opts.size ?? 18;
    const stroke = opts.stroke ?? 1.4;
    const color = opts.color ?? "var(--bv-ink-soft)";
    const pip = opts.pip ?? true;
    const pipColor = opts.state ? stateVar(opts.state, "dot") : color;
    const r = (size - stroke) / 2;
    const svg = activeDocument.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
    svg.addClass("bv-aperture");
    if (opts.cls)
        svg.addClass(opts.cls);
    const ring = activeDocument.createElementNS(SVG_NS, "circle");
    ring.setAttribute("cx", String(size / 2));
    ring.setAttribute("cy", String(size / 2));
    ring.setAttribute("r", String(r));
    ring.setAttribute("fill", "none");
    ring.setAttribute("stroke", color);
    ring.setAttribute("stroke-width", String(stroke));
    ring.setAttribute("opacity", "0.85");
    svg.appendChild(ring);
    if (pip) {
        const dot = activeDocument.createElementNS(SVG_NS, "circle");
        dot.setAttribute("cx", String(size / 2));
        dot.setAttribute("cy", String(size / 2));
        dot.setAttribute("r", String(Math.max(1, size * 0.11)));
        dot.setAttribute("fill", pipColor);
        svg.appendChild(dot);
    }
    parent.appendChild(svg);
    return svg;
}
export function mono(parent: HTMLElement, textStr: string, opts: {
    size?: number;
    track?: number;
    dim?: boolean;
    color?: string;
    block?: boolean;
} = {}): HTMLElement {
    const cls = ["bv-mono"];
    if (opts.dim)
        cls.push("bv-dim");
    if (opts.block)
        cls.push("bv-block");
    const span = parent.createSpan({ cls: cls.join(" "), text: textStr });
    span.setCssProps({
        "--bv-mono-size": `${opts.size ?? 10.5}px`,
        "--bv-mono-track": `${opts.track ?? 0.14}em`,
        ...(opts.color ? { "--bv-mono-color": opts.color } : {}),
    });
    return span;
}
export function serif(parent: HTMLElement, textStr: string, opts: {
    size?: number;
    weight?: number;
    italic?: boolean;
    color?: string;
    lh?: number;
} = {}): HTMLElement {
    const div = parent.createDiv({ cls: opts.italic ? "bv-serif bv-italic" : "bv-serif", text: textStr });
    div.setCssProps({
        "--bv-serif-size": `${opts.size ?? 17}px`,
        "--bv-serif-lh": String(opts.lh ?? 1.32),
        ...(opts.weight ? { "--bv-serif-weight": String(opts.weight) } : {}),
        ...(opts.color ? { "--bv-serif-color": opts.color } : {}),
    });
    return div;
}
export function text(parent: HTMLElement, textStr: string, opts: {
    size?: number;
    color?: string;
    lh?: number;
    maxWidth?: number;
} = {}): HTMLElement {
    const div = parent.createDiv({ cls: "bv-text", text: textStr });
    div.setCssProps({
        "--bv-text-size": `${opts.size ?? 12.5}px`,
        "--bv-text-lh": String(opts.lh ?? 1.45),
        ...(opts.color ? { "--bv-text-color": opts.color } : {}),
        ...(opts.maxWidth ? { "--bv-text-max-width": `${opts.maxWidth}px` } : {}),
    });
    return div;
}
export function button(parent: HTMLElement, label: string, opts: {
    kind?: "primary" | "ghost" | "bare";
    full?: boolean;
    onClick?: () => void;
} = {}): HTMLButtonElement {
    const kind = opts.kind ?? "primary";
    const cls = kind === "bare" ? "bv-btn-bare" : kind === "ghost" ? "bv-btn bv-ghost" : "bv-btn";
    const btn = parent.createEl("button", { cls, text: label });
    if (opts.full)
        btn.addClass("bv-full");
    if (opts.onClick)
        btn.onclick = opts.onClick;
    return btn;
}
export function territoryCard(parent: HTMLElement, terr: {
    name: string;
    finding?: string;
    size?: string;
    state?: BvState;
}, opts: {
    compact?: boolean;
    muted?: boolean;
} = {}): HTMLElement {
    const st = terr.state ?? "strengthening";
    const cls = ["bv-terr", `bv-st-${st}`];
    if (opts.compact)
        cls.push("bv-compact");
    if (opts.muted)
        cls.push("bv-muted");
    const card = parent.createDiv({ cls: cls.join(" ") });
    aperture(card, {
        size: opts.compact ? 15 : 17,
        stroke: 1.3,
        color: opts.muted ? "var(--bv-ink-faint)" : stateVar(st, "dot"),
    });
    const body = card.createDiv({ cls: "bv-terr-body" });
    const head = body.createDiv({ cls: "bv-terr-head" });
    head.createSpan({ cls: "bv-terr-name", text: terr.name });
    if (terr.size)
        head.createSpan({ cls: "bv-terr-size", text: terr.size });
    if (!opts.compact && terr.finding) {
        body.createDiv({ cls: "bv-terr-finding", text: terr.finding });
    }
    return card;
}
export function readingAperture(parent: HTMLElement, size = 72): HTMLElement {
    const wrap = parent.createDiv({ cls: "bv-reading" });
    wrap.setCssProps({ width: `${size}px`, height: `${size}px` });
    wrap.createDiv({ cls: "bv-reading-glow" });
    const r1 = size / 2 - 2;
    const r2 = size / 2 - 11;
    const svg = activeDocument.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
    svg.addClass("bv-spin");
    svg.addClass("bv-reading-svg");
    const base = activeDocument.createElementNS(SVG_NS, "circle");
    base.setAttribute("cx", String(size / 2));
    base.setAttribute("cy", String(size / 2));
    base.setAttribute("r", String(r1));
    base.setAttribute("fill", "none");
    base.setAttribute("stroke", "var(--bv-rule)");
    base.setAttribute("stroke-width", "1");
    svg.appendChild(base);
    const arc = activeDocument.createElementNS(SVG_NS, "circle");
    arc.setAttribute("cx", String(size / 2));
    arc.setAttribute("cy", String(size / 2));
    arc.setAttribute("r", String(r1));
    arc.setAttribute("fill", "none");
    arc.setAttribute("stroke", "var(--bv-strengthening-dot)");
    arc.setAttribute("stroke-width", "1.6");
    arc.setAttribute("stroke-linecap", "round");
    arc.setAttribute("stroke-dasharray", `${r1 * 1.1} ${r1 * 6}`);
    svg.appendChild(arc);
    const inner = activeDocument.createElementNS(SVG_NS, "circle");
    inner.setAttribute("cx", String(size / 2));
    inner.setAttribute("cy", String(size / 2));
    inner.setAttribute("r", String(r2));
    inner.setAttribute("fill", "none");
    inner.setAttribute("stroke", "var(--bv-strengthening-rail)");
    inner.setAttribute("stroke-width", "1");
    inner.setAttribute("stroke-dasharray", `${r2 * 0.6} ${r2 * 3}`);
    inner.addClass("bv-spin-rev");
    svg.appendChild(inner);
    wrap.appendChild(svg);
    const pipWrap = wrap.createDiv({ cls: "bv-reading-pipwrap" });
    const pip = pipWrap.createSpan({ cls: "bv-reading-pip" });
    pip.setCssProps({ width: `${size * 0.13}px`, height: `${size * 0.13}px` });
    return wrap;
}
export function dot(parent: HTMLElement, state: BvState, size = 7): HTMLElement {
    const span = parent.createSpan({ cls: "bv-dot" });
    span.setCssProps({
        width: `${size}px`,
        height: `${size}px`,
        background: stateVar(state, "dot"),
    });
    return span;
}
