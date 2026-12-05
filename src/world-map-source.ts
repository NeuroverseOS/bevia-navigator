export const WORLD_MAP_SOURCE = String.raw `
var BWM_KINDS = [
  { key: 'strengthening', tag: 'emerging', label: 'Emerging', color: '#2f9e44', style: 'glow', desc: 'The same point, said again.' },
  { key: 'reappeared', tag: 'came-back', label: 'Came back', color: '#9c59d1', style: 'pulse', desc: 'Quiet for a while, then back.' },
  { key: 'changed', tag: 'shifted', label: 'Shifted', color: '#2f80d8', style: 'arrow', desc: 'A later meaning builds on an earlier one. An arrow runs from the earlier place to the newer.' },
  { key: 'recurring', tag: 'keeps-coming-up', label: 'Keeps coming up', color: '#12a594', style: 'glow', desc: 'Came up again, from a source it had not come from before.' },
  { key: 'unresolved', tag: 'unresolved', label: 'Unresolved', color: '#e8590c', style: 'ring', desc: 'Still open, or two meanings that may disagree.' },
  { key: 'conflict', tag: 'conflict', label: 'Conflict', color: '#e03131', style: 'ring', desc: 'Two declared rules disagree.' }
];
var BWM = { cell: 5, dot: 4, gapTop: 12, gapIn: 4, ladder: 1.2, lodTerritory: 0.5, lodContinentPx: 2, loose: '::loose' };

function bwmTags(meta) {
  var out = [];
  var fm = meta && meta.frontmatter;
  var ft = fm && (fm.tags !== undefined ? fm.tags : fm.tag);
  if (typeof ft === 'string') ft = ft.split(/[,\s]+/);
  if (Array.isArray(ft)) ft.forEach(function (t) { if (t !== null && t !== undefined) out.push(String(t).replace(/^#/, '').toLowerCase()); });
  if (meta && Array.isArray(meta.tags)) meta.tags.forEach(function (t) { if (t && t.tag) out.push(String(t.tag).replace(/^#/, '').toLowerCase()); });
  return out;
}
function bwmResolver(files) {
  var byPath = {}, byName = {};
  Object.keys(files).forEach(function (p) {
    if (!/\.md$/i.test(p)) return;
    var bare = p.replace(/\.md$/i, '').toLowerCase();
    byPath[bare] = p;
    var name = bare.split('/').pop();
    byName[name] = byName[name] === undefined ? p : null;
  });
  return function (link) {
    var l = String(link || '').split('#')[0].split('|')[0].trim().replace(/\.md$/i, '').toLowerCase();
    if (!l) return null;
    if (byPath[l]) return byPath[l];
    var n = byName[l.split('/').pop()];
    return n || null;
  };
}
function bwmClip(text, n) {
  var x = String(text || '').replace(/\s+/g, ' ').trim();
  if (x.length <= n) return x;
  var head = x.slice(0, n + 1).replace(/\s+\S*$/, '');
  return (head.length > 0 && head.length <= n ? head : x.slice(0, n)) + '…';
}
function bwmLinkIn(text) {
  var m = /\[\[([^\]|#]+)/.exec(String(text || ''));
  return m ? m[1] : null;
}

/* The World as the notes describe it: regions with their parent, and the pattern notes with the Territories they tie to. */
function bwmModel(files, resolve) {
  resolve = resolve || bwmResolver(files);
  var regions = {}, lists = { worldview: [], continent: [], territory: [] }, patterns = [];
  var kindByTag = {};
  BWM_KINDS.forEach(function (k) { kindByTag[k.tag] = k.key; });
  function dest(link, from) { try { return resolve(link, from) || null; } catch (e) { return null; } }
  function linksOf(path) {
    var meta = files[path] || {};
    return [].concat(meta.links || [], meta.frontmatterLinks || [], meta.embeds || []);
  }
  Object.keys(files).sort().forEach(function (path) {
    if (!/\.md$/i.test(path)) return;
    var meta = files[path] || {}, tags = bwmTags(meta), fm = meta.frontmatter || {};
    var label = (typeof fm.title === 'string' && fm.title) || path.replace(/\.md$/i, '').split('/').pop();
    var level = tags.indexOf('worldview') !== -1 ? 'worldview' : tags.indexOf('continent') !== -1 ? 'continent' : tags.indexOf('territory') !== -1 ? 'territory' : null;
    if (level) {
      var r = { path: path, label: label, level: level, date: String(fm.happened || fm.brought_in || ''), parent: null, children: [], order: 0 };
      regions[path] = r; lists[level].push(r);
      return;
    }
    if (tags.indexOf('attention') === -1) return;
    var kind = null;
    for (var i = 0; i < tags.length; i++) if (kindByTag[tags[i]]) { kind = kindByTag[tags[i]]; break; }
    if (!kind) return;
    patterns.push({ path: path, label: label, kind: kind, date: String(fm.date || ''), since: String(fm.since || ''), why: typeof fm.why === 'string' ? fm.why : '',
      understandings: Number(fm.understandings) || 0, earlier: bwmLinkIn(fm.earlier), newer: bwmLinkIn(fm.newer), territories: [] });
  });
  ['worldview', 'continent', 'territory'].forEach(function (level) {
    lists[level].sort(function (a, b) { var da = a.date || '9999', db = b.date || '9999'; return da < db ? -1 : da > db ? 1 : a.path < b.path ? -1 : a.path > b.path ? 1 : 0; });
    lists[level].forEach(function (r, i) { r.order = i; });
  });
  function adopt(parents, childLevel) {
    parents.forEach(function (p) {
      linksOf(p.path).forEach(function (l) {
        var c = regions[dest(l && l.link, p.path)];
        if (c && c.level === childLevel && !c.parent) { c.parent = p.path; p.children.push(c.path); }
      });
      p.children.sort(function (a, b) { return regions[a].order - regions[b].order; });
    });
  }
  adopt(lists.worldview, 'continent');
  adopt(lists.continent, 'territory');
  patterns.forEach(function (p) {
    var seen = {};
    linksOf(p.path).forEach(function (l) {
      var d = dest(l && l.link, p.path);
      if (d && regions[d] && regions[d].level === 'territory' && !seen[d]) { seen[d] = 1; p.territories.push(d); }
    });
    p.earlier = p.earlier ? dest(p.earlier, p.path) : null;
    p.newer = p.newer ? dest(p.newer, p.path) : null;
  });
  patterns.sort(function (a, b) { return a.date > b.date ? -1 : a.date < b.date ? 1 : a.path < b.path ? -1 : a.path > b.path ? 1 : 0; });
  return { regions: regions, worldviews: lists.worldview, continents: lists.continent, territories: lists.territory, patterns: patterns };
}

/* Circles placed one at a time, each at the first free spot going out from the middle. A circle never looks at a later
   one, so adding to the end of the list moves nothing already placed. */
function bwmPack(radii, gap) {
  var out = [], maxR = 1, i;
  for (i = 0; i < radii.length; i++) if (radii[i] > maxR) maxR = radii[i];
  var cell = 2 * maxR + gap, grid = {}, startAt = {};
  function key(cx, cy) { return cx + ':' + cy; }
  function free(x, y, r) {
    var cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    for (var a = cx - 1; a <= cx + 1; a++) for (var b = cy - 1; b <= cy + 1; b++) {
      var list = grid[key(a, b)];
      if (!list) continue;
      for (var j = 0; j < list.length; j++) {
        var o = list[j], dx = o.x - x, dy = o.y - y, need = o.r + r + gap;
        if (dx * dx + dy * dy < need * need) return false;
      }
    }
    return true;
  }
  for (i = 0; i < radii.length; i++) {
    var r = radii[i], step = Math.max(r * 0.5, 3), ring = startAt[r] || 0, x = 0, y = 0, found = false;
    while (!found) {
      var rho = ring * step, count = ring === 0 ? 1 : Math.max(6, Math.floor(6.2832 * rho / step));
      for (var c = 0; c < count; c++) {
        var ang = ring * 2.39996 + c * 6.2832 / count;
        x = Math.cos(ang) * rho; y = Math.sin(ang) * rho;
        if (free(x, y, r)) { found = true; break; }
      }
      if (!found) ring++;
    }
    startAt[r] = ring;
    var k = key(Math.floor(x / cell), Math.floor(y / cell));
    (grid[k] = grid[k] || []).push({ x: x, y: y, r: r });
    out.push({ x: x, y: y });
  }
  return out;
}
function bwmStep(r) { return Math.pow(BWM.ladder, Math.ceil(Math.log(Math.max(1, r)) / Math.log(BWM.ladder) - 1e-9)); }

/* Where everything sits. The same notes give the same numbers, every time. */
function bwmLayout(model) {
  var regions = model.regions, pos = {};
  function sunflower(children) {
    var n = Math.max(1, children.length), room = 1;
    while (room < n) room *= 2;
    return { r: BWM.cell * Math.sqrt(room) + BWM.dot + 2, kids: children.map(function (p, i) {
      var rho = BWM.cell * Math.sqrt(i + 0.5), ang = i * 2.39996;
      return { path: p, x: Math.cos(ang) * rho, y: Math.sin(ang) * rho };
    }) };
  }
  var cont = {};
  model.continents.forEach(function (c) { cont[c.path] = sunflower(c.children); });
  var looseKids = model.territories.filter(function (t) { return !t.parent; }).map(function (t) { return t.path; });
  if (looseKids.length) cont[BWM.loose] = sunflower(looseKids);
  var wv = {};
  model.worldviews.forEach(function (w) {
    var at = bwmPack(w.children.map(function (p) { return cont[p].r; }), BWM.gapIn), reach = 0, x0 = 0, y0 = 0, x1 = 0, y1 = 0;
    at.forEach(function (a, i) { var r = cont[w.children[i]].r; x0 = Math.min(x0, a.x - r); y0 = Math.min(y0, a.y - r); x1 = Math.max(x1, a.x + r); y1 = Math.max(y1, a.y + r); });
    // The Worldview's circle sits around its Continents (their middle), so two Continents do not leave half of it empty.
    var mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    at.forEach(function (a, i) { var dx = a.x - mx, dy = a.y - my, d = Math.sqrt(dx * dx + dy * dy) + cont[w.children[i]].r; if (d > reach) reach = d; });
    wv[w.path] = { r: bwmStep(Math.max(14, reach + BWM.gapIn)), kids: w.children.map(function (p, i) { return { path: p, x: at[i].x - mx, y: at[i].y - my }; }) };
  });
  var tops = model.worldviews.map(function (w) { return { path: w.path, r: wv[w.path].r }; })
    .concat(model.continents.filter(function (c) { return !c.parent; }).map(function (c) { return { path: c.path, r: cont[c.path].r }; }));
  if (cont[BWM.loose]) tops.push({ path: BWM.loose, r: cont[BWM.loose].r });
  var topAt = bwmPack(tops.map(function (t) { return t.r; }), BWM.gapTop), R = 1, box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  var out = { worldview: [], continent: [], territory: [] };
  function placeContinent(path, x, y) {
    var c = cont[path], loose = path === BWM.loose;
    var item = { path: loose ? '' : path, label: loose ? 'Not in a continent yet' : regions[path].label, level: 'continent', x: x, y: y, r: c.r, loose: loose, count: c.kids.length };
    if (!loose) pos[path] = item;
    out.continent.push(item);
    c.kids.forEach(function (k) {
      var t = { path: k.path, label: regions[k.path].label, level: 'territory', x: x + k.x, y: y + k.y, r: BWM.dot };
      pos[k.path] = t; out.territory.push(t);
    });
  }
  tops.forEach(function (t, i) {
    var x = topAt[i].x, y = topAt[i].y, d = Math.sqrt(x * x + y * y) + t.r;
    if (d > R) R = d;
    box.x0 = Math.min(box.x0, x - t.r); box.y0 = Math.min(box.y0, y - t.r); box.x1 = Math.max(box.x1, x + t.r); box.y1 = Math.max(box.y1, y + t.r);
    if (wv[t.path]) {
      var item = { path: t.path, label: regions[t.path].label, level: 'worldview', x: x, y: y, r: t.r, count: wv[t.path].kids.length };
      pos[t.path] = item; out.worldview.push(item);
      wv[t.path].kids.forEach(function (k) { placeContinent(k.path, x + k.x, y + k.y); });
    } else placeContinent(t.path, x, y);
  });
  if (!tops.length) box = { x0: -1, y0: -1, x1: 1, y1: 1 };
  return { pos: pos, R: R, box: box, worldviews: out.worldview, continents: out.continent, territories: out.territory };
}
/* Level of detail: the zoom that fits the World in a window, and how much is drawn at a zoom. */
function bwmFit(layout, W, H) { return Math.max(0.01, Math.min(8, 0.94 * Math.min(W / (layout.box.x1 - layout.box.x0), H / (layout.box.y1 - layout.box.y0)))); }
function bwmVisible(layout, k) {
  var c = 0;
  layout.continents.forEach(function (x) { if (x.r * k >= BWM.lodContinentPx) c++; });
  return { worldviews: layout.worldviews.length, continents: c, territories: k >= BWM.lodTerritory ? layout.territories.length : 0 };
}
function bwmCounts(model) {
  var out = {};
  BWM_KINDS.forEach(function (k) { out[k.key] = 0; });
  model.patterns.forEach(function (p) { out[p.kind]++; });
  return out;
}
/* One overlay: the Territories a kind's patterns light, each with its patterns (newest first), and any arrows. */
function bwmOverlay(model, layout, kindKey) {
  var kind = null;
  BWM_KINDS.forEach(function (k) { if (k.key === kindKey) kind = k; });
  if (!kind) return null;
  var marks = {}, arrows = [], shown = 0, unplaced = 0;
  function mark(path, p, main) {
    var at = layout.pos[path];
    if (!at) return false;
    var m = marks[path] || (marks[path] = { path: path, label: at.label, x: at.x, y: at.y, main: false, patterns: [] });
    if (m.patterns.indexOf(p) === -1) m.patterns.push(p);
    if (main) m.main = true;
    return true;
  }
  model.patterns.forEach(function (p) {
    if (p.kind !== kind.key) return;
    var any = false;
    p.territories.forEach(function (t, i) { if (mark(t, p, i === 0)) any = true; });
    if (kind.style === 'arrow' && p.earlier && p.newer && p.earlier !== p.newer && layout.pos[p.earlier] && layout.pos[p.newer]) {
      mark(p.earlier, p, false); mark(p.newer, p, true); any = true;
      arrows.push({ from: p.earlier, to: p.newer, pattern: p });
    }
    if (any) shown++; else unplaced++;
  });
  var list = Object.keys(marks).sort().map(function (k) { return marks[k]; });
  return { kind: kind.key, label: kind.label, color: kind.color, style: kind.style, cls: 'bevia-wm-' + kind.style, marks: list, arrows: arrows, patterns: shown + unplaced, unplaced: unplaced };
}

/* The page: overlay buttons with counts, find a place, the canvas. host is any element; opts = { files, resolve,
   open(path), empty }. Returns { destroy, setFiles, fit }. */
function bwmMount(host, opts) {
  var doc = host.ownerDocument, win = doc.defaultView;
  function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function fmt(n) { return Number(n).toLocaleString(); }
  function many(n, one, more) { return fmt(n) + ' ' + (n === 1 ? one : more); }
  var model, layout, counts;
  var root = el('div', 'bevia-wm');
  var bar = el('div', 'bevia-wm-bar');
  var chips = el('div', 'bevia-wm-chips');
  chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'What to light up');
  bar.appendChild(chips);
  var tools = el('div', 'bevia-wm-tools');
  var searchWrap = el('div', 'bevia-wm-search');
  var search = el('input');
  search.type = 'search'; search.placeholder = 'Find a place'; search.setAttribute('aria-label', 'Find a place');
  var results = el('div', 'bevia-wm-results');
  searchWrap.appendChild(search); searchWrap.appendChild(results);
  tools.appendChild(searchWrap);
  var zooms = el('div', 'bevia-wm-zoom');
  function zb(text, label, fn) { var b = el('button', '', text); b.type = 'button'; b.setAttribute('aria-label', label); b.title = label; b.addEventListener('click', fn); zooms.appendChild(b); }
  zb('−', 'Zoom out', function () { zoomBy(1 / 1.5); });
  zb('+', 'Zoom in', function () { zoomBy(1.5); });
  zb('Whole World', 'Show the whole World', function () { fit(true); });
  tools.appendChild(zooms);
  bar.appendChild(tools);
  var info = el('div', 'bevia-wm-info');
  bar.appendChild(info);
  root.appendChild(bar);
  var stage = el('div', 'bevia-wm-stage');
  var canvas = el('canvas', 'bevia-wm-canvas');
  canvas.setAttribute('tabindex', '0'); canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'The map of your World');
  stage.appendChild(canvas);
  var tip = el('div', 'bevia-wm-tip');
  stage.appendChild(tip);
  root.appendChild(stage);
  host.appendChild(root);

  var s = { k: 1, x: 0, y: 0, W: 0, H: 0, dpr: 1, kind: '', ov: null, hover: null, focus: null, raf: 0, dead: false, fitted: false, touched: false, chosen: false, palAt: 0, anim: null };
  var ctx = canvas.getContext('2d');
  var pal = { bg: '#ffffff', text: '#222222', muted: '#777777', dark: false, font: 'system-ui, -apple-system, sans-serif' };
  var still = false;
  try { still = !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { still = false; }
  function saved() { try { return win.localStorage.getItem('bevia-world-map-overlay'); } catch (e) { return null; } }
  function save(k) { try { win.localStorage.setItem('bevia-world-map-overlay', k); } catch (e) { /* not kept */ } }
  function rgb(c) {
    var m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/.exec(c || '');
    if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
    m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c || '');
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
  }
  function readTheme() {
    var cs = win.getComputedStyle(root), bg = rgb(cs.backgroundColor), tx = rgb(cs.color);
    if (!bg || /rgba\([^)]*,\s*0\s*\)/.test(cs.backgroundColor)) bg = doc.body.classList.contains('theme-dark') ? [30, 30, 30] : [255, 255, 255];
    if (!tx) tx = [34, 34, 34];
    pal.dark = (bg[0] * 299 + bg[1] * 587 + bg[2] * 114) / 1000 < 128;
    pal.bg = 'rgb(' + bg.join(',') + ')';
    pal.t = tx;
    pal.text = 'rgb(' + tx.join(',') + ')';
    pal.font = cs.fontFamily || pal.font;
  }
  function ink(a) { return 'rgba(' + pal.t[0] + ',' + pal.t[1] + ',' + pal.t[2] + ',' + a + ')'; }

  function toWorld(px, py) { return { x: (px - s.x) / s.k, y: (py - s.y) / s.k }; }
  function setView(k, x, y) { s.k = Math.max(0.01, Math.min(40, k)); s.x = x; s.y = y; schedule(); describe(); }
  function zoomAt(px, py, factor) {
    var k = Math.max(0.01, Math.min(40, s.k * factor)), w = toWorld(px, py);
    setView(k, px - w.x * k, py - w.y * k);
  }
  function zoomBy(f) { s.touched = true; glide(Math.max(0.01, Math.min(40, s.k * f)), null); }
  function glide(k, at) {
    var c = at || toWorld(s.W / 2, s.H / 2), from = { k: s.k, x: s.x, y: s.y }, to = { k: k, x: s.W / 2 - c.x * k, y: s.H / 2 - c.y * k };
    if (still) { setView(to.k, to.x, to.y); return; }
    var t0 = Date.now(), run = (s.anim = {});
    (function tick() {
      if (s.dead || s.anim !== run) return;
      var t = Math.min(1, (Date.now() - t0) / 320), e = t * (2 - t);
      setView(from.k + (to.k - from.k) * e, from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
      if (t < 1) win.requestAnimationFrame(tick);
    })();
  }
  function fit(smooth) {
    if (!layout || s.W < 2) return;
    s.fitted = true;
    var k = bwmFit(layout, s.W, s.H), mid = { x: (layout.box.x0 + layout.box.x1) / 2, y: (layout.box.y0 + layout.box.y1) / 2 };
    if (smooth) { s.touched = false; glide(k, mid); } else setView(k, s.W / 2 - mid.x * k, s.H / 2 - mid.y * k);
  }

  function markRadius() { return Math.max(BWM.dot * 1.25, 3.4 / s.k); }
  function draw() {
    if (!ctx || s.dead) return;
    var now = Date.now();
    if (now - s.palAt > 1000) { readTheme(); s.palAt = now; }
    var dpr = s.dpr, k = s.k, W = s.W, H = s.H;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = pal.bg; ctx.fillRect(0, 0, W, H);
    if (!layout) return;
    var a = toWorld(0, 0), b = toWorld(W, H);
    function seen(o, pad) { return o.x + o.r + pad >= a.x && o.x - o.r - pad <= b.x && o.y + o.r + pad >= a.y && o.y - o.r - pad <= b.y; }
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * s.x, dpr * s.y);
    var lit = !!s.ov, i, o;
    ctx.lineWidth = 1 / k;
    ctx.fillStyle = ink(pal.dark ? 0.07 : 0.045); ctx.strokeStyle = ink(0.22);
    for (i = 0; i < layout.worldviews.length; i++) { o = layout.worldviews[i]; if (!seen(o, 0)) continue; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 6.2832); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = ink(pal.dark ? 0.09 : 0.06); ctx.strokeStyle = ink(0.14);
    for (i = 0; i < layout.continents.length; i++) {
      o = layout.continents[i];
      if (o.r * k < BWM.lodContinentPx || !seen(o, 0)) continue;
      ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, 6.2832); ctx.fill();
      if (o.r * k >= 6) ctx.stroke();
    }
    var showT = k >= BWM.lodTerritory;
    if (showT) {
      ctx.fillStyle = ink(lit ? 0.2 : 0.34);
      ctx.beginPath();
      for (i = 0; i < layout.territories.length; i++) { o = layout.territories[i]; if (!seen(o, 0)) continue; ctx.moveTo(o.x + o.r, o.y); ctx.arc(o.x, o.y, o.r, 0, 6.2832); }
      ctx.fill();
    }
    if (s.ov) {
      var ov = s.ov, rr = markRadius(), m;
      ctx.strokeStyle = ov.color; ctx.fillStyle = ov.color;
      if (ov.arrows.length) {
        ctx.globalAlpha = 0.75; ctx.lineWidth = 1.5 / k;
        for (i = 0; i < ov.arrows.length; i++) {
          var f = layout.pos[ov.arrows[i].from], t = layout.pos[ov.arrows[i].to];
          var dx = t.x - f.x, dy = t.y - f.y, len = Math.sqrt(dx * dx + dy * dy);
          if (len < 1e-6) continue;
          var ux = dx / len, uy = dy / len, hx = t.x - ux * rr * 1.3, hy = t.y - uy * rr * 1.3, hs = Math.min(8 / k, len / 3);
          ctx.beginPath(); ctx.moveTo(f.x + ux * rr, f.y + uy * rr); ctx.lineTo(hx, hy); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx - ux * hs - uy * hs * 0.5, hy - uy * hs + ux * hs * 0.5); ctx.lineTo(hx - ux * hs + uy * hs * 0.5, hy - uy * hs - ux * hs * 0.5); ctx.closePath(); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      for (i = 0; i < ov.marks.length; i++) {
        m = ov.marks[i];
        if (m.x + rr * 6 < a.x || m.x - rr * 6 > b.x || m.y + rr * 6 < a.y || m.y - rr * 6 > b.y) continue;
        var more = Math.min(4, m.patterns.length - 1);
        if (ov.style === 'pulse') {
          var ph = still ? 0.45 : ((now / 1800) + (i % 7) / 7) % 1;
          ctx.globalAlpha = (1 - ph) * 0.7; ctx.lineWidth = 1.5 / k;
          ctx.beginPath(); ctx.arc(m.x, m.y, rr * (1.3 + ph * (2.6 + more * 0.4)), 0, 6.2832); ctx.stroke();
        } else if (ov.style === 'ring') {
          ctx.globalAlpha = 0.9; ctx.lineWidth = 1.7 / k;
          ctx.beginPath(); ctx.arc(m.x, m.y, rr * (1.9 + more * 0.25), 0, 6.2832); ctx.stroke();
        } else {
          ctx.globalAlpha = m.main ? 0.22 : 0.12;
          ctx.beginPath(); ctx.arc(m.x, m.y, rr * (2.6 + more * 0.5), 0, 6.2832); ctx.fill();
        }
        ctx.globalAlpha = m.main ? 1 : 0.55;
        ctx.beginPath(); ctx.arc(m.x, m.y, rr, 0, 6.2832); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    var ring = s.focus || (s.hover && s.hover.item);
    if (ring) { ctx.strokeStyle = pal.text; ctx.lineWidth = 2 / k; ctx.beginPath(); ctx.arc(ring.x, ring.y, Math.max(ring.r, markRadius()) + 3 / k, 0, 6.2832); ctx.stroke(); }

    // Names, in screen space: no name over another, the largest things first.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.lineJoin = 'round';
    var boxes = [];
    function put(text, sx, sy, color, weight) {
      ctx.font = weight + ' 12px ' + pal.font;
      var w = ctx.measureText(text).width, bx = sx - w / 2 - 3, by = sy - 2, bw = w + 6, bh = 17;
      if (bx < 0 || bx + bw > W || by < 0 || by + bh > H) return false;
      for (var z = 0; z < boxes.length; z++) { var q = boxes[z]; if (bx < q[0] + q[2] && bx + bw > q[0] && by < q[1] + q[3] && by + bh > q[1]) return false; }
      boxes.push([bx, by, bw, bh]);
      ctx.strokeStyle = pal.bg; ctx.lineWidth = 3.5; ctx.strokeText(text, sx, sy);
      ctx.fillStyle = color; ctx.fillText(text, sx, sy);
      return true;
    }
    function sx(o) { return o.x * k + s.x; }
    function sy(o) { return o.y * k + s.y; }
    if (ring && ring.label) put(bwmClip(ring.label, 44), sx(ring), sy(ring) + Math.max(ring.r * k, 4) + 5, pal.text, '600');
    if (s.ov) {
      var top = s.ov.marks.slice().sort(function (p, q) { return q.patterns.length - p.patterns.length || (p.path < q.path ? -1 : 1); }), put1 = 0;
      for (i = 0; i < top.length && put1 < (k >= 1.2 ? 40 : 10); i++) {
        if (top[i].x < a.x || top[i].x > b.x || top[i].y < a.y || top[i].y > b.y) continue;
        if (put(bwmClip(top[i].label, 30), sx(top[i]), sy(top[i]) + markRadius() * k + 4, s.ov.color, '600')) put1++;
      }
    }
    var big = {};
    layout.worldviews.slice().sort(function (p, q) { return q.r - p.r || (p.path < q.path ? -1 : 1); }).slice(0, 8).forEach(function (w) { big[w.path] = 1; });
    for (i = 0; i < layout.worldviews.length; i++) {
      o = layout.worldviews[i];
      var pr = o.r * k;
      if ((pr < 44 && !(big[o.path] && pr >= 12)) || !seen(o, 0)) continue;
      var room = Math.floor(pr * 1.5 / 6.6);
      var ty = sy(o) - pr + 7;
      if (ty < 6 && sy(o) + pr > 60) ty = 6;
      put(bwmClip(o.label, Math.max(30, Math.min(60, room))), sx(o), ty, ink(0.92), '600');
    }
    for (i = 0; i < layout.continents.length; i++) {
      o = layout.continents[i];
      var cr = o.r * k;
      if (cr < 34 || !seen(o, 0)) continue;
      put(bwmClip(o.label, Math.max(o.loose ? 22 : 8, Math.min(44, Math.floor(cr * 1.7 / 6.6)))), sx(o), sy(o) - cr + 5, ink(0.78), '500');
    }
    if (k >= 3) {
      var n = 0;
      for (i = 0; i < layout.territories.length && n < 160; i++) {
        o = layout.territories[i];
        if (o.x < a.x || o.x > b.x || o.y < a.y || o.y > b.y) continue;
        if (put(bwmClip(o.label, k >= 6 ? 40 : 22), sx(o), sy(o) + o.r * k + 3, ink(0.7), '400')) n++;
      }
    }
  }
  function schedule() { if (!s.raf && !s.dead) s.raf = win.requestAnimationFrame(function () { s.raf = 0; draw(); if (s.ov && s.ov.style === 'pulse' && !still && s.ov.marks.length) schedule(); }); }

  function hit(px, py) {
    if (!layout) return null;
    var w = toWorld(px, py), i, o, best = null, bd = Infinity, d, lim;
    if (s.ov) {
      lim = Math.max(markRadius() * 1.7, 9 / s.k);
      for (i = 0; i < s.ov.marks.length; i++) { o = s.ov.marks[i]; d = (o.x - w.x) * (o.x - w.x) + (o.y - w.y) * (o.y - w.y); if (d < lim * lim && d < bd) { best = o; bd = d; } }
      if (best) return { mark: best, item: layout.pos[best.path] };
    }
    if (s.k >= BWM.lodTerritory) {
      lim = Math.max(BWM.dot, 6 / s.k);
      for (i = 0; i < layout.territories.length; i++) { o = layout.territories[i]; d = (o.x - w.x) * (o.x - w.x) + (o.y - w.y) * (o.y - w.y); if (d < lim * lim && d < bd) { best = o; bd = d; } }
      if (best) return { item: best };
    }
    var lists = [layout.continents, layout.worldviews];
    for (var l = 0; l < 2; l++) for (i = 0; i < lists[l].length; i++) {
      o = lists[l][i];
      if (l === 0 && o.r * s.k < 5) continue;
      d = (o.x - w.x) * (o.x - w.x) + (o.y - w.y) * (o.y - w.y);
      if (d <= o.r * o.r) return { item: o };
    }
    return null;
  }
  function showTip(h, px, py) {
    tip.textContent = '';
    if (!h) { tip.style.display = 'none'; return; }
    var it = h.item;
    tip.appendChild(el('div', 'bevia-wm-tip-name', it.label));
    if (h.mark) {
      h.mark.patterns.slice(0, 3).forEach(function (p) { tip.appendChild(el('div', 'bevia-wm-tip-line', p.label + (p.why ? ' — ' + p.why : ''))); });
      if (h.mark.patterns.length > 3) tip.appendChild(el('div', 'bevia-wm-tip-kind', 'and ' + many(h.mark.patterns.length - 3, 'more', 'more')));
      tip.appendChild(el('div', 'bevia-wm-tip-kind', 'Click to open ' + (h.mark.patterns.length === 1 ? 'it' : 'the newest')));
    } else {
      tip.appendChild(el('div', 'bevia-wm-tip-kind', it.level === 'worldview' ? 'Worldview · ' + many(it.count, 'continent', 'continents')
        : it.level === 'continent' ? (it.loose ? many(it.count, 'territory', 'territories') : 'Continent · ' + many(it.count, 'territory', 'territories')) : 'Territory'));
    }
    tip.style.display = 'block';
    var tw = tip.offsetWidth || 240, th = tip.offsetHeight || 60;
    tip.style.left = Math.max(4, Math.min(px + 14, s.W - tw - 4)) + 'px';
    tip.style.top = Math.max(4, py + 16 + th > s.H ? py - th - 10 : py + 16) + 'px';
  }
  function openHit(h) {
    if (!h || !opts.open) return;
    var path = h.mark ? h.mark.patterns[0].path : h.item.path;
    if (path) opts.open(path);
  }

  // Pointer: drag to move, wheel or pinch to zoom, click to open.
  var pts = {}, down = null, pinch = 0;
  function local(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function onDown(e) {
    var p = local(e); pts[e.pointerId] = p;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
    var ids = Object.keys(pts);
    if (ids.length === 1) down = { x: p.x, y: p.y, vx: s.x, vy: s.y, moved: false };
    else if (ids.length === 2) { var q = pts[ids[0]], r2 = pts[ids[1]]; pinch = Math.sqrt((q.x - r2.x) * (q.x - r2.x) + (q.y - r2.y) * (q.y - r2.y)); down = null; }
    s.anim = null;
  }
  function onMove(e) {
    var p = local(e), ids;
    if (pts[e.pointerId]) {
      pts[e.pointerId] = p; ids = Object.keys(pts);
      if (ids.length === 2 && pinch > 0) {
        var q = pts[ids[0]], r2 = pts[ids[1]], dist = Math.sqrt((q.x - r2.x) * (q.x - r2.x) + (q.y - r2.y) * (q.y - r2.y));
        if (dist > 0) { s.touched = true; zoomAt((q.x + r2.x) / 2, (q.y + r2.y) / 2, dist / pinch); pinch = dist; }
        return;
      }
      if (down) {
        if (Math.abs(p.x - down.x) + Math.abs(p.y - down.y) > 4) down.moved = true;
        if (down.moved) { s.touched = true; canvas.classList.add('is-dragging'); showTip(null); setView(s.k, down.vx + p.x - down.x, down.vy + p.y - down.y); }
        return;
      }
    }
    var h = hit(p.x, p.y);
    var same = (h && h.item) === (s.hover && s.hover.item) && !!(h && h.mark) === !!(s.hover && s.hover.mark);
    s.hover = h;
    canvas.style.cursor = h && (h.mark || h.item.path) ? 'pointer' : 'grab';
    showTip(h, p.x, p.y);
    if (!same) schedule();
  }
  function onUp(e) {
    var p = local(e), was = down;
    delete pts[e.pointerId];
    if (Object.keys(pts).length < 2) pinch = 0;
    canvas.classList.remove('is-dragging');
    down = null;
    if (was && !was.moved && e.type === 'pointerup') { s.focus = null; openHit(hit(p.x, p.y)); schedule(); }
  }
  function onWheel(e) {
    e.preventDefault();
    s.touched = true; s.anim = null;
    var p = local(e), dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomAt(p.x, p.y, Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0016)));
  }
  function onKey(e) {
    if (e.key === '+' || e.key === '=') zoomBy(1.5);
    else if (e.key === '-' || e.key === '_') zoomBy(1 / 1.5);
    else if (e.key === '0') fit(true);
    else if (e.key === 'ArrowLeft') setView(s.k, s.x + 60, s.y);
    else if (e.key === 'ArrowRight') setView(s.k, s.x - 60, s.y);
    else if (e.key === 'ArrowUp') setView(s.k, s.x, s.y + 60);
    else if (e.key === 'ArrowDown') setView(s.k, s.x, s.y - 60);
    else return;
    e.preventDefault();
  }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', function () { if (!down) { s.hover = null; showTip(null); schedule(); } });
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKey);

  function describe() {
    if (!layout) return;
    info.textContent = '';
    if (!layout.worldviews.length && !layout.continents.length && !layout.territories.length) { info.textContent = opts.empty || 'No regions to draw yet.'; return; }
    var parts = [];
    if (layout.worldviews.length) parts.push(many(layout.worldviews.length, 'worldview', 'worldviews'));
    if (model.continents.length) parts.push(many(model.continents.length, 'continent', 'continents'));
    parts.push(many(layout.territories.length, 'territory', 'territories'));
    var text = parts.join(' · ');
    if (layout.territories.length && s.k < BWM.lodTerritory) text += ' — zoom in to see each territory';
    info.appendChild(el('span', 'bevia-wm-info-base', text));
    if (s.ov) {
      var o = s.ov, line = o.label + ': ' + many(o.patterns, 'pattern', 'patterns') + (o.marks.length ? ', lit on ' + many(o.marks.length, 'territory', 'territories') : '')
        + (o.unplaced ? ' (' + fmt(o.unplaced) + ' tied to no territory on this map)' : '') + '. ';
      var k0 = null; BWM_KINDS.forEach(function (k) { if (k.key === o.kind) k0 = k; });
      var span = el('span', 'bevia-wm-info-ov', line + (k0 ? k0.desc : ''));
      info.appendChild(span);
    }
  }
  function setOverlay(kind) {
    s.kind = kind || ''; s.chosen = true;
    s.ov = s.kind && layout ? bwmOverlay(model, layout, s.kind) : null;
    save(s.kind || 'none');
    Array.prototype.forEach.call(chips.children, function (b) { var on = b.getAttribute('data-kind') === s.kind; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    s.hover = null; showTip(null);
    describe(); schedule();
  }
  function buildChips() {
    chips.textContent = '';
    function chip(kind, label, color, n, title) {
      var b = el('button', 'bevia-wm-chip'); b.type = 'button'; b.setAttribute('data-kind', kind); if (title) b.title = title;
      if (color) { var d = el('span', 'bevia-wm-dot'); d.style.background = color; b.appendChild(d); }
      b.appendChild(el('span', '', label));
      if (n !== null) b.appendChild(el('span', 'bevia-wm-n', fmt(n)));
      if (n === 0) b.disabled = true;
      b.addEventListener('click', function () { setOverlay(kind); });
      chips.appendChild(b);
    }
    chip('', 'Just the map', '', null, 'The World with nothing lit');
    BWM_KINDS.forEach(function (k) { chip(k.key, k.label, k.color, counts[k.key], k.desc); });
  }
  function renderResults() {
    results.textContent = '';
    var q = search.value.trim().toLowerCase();
    if (!q || !layout) { results.style.display = 'none'; return; }
    var hits = [], lists = [layout.worldviews, layout.continents, layout.territories];
    for (var l = 0; l < 3; l++) for (var i = 0; i < lists[l].length && hits.length < 8; i++) if (lists[l][i].path && lists[l][i].label.toLowerCase().indexOf(q) !== -1) hits.push(lists[l][i]);
    if (!hits.length) { results.appendChild(el('div', 'bevia-wm-none', 'No place on this map is called that.')); results.style.display = 'block'; return; }
    hits.forEach(function (it) {
      var b = el('button', 'bevia-wm-hit'); b.type = 'button';
      b.appendChild(el('span', 'bevia-wm-hit-kind', it.level.charAt(0).toUpperCase() + it.level.slice(1)));
      b.appendChild(el('span', '', it.label));
      b.addEventListener('click', function () { results.style.display = 'none'; s.focus = it; s.touched = true; glide(Math.max(s.k, Math.min(12, 0.3 * Math.min(s.W, s.H) / Math.max(it.r, 6))), { x: it.x, y: it.y }); });
      results.appendChild(b);
    });
    results.style.display = 'block';
  }
  search.addEventListener('input', renderResults);
  search.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var b = results.querySelector('.bevia-wm-hit'); if (b) b.click(); } });

  function resize() {
    if (s.dead) return;
    var r = stage.getBoundingClientRect(), W = Math.max(1, Math.floor(r.width)), H = Math.max(1, Math.floor(r.height));
    if (W === s.W && H === s.H) return;
    var cx = s.W ? toWorld(s.W / 2, s.H / 2) : null;
    s.dpr = Math.min(win.devicePixelRatio || 1, 2);
    s.W = W; s.H = H;
    canvas.width = Math.round(W * s.dpr); canvas.height = Math.round(H * s.dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    if (!s.fitted || !s.touched) fit(false);
    else if (cx) setView(s.k, W / 2 - cx.x * s.k, H / 2 - cx.y * s.k);
    draw();
  }
  var ro = null;
  if (typeof win.ResizeObserver === 'function') { ro = new win.ResizeObserver(resize); ro.observe(stage); }
  win.addEventListener('resize', resize);

  function setFiles(files, resolve) {
    model = bwmModel(files, resolve); layout = bwmLayout(model); counts = bwmCounts(model);
    buildChips();
    var want = s.kind;
    if (!s.chosen) {
      s.chosen = true;
      var sv = saved();
      if (sv === 'none') want = '';
      else if (sv && counts[sv]) want = sv;
      else { want = ''; for (var i = 0; i < BWM_KINDS.length; i++) if (counts[BWM_KINDS[i].key]) { want = BWM_KINDS[i].key; break; } }
    }
    if (want && !counts[want]) want = '';
    s.focus = null;
    s.kind = want;
    s.ov = want ? bwmOverlay(model, layout, want) : null;
    Array.prototype.forEach.call(chips.children, function (b) { var on = b.getAttribute('data-kind') === s.kind; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    if (!s.touched) fit(false);
    describe(); schedule();
  }
  readTheme();
  setFiles(opts.files, opts.resolve);
  resize();
  return {
    destroy: function () {
      s.dead = true;
      if (s.raf) win.cancelAnimationFrame(s.raf);
      if (ro) ro.disconnect();
      win.removeEventListener('resize', resize);
      root.remove();
    },
    setFiles: setFiles,
    fit: function () { fit(true); }
  };
}
`;
export const WORLD_MAP_CSS = `.bevia-wm { display: flex; flex-direction: column; height: 100%; min-height: 0; width: 100%; background: var(--background-primary, #fff); color: var(--text-normal, #222); font-family: var(--font-interface, system-ui, sans-serif); box-sizing: border-box; }
.bevia-wm * { box-sizing: border-box; }
.bevia-wm-bar { display: flex; flex-direction: column; gap: 8px; padding: 10px 16px 8px; border-bottom: 1px solid var(--background-modifier-border, rgba(128,128,128,0.25)); }
.bevia-wm-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.bevia-wm button { font: inherit; font-size: 0.9em; cursor: pointer; border-radius: 6px; border: 1px solid var(--background-modifier-border, rgba(128,128,128,0.35)); background: var(--background-secondary, rgba(128,128,128,0.08)); color: inherit; padding: 5px 10px; height: auto; box-shadow: none; }
.bevia-wm button:disabled { opacity: 0.45; cursor: default; }
.bevia-wm button:focus-visible, .bevia-wm-canvas:focus-visible, .bevia-wm-search input:focus-visible { outline: 2px solid var(--interactive-accent, #6b5bd2); outline-offset: 1px; }
.bevia-wm-chip { display: inline-flex; align-items: center; gap: 6px; }
.bevia-wm .bevia-wm-chip.is-on { background: var(--interactive-accent, #6b5bd2); color: var(--text-on-accent, #fff); border-color: transparent; }
.bevia-wm-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; flex: none; }
.bevia-wm-chip.is-on .bevia-wm-dot { box-shadow: 0 0 0 1.5px var(--text-on-accent, #fff); }
.bevia-wm-n { opacity: 0.75; font-variant-numeric: tabular-nums; }
.bevia-wm-tools { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.bevia-wm-search { position: relative; flex: 1 1 200px; max-width: 360px; min-width: 0; }
.bevia-wm-search input { width: 100%; font: inherit; font-size: 0.9em; padding: 5px 10px; border-radius: 6px; border: 1px solid var(--background-modifier-border, rgba(128,128,128,0.35)); background: var(--background-primary, transparent); color: inherit; }
.bevia-wm-results { display: none; position: absolute; left: 0; right: 0; top: 100%; z-index: 3; margin-top: 4px; background: var(--background-primary, #fff); border: 1px solid var(--background-modifier-border, rgba(128,128,128,0.35)); border-radius: 6px; max-height: 50vh; overflow-y: auto; }
.bevia-wm .bevia-wm-hit { display: flex; gap: 8px; width: 100%; text-align: left; border: 0; border-radius: 0; background: transparent; padding: 7px 10px; overflow-wrap: anywhere; }
.bevia-wm .bevia-wm-hit:hover { background: var(--background-modifier-hover, rgba(128,128,128,0.12)); }
.bevia-wm-hit-kind { color: var(--text-muted, #777); flex: none; }
.bevia-wm-none { padding: 8px 10px; color: var(--text-muted, #777); font-size: 0.9em; }
.bevia-wm-zoom { display: inline-flex; gap: 4px; }
.bevia-wm-info { font-size: 0.85em; color: var(--text-muted, #777); display: flex; flex-direction: column; gap: 2px; }
.bevia-wm-info-ov { color: var(--text-normal, #222); }
.bevia-wm-stage { position: relative; flex: 1; min-height: 0; overflow: hidden; touch-action: none; }
.bevia-wm-canvas { display: block; cursor: grab; outline-offset: -2px; }
.bevia-wm-canvas.is-dragging { cursor: grabbing; }
.bevia-wm-tip { display: none; position: absolute; pointer-events: none; max-width: min(320px, calc(100% - 8px)); padding: 6px 9px; border-radius: 6px; font-size: 0.85em; line-height: 1.35; background: var(--background-secondary, #f4f4f4); color: var(--text-normal, #222); border: 1px solid var(--background-modifier-border, rgba(128,128,128,0.35)); box-shadow: 0 2px 8px rgba(0,0,0,0.18); overflow-wrap: anywhere; }
.bevia-wm-tip-name { font-weight: 600; }
.bevia-wm-tip-line { margin-top: 4px; }
.bevia-wm-tip-kind { margin-top: 4px; color: var(--text-muted, #777); }
@media (max-width: 600px) { .bevia-wm-bar { padding: 8px 16px 6px; gap: 6px; } .bevia-wm button { padding: 5px 8px; } }
`;
export interface WorldMapNote {
    frontmatter?: Record<string, unknown>;
    tags?: Array<{
        tag: string;
    }>;
    links?: Array<{
        link: string;
    }>;
    frontmatterLinks?: Array<{
        link: string;
    }>;
    embeds?: Array<{
        link: string;
    }>;
}
export interface WorldMapHandle {
    destroy(): void;
    setFiles(files: Record<string, WorldMapNote>, resolve?: (link: string, from: string) => string | null): void;
    fit(): void;
}
export interface WorldMapApi {
    BWM_KINDS: Array<{
        key: string;
        tag: string;
        label: string;
        color: string;
        style: string;
        desc: string;
    }>;
    bwmModel(files: Record<string, WorldMapNote>, resolve?: (link: string, from: string) => string | null): unknown;
    bwmLayout(model: unknown): unknown;
    bwmFit(layout: unknown, w: number, h: number): number;
    bwmVisible(layout: unknown, k: number): {
        worldviews: number;
        continents: number;
        territories: number;
    };
    bwmOverlay(model: unknown, layout: unknown, kind: string): unknown;
    bwmCounts(model: unknown): Record<string, number>;
    bwmMount(host: object, opts: {
        files: Record<string, WorldMapNote>;
        resolve?: (link: string, from: string) => string | null;
        open?: (path: string) => void;
        empty?: string;
    }): WorldMapHandle;
}
export const WORLD_MAP_EXPORTS = "export { BWM_KINDS, bwmModel, bwmLayout, bwmFit, bwmVisible, bwmOverlay, bwmCounts, bwmMount };";
