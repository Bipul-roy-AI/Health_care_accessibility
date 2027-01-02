/* Research article (research.html): draws the multi-panel figures, opens the interactive appendix and prints.
   Values and map shapes: data/research/figures.json, built by scripts/build_research_figures.py.
   Each figure is one SVG. Panels are laid out on a 12-column grid, or two columns on a phone, and drawn again when the
   language, theme or width changes. */
'use strict';
(() => {
  const $ = (s, root = document) => root.querySelector(s), $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const T = (pair) => (Array.isArray(pair) ? window.SiteI18n.t(pair[0], pair[1]) : pair);
  const N = (v, d = 0) => window.SiteI18n.number(v, d).replace('-', '−');
  const place = (name) => (window.NamesBn ? window.NamesBn.name(name) : name);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const FONT = '"Source Sans 3",system-ui,-apple-system,"Segoe UI","Noto Sans Bengali",sans-serif';
  let D = null, dark = false;

  // ---------- Colours ----------
  const INK = { light: { ink: '#1b211f', muted: '#56615c', grid: '#e3e7e4', axis: '#8b9690', paper: '#ffffff', none: '#eceee9', border: '#33413c', gap: '#ffffff', grey: '#a9b3ae' },
    dark: { ink: '#e3ece8', muted: '#a3b7af', grid: '#2c3f39', axis: '#6f857c', paper: '#0f1a17', none: '#33413c', border: '#0b1310', gap: '#0f1a17', grey: '#71847c' } };
  const HUE = { public: ['#077a53', '#4fc08f'], any: ['#2563eb', '#7fa9ff'], primary: ['#7a4bdc', '#b79dfb'], blood: ['#c2611e', '#eda469'], ngo: ['#c99a1c', '#e2bd55'],
    uneven: ['#a04a04', '#d9772b'], even: ['#e29a3b', '#f3c583'], concentrated: ['#8d7fc0', '#bdb3ea'], equitable: ['#542788', '#8457cf'] };
  const ink = (k) => INK[dark ? 'dark' : 'light'][k], hue = (k) => (HUE[k] ? HUE[k][dark ? 1 : 0] : k);
  const RAMP = {
    green: ['#e3f1e8', '#b5dcc5', '#7fbf9d', '#419870', '#0c6a49'],
    amber: ['#fdf1e0', '#f6d9ab', '#edbb74', '#df9743', '#c56f22', '#8f4510'],
    blue: ['#eaf2fb', '#c6dcf2', '#93bde5', '#5a98d3', '#2f74b5', '#123f74'],
    score: ['#542788', '#998ec3', '#d8daeb', '#fee0b6', '#f1a340', '#a04a04']
  };
  const ramp = (name, n) => { const c = RAMP[name]; return n >= c.length ? c : n === 5 ? [c[0], c[1], c[2], c[3], c[c.length - 1]] : c.slice(0, n); };
  const LISA = [['HH', '#2166ac', ['High–high', 'উচ্চ-উচ্চ']], ['LL', '#b2182b', ['Low–low', 'নিম্ন-নিম্ন']], ['HL', '#92c5de', ['High–low', 'উচ্চ-নিম্ন']],
    ['LH', '#f4a582', ['Low–high', 'নিম্ন-উচ্চ']], ['ns', null, ['Not significant', 'তাৎপর্যপূর্ণ নয়']]];
  const PCT = ['%', '%'], MIN = [' min', ' মিনিট'];
  const TYPES = [['uneven_scarcity', 'uneven', ['Uneven scarcity', 'অসম ঘাটতি']], ['even_scarcity', 'even', ['Even scarcity', 'সমান ঘাটতি']],
    ['concentrated', 'concentrated', ['Concentrated', 'কেন্দ্রীভূত']], ['equitable', 'equitable', ['Equitable coverage', 'সুষম প্রাপ্যতা']]];

  // ---------- Text ----------
  const pen = document.createElement('canvas').getContext('2d');
  const width = (s, size, weight = 400) => { pen.font = `${weight} ${size}px ${FONT}`; return pen.measureText(s).width; };
  function wrap(s, size, max, weight) {
    const lines = []; let line = '';
    for (const word of String(s).split(' ')) { const next = line ? line + ' ' + word : word; if (line && width(next, size, weight) > max) { lines.push(line); line = word; } else line = next; }
    return [...lines, line];
  }
  const text = (x, y, s, o = {}) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${o.size || 12}" fill="${o.fill || ink('ink')}"${o.weight ? ` font-weight="${o.weight}"` : ''}${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.rotate ? ` transform="rotate(${o.rotate} ${x.toFixed(1)} ${y.toFixed(1)})"` : ''}${o.halo ? ` paint-order="stroke" stroke="${ink('paper')}" stroke-width="3" stroke-linejoin="round"` : ''}>${esc(s)}</text>`;
  const rect = (x, y, w, h, fill, tip, extra = '') => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0, w).toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" fill="${fill}"${tip ? ` data-t="${esc(tip)}"` : ''}${extra}/>`;
  const rule = (x1, y1, x2, y2, stroke, extra = '') => `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${stroke}"${extra}/>`;
  const ticks = (max, n = 5) => { const raw = max / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map((m) => m * p).find((v) => v >= raw - 1e-9); const out = []; for (let v = 0; v <= max + s * 1e-6; v += s) out.push(+v.toPrecision(10)); return out; };
  function keys(items, x, y, max, size = 12) { // wrapped legend: [label, colour, kind]
    let out = '', cx = x, cy = y;
    for (const [label, colour, kind] of items) {
      const w = 20 + width(label, size) + 16;
      if (cx > x && cx + w - 16 > x + max) { cx = x; cy += 18; }
      out += kind === 'line' || kind === 'dash' ? rule(cx, cy - 4, cx + 15, cy - 4, colour, ` stroke-width="2.5"${kind === 'dash' ? ' stroke-dasharray="4 3"' : ''}`)
        : kind === 'dot' ? `<circle cx="${cx + 7}" cy="${cy - 4}" r="4" fill="${colour}"/>` : kind === 'ring' ? `<circle cx="${cx + 7}" cy="${cy - 4}" r="3.5" fill="#fff" stroke="${colour}" stroke-width="2"/>`
          : kind === 'outline' ? `<rect x="${cx + 1}" y="${cy - 9}" width="12" height="9" fill="none" stroke="${colour}" stroke-width="2"/>` : rect(cx, cy - 10, 14, 11, colour);
      out += text(cx + 20, cy, label, { size, fill: ink('muted') }); cx += w;
    }
    return { svg: out, bottom: cy + 6 };
  }

  // ---------- Panels: each returns { svg, h, hit } for a box of width w at (0, 0) ----------
  const mapH = (w) => w * D.height / D.width;
  const borders = (level, colour, w) => `<path d="${D[level].d.join('')}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
  function bottomKey(p, w, y) {
    if (p.keys) { const k = keys(p.keys.map(([l, c, t]) => [T(l), c || ink('none'), t]), 0, y + 14, w); return { svg: k.svg, h: k.bottom - y }; }
    if (!p.breaks) return { svg: '', h: 0 };
    const colours = ramp(p.ramp, p.breaks.length + 1), bw = Math.min(w, 240) / colours.length; let s = '';
    colours.forEach((c, i) => { s += rect(i * bw, y + 6, bw - 1, 9, c); });
    p.breaks.forEach((b, i) => { s += text((i + 1) * bw - 0.5, y + 28, N(b, b % 1 ? (b * 10 % 1 ? 2 : 1) : 0) + (p.unit === PCT ? '%' : ''), { size: 11.5, fill: ink('muted'), anchor: 'middle' }); });
    return { svg: s, h: 34 };
  }
  const KIND = {
    map(p, w) {
      const size = Math.min(w, p.max || 1e9), dx = 0, k = size / D.width, h = mapH(size), L = D[p.level], groups = new Map();
      const colour = p.cats ? (v) => { const c = p.cats.find((t) => t[0] === v); return c ? c[1] || ink('none') : ink('none'); }
        : p.breaks ? (() => { const c = ramp(p.ramp, p.breaks.length + 1); return (v) => (Number.isFinite(v) ? c[p.breaks.filter((b) => v >= b).length] : ink('none')); })() : () => ink('none');
      const values = p.key ? L[p.key] : null;
      L.d.forEach((d, i) => { const c = colour(values ? values[i] : null); groups.set(c, (groups.get(c) || '') + d); });
      let s = `<g transform="translate(${dx} 0) scale(${k.toFixed(5)})">`;
      for (const [c, d] of groups) s += `<path d="${d}" fill="${c}" stroke="${p.key || p.lines ? ink('gap') : c}" stroke-width="${p.level === 'upazila' ? 0.25 : 0.5}" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
      if (p.lines) s += borders(p.lines, ink('gap'), 0.6);
      s += borders('division', ink(dark ? 'axis' : 'border'), 0.7);
      if (p.ring) s += `<path d="${L.d.filter((_, i) => p.ring(i)).join('')}" fill="none" stroke="${ink('ink')}" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
      for (const [set, c, r] of p.points || []) s += `<path d="${D.points[set]}" stroke="${hue(c)}" stroke-width="${r}" stroke-linecap="round" fill="none" vector-effect="non-scaling-stroke"/>`;
      if (p.ringPoints) s += `<path d="${D.points[p.ringPoints]}" stroke="${hue('blood')}" stroke-width="6" stroke-linecap="round" fill="none" vector-effect="non-scaling-stroke"/><path d="${D.points[p.ringPoints]}" stroke="#fff" stroke-width="2.6" stroke-linecap="round" fill="none" vector-effect="non-scaling-stroke"/>`;
      s += '</g>';
      if (p.names) D.division.label.forEach(([x, y], i) => { s += text(x * k, y * k + 4, place(D.division.name[i]), { size: 12, weight: 600, anchor: 'middle', halo: true }); });
      if (p.scale) {
        const bar = D.km100 * k, y = h - 6;
        s += rule(4, y, 4 + bar, y, ink('ink'), ' stroke-width="2"') + text(4 + bar / 2, y - 6, T(['100 km', '১০০ কিমি']), { size: 11, anchor: 'middle' });
        s += `<path d="M${w - 12} 30l6 -18l6 18l-6 -4z" fill="${ink('ink')}" transform="translate(-4 0)"/>` + text(w - 10, 9, T(['N', 'উ']), { size: 11, weight: 600, anchor: 'middle' });
      }
      const key = bottomKey(p, w, h);
      return { svg: s + key.svg, h: h + key.h, hit: { kind: 'map', level: p.level, k, w: size, h, tip: (i) => `${areaName(p.level, i)}${values ? '\n' + T(p.title) + ': ' + show(p, values[i]) : ''}` } };
    },
    image(p, w) {
      const k = w / D.width, h = mapH(w), [x, y, iw, ih] = D.images[p.layer];
      const s = `<g transform="scale(${k.toFixed(5)})"><path d="${D.division.d.join('')}" fill="${ink('none')}" stroke="none"/><image href="./data/floods/overlays/${p.layer}.png" x="${x}" y="${y}" width="${iw}" height="${ih}" preserveAspectRatio="none"/>${borders('division', ink('axis'), 0.6)}</g>`;
      const sub = p.sub ? text(0, h + 14, T(p.sub), { size: 12, fill: ink('muted') }) : '', key = bottomKey(p, w, h + (p.sub ? 18 : 0));
      return { svg: s + sub + key.svg, h: h + (p.sub ? 20 : 0) + key.h };
    },
    key(p, w) { const k = bottomKey(p, w, 0); return { svg: k.svg, h: k.h }; },
    lines(p, w) {
      const k = keys(p.series.map((q) => [T(q.label), hue(q.color), q.dash ? 'dash' : 'line']), 0, 12, w), left = 40, top = k.bottom + 10, h = (p.h || 250), bottom = top + h, right = w - 10;
      const X = (v) => left + (right - left) * v / p.xmax, Y = (v) => bottom - h * v / p.ymax;
      let s = k.svg;
      for (const v of ticks(p.ymax, 5)) s += rule(left, Y(v), right, Y(v), ink('grid')) + text(left - 6, Y(v) + 4, N(v), { size: 11.5, anchor: 'end', fill: ink('muted') });
      for (const v of p.xticks || ticks(p.xmax, w < 420 ? 4 : 6)) s += rule(X(v), bottom, X(v), bottom + 4, ink('axis')) + text(X(v), bottom + 17, N(v), { size: 11.5, anchor: 'middle', fill: ink('muted') });
      if (p.diagonal) s += rule(X(0), Y(0), X(p.xmax), Y(p.ymax), ink('axis'), ' stroke-dasharray="2 3"');
      s += rule(left, bottom, right, bottom, ink('axis'));
      for (const q of p.series) { const pts = [[0, 0], ...q.points].filter((v) => v[0] <= p.xmax + 1e-9); s += `<path d="M${pts.map(([a, b]) => X(a).toFixed(1) + ' ' + Y(b).toFixed(1)).join('L')}" fill="none" stroke="${hue(q.color)}" stroke-width="2"${q.dash ? ' stroke-dasharray="5 4"' : ''} stroke-linejoin="round"/>`; }
      s += text((left + right) / 2, bottom + 35, T(p.x), { size: 12, anchor: 'middle' }) + text(0, 0, '', {});
      s += text(12, (top + bottom) / 2, T(p.y), { size: 12, anchor: 'middle', rotate: -90 });
      return { svg: s, h: bottom + 42, hit: { kind: 'lines', left, right, top, bottom, h: bottom, w, xmax: p.xmax, tip: (v) => `${T(p.x)}: ${N(v, p.xd || 0)}\n` + p.series.map((q) => `${T(q.label)}: ${N(at(q.points, v), 1)}%`).join('\n') } };
    },
    bars(p, w) {
      const size = 12.5, labelW = Math.min(w * 0.46, Math.max(...p.rows.map((r) => width(T(r.label), size))) + 10), valueW = Math.max(...p.rows.flatMap((r) => r.values.map((v) => width(v.show, size)))) + 8;
      const per = p.rows[0].values.length, bh = per > 1 ? 11 : 15, step = per * bh + (per > 1 ? 9 : 8), max = p.max || Math.max(...p.rows.flatMap((r) => r.values.map((v) => v.v)));
      const k = p.keys ? keys(p.keys.map(([l, c]) => [T(l), hue(c)]), 0, 12, w) : { svg: '', bottom: 0 }, top = k.bottom + 6, span = w - labelW - valueW; let s = k.svg, y = top;
      if (p.ref) { const x = labelW + span * p.ref.v / max; s += rule(x, top - 2, x, top + step * p.rows.length, ink('ink'), ' stroke-dasharray="3 3"') + text(x, top + step * p.rows.length + 13, T(p.ref.label), { size: 11.5, anchor: 'middle', fill: ink('muted') }); }
      for (const r of p.rows) {
        const lines = wrap(T(r.label), size, labelW - 8);
        lines.slice(0, 2).forEach((l, i) => { s += text(labelW - 8, y + per * bh / 2 + 4 + (i - (Math.min(2, lines.length) - 1) / 2) * 13, l, { size, anchor: 'end' }); });
        r.values.forEach((v, i) => { const bw = span * v.v / max; s += rect(labelW, y + i * bh, Math.max(bw, v.v > 0 ? 1 : 0), bh - 1.5, hue(v.c), v.tip || `${T(r.label)}: ${v.show}`) + text(labelW + bw + 5, y + i * bh + (bh - 1.5) / 2 + 4, v.show, { size: per > 1 ? 11.5 : size, fill: ink('muted') }); });
        y += step;
      }
      s += rule(labelW, top - 2, labelW, y - 4, ink('axis'));
      return { svg: s, h: y + (p.ref ? 16 : 0) };
    },
    stack(p, w) {
      const k = keys(p.parts.map(([l, c]) => [T(l), hue(c) === 'grey' ? ink('grey') : hue(c)]), 0, 12, w); let s = k.svg, y = k.bottom + 8;
      for (const r of p.rows) {
        const total = r.v.reduce((a, b) => a + b, 0); let x = 0;
        s += text(0, y + 10, T(r.label), { size: 12.5 }) + text(w, y + 10, r.note ? T(r.note) : N(total), { size: 12.5, anchor: 'end', fill: ink('muted') }); y += 16;
        r.v.forEach((v, i) => {
          const bw = w * v / total, c = p.parts[i][1] === 'grey' ? ink('grey') : hue(p.parts[i][1]), share = N(100 * v / total, 1) + '%';
          if (v) s += rect(x, y, bw - 1, 18, c, `${T(r.label)}\n${T(p.parts[i][0])}: ${N(v)} (${share})`);
          if (bw > width(share, 11.5) + 10) s += text(x + bw / 2, y + 13, share, { size: 11.5, anchor: 'middle', fill: dark ? '#0b1512' : p.parts[i][2] || '#fff', weight: 600 });
          x += bw;
        });
        y += 30;
      }
      return { svg: s, h: y - 6 };
    },
    columns(p, w) {
      const k = keys(p.keys.map(([l, c]) => [T(l), hue(c)]), 0, 12, w), left = 44, top = k.bottom + 10, h = p.h || 210, bottom = top + h, max = ticks(Math.max(...p.rows.map((r) => r.v)), 4), ymax = Math.max(max[max.length - 1], Math.max(...p.rows.map((r) => r.v)));
      const right = w - 12, step = (right - left) / p.rows.length; let s = k.svg;
      for (const v of max) s += rule(left, bottom - h * v / ymax, w, bottom - h * v / ymax, ink('grid')) + text(left - 6, bottom - h * v / ymax + 4, N(v), { size: 11.5, anchor: 'end', fill: ink('muted') });
      p.rows.forEach((r, i) => { const bh = h * r.v / ymax; s += rect(left + i * step + step * 0.14, bottom - bh, step * 0.72, bh, hue(r.c), r.tip); if (i % (step < 18 ? 5 : p.every || 1) === 0) s += text(left + (i + 0.5) * step, bottom + 16, T(r.label), { size: 11.5, anchor: 'middle', fill: ink('muted') }); });
      s += rule(left, bottom, w, bottom, ink('axis')) + text(11, (top + bottom) / 2, T(p.y), { size: 12, anchor: 'middle', rotate: -90 });
      return { svg: s, h: bottom + 22 };
    },
    scatter(p, w) {
      const k = p.keys ? keys(p.keys.map(([l, c]) => [T(l), hue(c), 'dot']), 0, 12, w) : { svg: '', bottom: 0 }, left = 46, top = k.bottom + 8, h = p.h || 270, bottom = top + h, right = w - 8, x0 = p.xmin || 0;
      const X = (v) => left + (right - left) * (v - x0) / (p.xmax - x0), Y = (v) => bottom - h * v / p.ymax; let s = k.svg;
      for (const v of ticks(p.ymax, 5)) s += rule(left, Y(v), right, Y(v), ink('grid')) + text(left - 6, Y(v) + 4, N(v, p.yd || 0), { size: 11.5, anchor: 'end', fill: ink('muted') });
      for (const v of p.xticks) s += rule(X(v), bottom, X(v), bottom + 4, ink('axis')) + text(X(v), bottom + 17, N(v, p.xd || 0), { size: 11.5, anchor: 'middle', fill: ink('muted') });
      s += rule(left, bottom, right, bottom, ink('axis'));
      if (p.refX) s += rule(X(p.refX), top, X(p.refX), bottom, ink('ink'), ' stroke-dasharray="3 3" stroke-width=".8"');
      if (p.refY) s += rule(left, Y(p.refY), right, Y(p.refY), ink('ink'), ' stroke-dasharray="3 3" stroke-width=".8"');
      for (const q of p.rows) s += `<circle cx="${X(Math.min(q.x, p.xmax)).toFixed(1)}" cy="${Y(q.y).toFixed(1)}" r="${p.r || 3}" fill="${hue(q.c || p.color)}" fill-opacity="${p.alpha || 0.55}"${p.edge ? ` stroke="${ink('paper')}" stroke-width=".8"` : ''} data-t="${esc(q.tip)}"/>`;
      for (const q of p.rows) if (q.name) s += text(X(q.x) + (q.dx === undefined ? 8 : q.dx), Y(q.y) + (q.dy === undefined ? 4 : q.dy), q.name, { size: 11.5, anchor: (q.dx || 0) < 0 ? 'end' : 'start', halo: true });
      if (p.note) s += text(right, top + 12, T(p.note), { size: 12, anchor: 'end', weight: 600, halo: true });
      s += text((left + right) / 2, bottom + 35, T(p.x), { size: 12, anchor: 'middle' }) + text(12, (top + bottom) / 2, T(p.y), { size: 12, anchor: 'middle', rotate: -90 });
      return { svg: s, h: bottom + 42 };
    },
    heat(p, w) {
      const left = Math.min(w * 0.36, 210), cw = (w - left) / p.cols.length, rh = 46, heads = p.cols.map((c) => wrap(T(c), 11.5, cw - 6)), head = Math.max(...heads.map((l) => l.length)) * 13 + 8; let s = '';
      heads.forEach((l, i) => l.forEach((line, j) => { s += text(left + (i + 0.5) * cw, head - 8 - (l.length - 1 - j) * 13, line, { size: 11.5, anchor: 'middle' }); }));
      const c = ['#b2182b', '#ef8a62', '#fddbc7', '#f1f2f1', '#d1e5f0', '#67a9cf', '#2166ac'], at2 = (v) => c[[-0.5, -0.3, -0.1, 0.1, 0.3, 0.5].filter((b) => v >= b).length];
      p.rows.forEach((r, j) => {
        wrap(T(r.label), 12, left - 12).forEach((line, i, all) => { s += text(left - 10, head + j * rh + rh / 2 + 4 + (i - (all.length - 1) / 2) * 13, line, { size: 12, anchor: 'end' }); });
        r.v.forEach((v, i) => { const deep = Math.abs(v) >= 0.5; s += rect(left + i * cw, head + j * rh, cw - 2, rh - 2, at2(v), `${T(r.label)}\n${T(p.cols[i])}: ρ = ${N(v, 2)}`) + text(left + (i + 0.5) * cw, head + j * rh + rh / 2 + 4, N(v, 2), { size: 13, weight: 600, anchor: 'middle', fill: deep ? '#fff' : '#1b211f' }); });
      });
      return { svg: s, h: head + rh * p.rows.length };
    }
  };
  const at = (pts, v) => { const all = [[0, 0], ...pts]; for (let i = 1; i < all.length; i++) if (all[i][0] >= v) { const [a, b] = all[i - 1], [c, d] = all[i]; return c === a ? d : b + (d - b) * (v - a) / (c - a); } return all[all.length - 1][1]; };
  const show = (p, v) => (p.cats ? T((p.cats.find((c) => c[0] === v) || [0, 0, '—'])[2]) : Number.isFinite(v) ? N(v, p.d === undefined ? 1 : p.d) + (p.unit ? T(p.unit) : '') : T(['no data', 'তথ্য নেই']));
  const areaName = (level, i) => (level === 'upazila' ? `${place(D.upazila.name[i])} · ${place(D.upazila.district[i])}` : place(D[level].name[i]));

  // ---------- The figures ----------
  const share = (title, key) => ({ kind: 'map', w: 3, wm: 6, level: 'upazila', key, title, unit: PCT, ramp: 'green', breaks: [20, 40, 60, 80] });
  const PLATES = {
    study: () => [
      { kind: 'map', w: 4, wm: 6, level: 'district', lines: 'district', names: true, scale: true, title: ['Divisions and districts', 'বিভাগ ও জেলা'] },
      { kind: 'map', w: 4, wm: 6, level: 'upazila', key: 'density', d: 0, ramp: 'blue', breaks: [500, 1000, 2000, 5000, 10000], title: ['People per km², 2022', 'প্রতি বর্গকিমিতে মানুষ, ২০২২'] },
      { kind: 'map', w: 4, wm: 12, max: 420, level: 'district', lines: 'district', title: ['Facilities with a usable location', 'ব্যবহারযোগ্য অবস্থানসহ প্রতিষ্ঠান'],
        points: [['primary', '#b9a3ea', 1], ['hospital', 'any', 1.5], ['public', 'blood', 2.6]],
        keys: [[['Government hospital', 'সরকারি হাসপাতাল'], hue('blood'), 'dot'], [['Other hospital', 'অন্যান্য হাসপাতাল'], hue('any'), 'dot'], [['Primary care', 'প্রাথমিক সেবা'], '#b9a3ea', 'dot']] }
    ],
    system: () => {
      const h = D.system.health, g = D.system.groups, staff = (s) => [s.existing, s.sanctioned - s.existing];
      const OWN = [['Government / autonomous', ['Government', 'সরকারি'], 'public'], ['Private commercial / personal', ['Private', 'বেসরকারি'], 'any'], ['NGO', ['NGO', 'এনজিও'], 'ngo', '#1b211f'], ['Other stated ownership', ['Other', 'অন্যান্য'], 'primary'], ['Not reported', ['Not reported', 'উল্লেখ নেই'], 'grey', '#1b211f']];
      const TYPE = { 'Community Clinic': ['Community clinic', 'কমিউনিটি ক্লিনিক'], 'Consultancy & Diagnostic Center': ['Consultancy and diagnostic centre', 'ডায়াগনস্টিক সেন্টার'], 'Private Hospital / Clinic': ['Private hospital or clinic', 'বেসরকারি হাসপাতাল বা ক্লিনিক'], 'Union Health Center': ['Union health centre', 'ইউনিয়ন স্বাস্থ্যকেন্দ্র'], 'NGO Hospital/Clinic': ['NGO hospital or clinic', 'এনজিও হাসপাতাল বা ক্লিনিক'], 'Union Health Sub Center': ['Union health sub-centre', 'ইউনিয়ন উপস্বাস্থ্যকেন্দ্র'], 'Union Health & Family Welfare Center (UH&FWC)': ['Union health and family welfare centre', 'ইউনিয়ন স্বাস্থ্য ও পরিবার কল্যাণ কেন্দ্র'], 'Upazila Health Complex': ['Upazila health complex', 'উপজেলা স্বাস্থ্য কমপ্লেক্স'], Municipality: ['Municipality office', 'পৌরসভা কার্যালয়'], 'Upazila Level Office': ['Upazila-level office', 'উপজেলা পর্যায়ের কার্যালয়'] };
      return [
        { kind: 'stack', w: 6, title: ['Hospital beds by sector, 2025', 'খাত অনুযায়ী হাসপাতালের শয্যা, ২০২৫'], parts: [[['Government (DGHS)', 'সরকারি (DGHS)'], 'public'], [['Private, registered', 'বেসরকারি, নিবন্ধিত'], 'any']], rows: [{ label: ['All beds', 'মোট শয্যা'], v: [h.functionalBedsUnderDGHS, h.privateRegisteredHospitalBeds] }] },
        { kind: 'stack', w: 6, title: ['Sanctioned DGHS posts, 2025', 'DGHS-এর অনুমোদিত পদ, ২০২৫'], parts: [[['Filled', 'পূর্ণ'], 'public'], [['Vacant', 'শূন্য'], 'grey', '#1b211f']], rows: [{ label: ['Doctors', 'চিকিৎসক'], v: staff(h.doctorsUnderDGHS) }, { label: ['Medical technologists', 'মেডিকেল টেকনোলজিস্ট'], v: staff(h.medicalTechnologistsUnderDGHS) }] },
        { kind: 'stack', w: 6, title: ['Ownership of active listings', 'সক্রিয় তালিকার মালিকানা'], parts: OWN.map(([, l, c, t]) => [l, c, t]),
          rows: [['hospitals', ['All hospitals', 'সব হাসপাতাল']], ['diagnostics', ['Diagnostic centres', 'ডায়াগনস্টিক সেন্টার']], ['bloodBanks', ['Blood banks', 'ব্লাড ব্যাংক']], ['communityClinics', ['Community clinics', 'কমিউনিটি ক্লিনিক']]].map(([k, label]) => ({ label, v: OWN.map(([o]) => g[k].ownership[o] || 0) })) },
        { kind: 'bars', w: 6, title: ['Ten most common listing types', 'সবচেয়ে বেশি দশ ধরনের তালিকা'], rows: D.system.types.map(([k, v]) => ({ label: TYPE[k] || k, values: [{ v, c: 'any', show: N(v) }] })) }
      ];
    },
    provision: () => {
      const V = D.division, people = V.population.reduce((a, b) => a + b, 0), hosp = V.hospitals.reduce((a, b) => a + b, 0), m = (title, key, breaks, d, ramp = 'green') => ({ kind: 'map', w: 3, wm: 6, level: 'district', key, title, breaks, ramp, d });
      return [
        m(['Hospitals per 100,000', 'প্রতি লাখে হাসপাতাল'], 'rate_any', [3, 4, 5, 6.5], 2), m(['Government hospitals per 100,000', 'প্রতি লাখে সরকারি হাসপাতাল'], 'rate_public', [0.3, 0.4, 0.5, 0.8], 2),
        m(['Primary care per 100,000', 'প্রতি লাখে প্রাথমিক সেবাকেন্দ্র'], 'rate_primary', [9, 12, 15, 20], 1), m(['Government beds per 10,000', 'প্রতি দশ হাজারে সরকারি শয্যা'], 'beds_public', [2.5, 3.5, 5, 7], 2),
        { kind: 'bars', w: 6, title: ['Share of people and of hospitals, by division', 'মানুষ ও হাসপাতালের অংশ, বিভাগ অনুযায়ী'], keys: [[['People', 'মানুষ'], ink('grey')], [['Hospitals', 'হাসপাতাল'], 'any']],
          rows: V.name.map((n, i) => ({ n, a: 100 * V.population[i] / people, b: 100 * V.hospitals[i] / hosp })).sort((a, b) => b.a - a.a).map((r) => ({ label: place(r.n), values: [{ v: r.a, c: ink('grey'), show: N(r.a, 1) + '%' }, { v: r.b, c: 'any', show: N(r.b, 1) + '%' }] })) },
        { kind: 'bars', w: 6, title: ['Listings per 100,000 people, by division', 'প্রতি লাখ মানুষে তালিকা, বিভাগ অনুযায়ী'], keys: [[['Hospitals', 'হাসপাতাল'], 'any'], [['Primary care', 'প্রাথমিক সেবা'], 'primary']],
          rows: V.name.map((n, i) => ({ n, a: V.rate_any[i], b: V.rate_primary[i], p: V.population[i] })).sort((a, b) => b.p - a.p).map((r) => ({ label: place(r.n), values: [{ v: r.a, c: 'any', show: N(r.a, 1) }, { v: r.b, c: 'primary', show: N(r.b, 1) }] })) }
      ];
    },
    distance: () => [
      share(['Within 5 km of a government hospital', 'সরকারি হাসপাতালের ৫ কিমির মধ্যে'], 'public5'), share(['Within 5 km of any hospital', 'যেকোনো হাসপাতালের ৫ কিমির মধ্যে'], 'any5'),
      share(['Within 2 km of primary care', 'প্রাথমিক সেবার ২ কিমির মধ্যে'], 'primary2'), share(['Within 20 km of a blood bank', 'ব্লাড ব্যাংকের ২০ কিমির মধ্যে'], 'blood20'),
      { kind: 'lines', w: 6, title: ['People, by distance to the nearest facility', 'নিকটতম প্রতিষ্ঠানের দূরত্ব অনুযায়ী মানুষ'], xmax: 40, ymax: 100, x: ['Straight-line distance (km)', 'সরলরৈখিক দূরত্ব (কিমি)'], y: ['People (%)', 'মানুষ (%)'], series: four(D.curves.people) },
      { kind: 'lines', w: 6, title: ['People (solid) and land (dashed)', 'মানুষ (কঠিন রেখা) ও ভূমি (ড্যাশ)'], xmax: 20, ymax: 100, x: ['Straight-line distance (km)', 'সরলরৈখিক দূরত্ব (কিমি)'], y: ['People or land (%)', 'মানুষ বা ভূমি (%)'],
        series: [...four(D.curves.people).slice(0, 3), ...four(D.curves.land, true)] }
    ],
    travel: () => {
      const m = (title, key, breaks) => ({ kind: 'map', w: 3, wm: 6, level: 'upazila', key, title, breaks, ramp: 'amber', unit: MIN });
      return [m(['Minutes to any hospital', 'যেকোনো হাসপাতালে মিনিট'], 'min_any', [5, 10, 20, 30, 60]), m(['Minutes to a government hospital', 'সরকারি হাসপাতালে মিনিট'], 'min_public', [5, 10, 20, 30, 60]),
        m(['Minutes on foot to primary care', 'প্রাথমিক সেবায় হেঁটে মিনিট'], 'min_primary', [10, 15, 20, 30, 60]), m(['Minutes to a blood bank', 'ব্লাড ব্যাংকে মিনিট'], 'min_blood', [15, 30, 60, 90, 120]),
        { kind: 'lines', w: 12, h: 260, title: ['People, by travel time to the nearest facility', 'নিকটতম প্রতিষ্ঠানে যাতায়াতের সময় অনুযায়ী মানুষ'], xmax: 120, ymax: 100, xticks: [0, 15, 30, 45, 60, 75, 90, 105, 120], x: ['Travel time (minutes)', 'যাতায়াতের সময় (মিনিট)'], y: ['People (%)', 'মানুষ (%)'], series: four(D.curves.travel).map((q, i) => (i === 2 ? { ...q, label: ['Primary care, on foot', 'প্রাথমিক সেবা, হেঁটে'] } : q)) }];
    },
    hazard: () => {
      const y = D.floods.years, C = (v) => (v < 2019 ? 'any' : 'public');
      return [{ kind: 'image', w: 5, layer: 'frequency', title: ['Years in which each place flooded, 2000–2025', 'প্রতিটি স্থান যত বছর প্লাবিত, ২০০০–২০২৫'], keys: D.image_legend.frequency.map((k) => [[k.en, window.SiteI18n.digits(k.bn)], k.color]) },
        { kind: 'group', w: 7, panels: [
          { kind: 'columns', title: ['Land flooded each year (thousand km²)', 'প্রতি বছর প্লাবিত ভূমি (হাজার বর্গকিমি)'], h: 200, every: 5, y: ['Thousand km²', 'হাজার বর্গকিমি'], keys: [[['MODIS, 2000–2018', 'MODIS, ২০০০–২০১৮'], 'any'], [['Sentinel-1, 2019–2025', 'সেন্টিনেল-১, ২০১৯–২০২৫'], 'public']],
            rows: y.map((r) => ({ label: window.SiteI18n.digits(r[0]), v: r[1] / 1000, c: C(r[0]), tip: `${window.SiteI18n.digits(r[0])}\n${N(r[1])} ${T(['km²', 'বর্গকিমি'])}\n${N(r[2] / 1e6, 1)} ${T(['million people in flooded cells', 'মিলিয়ন মানুষ প্লাবিত ঘরে'])}` })) },
          { kind: 'columns', title: ['People who would lose 60-minute hospital access', '৬০ মিনিটে হাসপাতালের সুযোগ হারাতেন যত মানুষ'], h: 200, every: 5, y: ['Million people', 'মিলিয়ন মানুষ'], keys: [[['MODIS, 2000–2018', 'MODIS, ২০০০–২০১৮'], 'any'], [['Sentinel-1, 2019–2025', 'সেন্টিনেল-১, ২০১৯–২০২৫'], 'public']],
            rows: y.map((r) => ({ label: window.SiteI18n.digits(r[0]), v: r[3] / 1e6, c: C(r[0]), tip: `${window.SiteI18n.digits(r[0])}\n${N(r[3] / 1e6, 1)} ${T(['million people', 'মিলিয়ন মানুষ'])}` })) }] }];
    },
    events: () => [...D.floods.events.map((e) => ({ kind: 'image', w: 3, wm: 6, layer: e.id, title: WHEN[e.id], sub: [`${N(e.km2)} km²; ${N(e.people / 1e6, 1)} million people`, `${N(e.km2)} বর্গকিমি; ${N(e.people / 1e6, 1)} মিলিয়ন`] })),
      { kind: 'key', w: 12, bare: true, keys: D.image_legend.event.map((k) => [[k.en, k.bn], k.color]) }],
    lost: () => {
      const m = (e) => ({ kind: 'map', w: 3, wm: 6, level: 'upazila', key: 'lost_' + e, title: WHEN[e], unit: PCT, ramp: 'amber', breaks: [1, 5, 10, 25, 50] });
      return [m('f2019_07'), m('f2020_07'), m('f2022_06'), m('f2024_08'),
        { kind: 'map', w: 4, wm: 12, max: 420, level: 'upazila', key: 'years_flooded', title: ['Average years flooded per person, of 26', 'জনপ্রতি গড়ে প্লাবিত বছর, ২৬টির মধ্যে'], ramp: 'blue', breaks: [0.5, 2, 5, 10, 15] },
        { kind: 'bars', w: 8, title: ['People losing access in each named flood (million)', 'প্রতিটি নামকৃত বন্যায় সুযোগ হারানো মানুষ (মিলিয়ন)'], keys: [[['Any hospital within 60 minutes', '৬০ মিনিটে যেকোনো হাসপাতাল'], 'any'], [['Primary care within a 60-minute walk', '৬০ মিনিট হেঁটে প্রাথমিক সেবা'], 'primary']],
          rows: D.floods.events.map((e) => ({ label: WHEN[e.id], values: [{ v: e.hospital / 1e6, c: 'any', show: N(e.hospital / 1e6, 1) }, { v: e.primary / 1e6, c: 'primary', show: N(e.primary / 1e6, 1) }] })) }];
    },
    inequality: () => {
      const C = [['rate_public_hospital', ['Government hospitals', 'সরকারি হাসপাতাল'], 'public'], ['rate_any_hospital', ['Any hospital', 'যেকোনো হাসপাতাল'], 'any'], ['rate_primary_care', ['Primary care', 'প্রাথমিক সেবা'], 'primary'], ['beds_public', ['Government beds', 'সরকারি শয্যা'], 'blood']];
      const L = (lv, title) => ({ kind: 'lines', w: 4, h: 250, diagonal: true, title, xmax: 100, ymax: 100, xticks: [0, 25, 50, 75, 100], x: ['People, worst-served areas first (%)', 'মানুষ, কম সেবাপ্রাপ্ত এলাকা আগে (%)'], y: ['Facilities (%)', 'প্রতিষ্ঠান (%)'], series: C.map(([k, label, color]) => ({ label, color, points: D.lorenz[lv][k] })) });
      return [L('district', ['Lorenz curves, 64 districts', 'লরেঞ্জ বক্ররেখা, ৬৪ জেলা']), L('upazila', ['Lorenz curves, 544 upazilas', 'লরেঞ্জ বক্ররেখা, ৫৪৪ উপজেলা']),
        { kind: 'bars', w: 4, title: ['Gini coefficient by area level', 'এলাকার স্তর অনুযায়ী জিনি সহগ'], keys: [[['Districts', 'জেলা'], ink('grey')], [['Upazilas', 'উপজেলা'], 'any']], max: 0.7,
          rows: [...C, ['rate_community_clinic', ['Community clinics', 'কমিউনিটি ক্লিনিক']]].map(([k, label]) => ({ label, values: [{ v: D.gini.district[k], c: ink('grey'), show: N(D.gini.district[k], 2) }, { v: D.gini.upazila[k], c: 'any', show: N(D.gini.upazila[k], 2) }] })) }];
    },
    clusters: () => [...[['within5_public_hospital', ['Within 5 km of a government hospital', 'সরকারি হাসপাতালের ৫ কিমির মধ্যে']], ['within5_any_hospital', ['Within 5 km of any hospital', 'যেকোনো হাসপাতালের ৫ কিমির মধ্যে']], ['rate_any_hospital', ['Hospitals per person', 'জনপ্রতি হাসপাতাল']], ['rate_primary_care', ['Primary care per person', 'জনপ্রতি প্রাথমিক সেবা']]]
      .map(([k, title]) => ({ kind: 'map', w: 3, wm: 6, level: 'upazila', key: 'lisa_' + k, title, cats: LISA })), { kind: 'key', w: 12, bare: true, keys: LISA.map(([, c, l]) => [l, c]) }],
    equity: () => {
      const V = D.district, label = { Mymensingh: [8, 0], Habiganj: [-8, 4], Sunamganj: [8, 4], Sherpur: [-8, 2], Rangpur: [8, 4], Sylhet: [8, -3], Chattogram: [-8, 8], Khulna: [-8, -6], Gopalganj: [-8, 4], Chuadanga: [8, 4], Gaibandha: [-8, 4], Dhaka: [8, 4], Brahmanbaria: [8, 13] };
      return [{ kind: 'map', w: 4, wm: 6, level: 'district', key: 'lq', d: 2, title: ['Hospitals per person relative to Bangladesh', 'বাংলাদেশের তুলনায় জনপ্রতি হাসপাতাল'], ramp: 'green', breaks: [0.6, 0.8, 1, 1.3] },
        { kind: 'map', w: 4, wm: 6, level: 'district', key: 'gini', d: 2, title: ['Unevenness between upazilas (Gini)', 'উপজেলার মধ্যে অসমতা (জিনি)'], ramp: 'amber', breaks: [0.15, 0.2, 0.3, 0.4, 0.5] },
        { kind: 'map', w: 4, wm: 12, max: 420, level: 'district', key: 'score', d: 2, title: ['Equity score; outline = high-score cluster', 'সমতা স্কোর; বহিঃরেখা = উচ্চ-স্কোর গুচ্ছ'], ramp: 'score', breaks: [-2, -1, 0, 1, 2], ring: (i) => V.lisa[i] === 'HH' },
        { kind: 'scatter', w: 7, h: 330, title: ['Scarcity and unevenness, 64 districts', 'ঘাটতি ও অসমতা, ৬৪ জেলা'], xmax: 2.1, ymax: 0.6, xmin: 0.2, xticks: [0.5, 1, 1.5, 2], xd: 1, yd: 1, r: 5, alpha: 0.9, edge: true, refX: 1, refY: [...V.gini].sort((a, b) => a - b).slice(31, 33).reduce((a, b) => a + b) / 2,
          x: ['Hospitals per person relative to Bangladesh (1 = average)', 'বাংলাদেশের তুলনায় জনপ্রতি হাসপাতাল (১ = গড়)'], y: ['Gini between upazilas', 'উপজেলার মধ্যে জিনি'], keys: TYPES.map(([, c, l]) => [l, c]),
          rows: V.name.map((n, i) => ({ x: V.lq[i], y: V.gini[i], c: TYPES.find((t) => t[0] === V.type[i])[1], name: label[n] ? place(n) : '', dx: label[n]?.[0], dy: label[n]?.[1], tip: `${place(n)}\n${T(['Relative rate', 'আপেক্ষিক হার'])}: ${N(V.lq[i], 2)}\n${T(['Gini', 'জিনি'])}: ${N(V.gini[i], 2)}\n${T(['Score', 'স্কোর'])}: ${N(V.score[i], 2)}` })) },
        { kind: 'bars', w: 5, title: ['Ten highest scores', 'সর্বোচ্চ দশ স্কোর'], rows: V.name.map((n, i) => [n, V.score[i], TYPES.find((t) => t[0] === V.type[i])[1]]).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n, v, c]) => ({ label: place(n), values: [{ v, c, show: N(v, 2) }] })) }];
    },
    social: () => {
      const U = D.upazila, C = [['literacy7', ['Literacy, age 7+', 'সাক্ষরতা, ৭+']], ['female_literacy7', ['Female literacy', 'নারী সাক্ষরতা']], ['internet5', ['Internet use', 'ইন্টারনেট ব্যবহার']], ['mobile15_female', ['Women with a mobile', 'মোবাইল আছে এমন নারী']], ['basic_sanitation', ['Basic sanitation', 'মৌলিক স্যানিটেশন']], ['ethnic_pct', ['Indigenous population', 'ক্ষুদ্র নৃগোষ্ঠী']]];
      const R = [['within5_public_hospital', ['People within 5 km of a government hospital', 'সরকারি হাসপাতালের ৫ কিমির মধ্যে মানুষ']], ['within5_any_hospital', ['People within 5 km of any hospital', 'যেকোনো হাসপাতালের ৫ কিমির মধ্যে মানুষ']], ['rate_any_hospital', ['Hospitals per person', 'জনপ্রতি হাসপাতাল']], ['rate_primary_care', ['Primary care per person', 'জনপ্রতি প্রাথমিক সেবা']]];
      const dots = (x, y, c, d) => ({ color: c, r: 2.6, rows: U.name.map((_, i) => ({ x: U[x][i], y: U[y][i], tip: `${areaName('upazila', i)}\n${N(U[x][i], 1)}% · ${N(U[y][i], d)}` })).filter((r) => Number.isFinite(r.x)) });
      const rho = (y, x) => `ρ = ${N(D.correlations[y][x], 2)}`;
      return [{ kind: 'heat', w: 12, title: ["Spearman's ρ across 544 upazilas", 'স্পিয়ারম্যান ρ, ৫৪৪ উপজেলা'], cols: C.map((c) => c[1]), rows: R.map(([k, label]) => ({ label, v: C.map(([x]) => D.correlations[k][x]) })) },
        { kind: 'scatter', w: 6, title: ['Internet use and hospital proximity', 'ইন্টারনেট ব্যবহার ও হাসপাতালের নৈকট্য'], xmax: 85, ymax: 100, xticks: [0, 20, 40, 60, 80], x: ['People aged 5+ using the internet (%)', '৫+ বছর বয়সী ইন্টারনেট ব্যবহারকারী (%)'], y: ['People within 5 km of any hospital (%)', 'হাসপাতালের ৫ কিমির মধ্যে মানুষ (%)'], note: rho('within5_any_hospital', 'internet5'), ...dots('internet5', 'any5', 'any', 1) },
        { kind: 'scatter', w: 6, title: ['Internet use and primary care per person', 'ইন্টারনেট ব্যবহার ও জনপ্রতি প্রাথমিক সেবা'], xmax: 85, ymax: 60, xticks: [0, 20, 40, 60, 80], x: ['People aged 5+ using the internet (%)', '৫+ বছর বয়সী ইন্টারনেট ব্যবহারকারী (%)'], y: ['Primary care per 100,000 people', 'প্রতি লাখ মানুষে প্রাথমিক সেবা'], note: rho('rate_primary_care', 'internet5'), ...dots('internet5', 'rate_primary', 'primary', 1) }];
    },
    primary: () => {
      const V = D.division, U = D.upazila;
      return [{ kind: 'map', w: 4, wm: 12, max: 420, level: 'upazila', key: 'cc', d: 0, title: ['Union residents per community clinic', 'প্রতি কমিউনিটি ক্লিনিকে ইউনিয়নবাসী'], ramp: 'amber', breaks: [6000, 7500, 9000, 12000, 15000] },
        { kind: 'group', w: 8, panels: [
          { kind: 'bars', title: ['Union residents per clinic, by division', 'প্রতি ক্লিনিকে ইউনিয়নবাসী, বিভাগ অনুযায়ী'], ref: { v: 6000, label: ['norm 6,000', 'মান ৬,০০০'] }, rows: V.name.map((n, i) => [n, V.cc[i]]).sort((a, b) => b[1] - a[1]).map(([n, v]) => ({ label: place(n), values: [{ v, c: 'primary', show: N(v) }] })) },
          { kind: 'scatter', h: 230, title: ['Clinic load and proximity, by upazila', 'ক্লিনিকের চাপ ও নৈকট্য, উপজেলা অনুযায়ী'], xmax: 25000, ymax: 100, xticks: [0, 6000, 12000, 18000, 24000], refX: 6000, x: ['Union residents per community clinic', 'প্রতি কমিউনিটি ক্লিনিকে ইউনিয়নবাসী'], y: ['Within 2 km (%)', '২ কিমির মধ্যে (%)'], color: 'primary', r: 2.6,
            rows: U.cc.map((v, i) => ({ x: v, y: U.primary2[i], tip: `${areaName('upazila', i)}\n${N(v)} · ${N(U.primary2[i], 1)}%` })).filter((r) => r.x && r.x <= 25000) }] }];
    },
    quality: () => {
      const q = D.quality, TIER = { community: ['Community clinics', 'কমিউনিটি ক্লিনিক'], union: ['Union-level facilities', 'ইউনিয়ন-স্তরের প্রতিষ্ঠান'], upazila: ['Upazila health complexes', 'উপজেলা স্বাস্থ্য কমপ্লেক্স'], urban_primary: ['Urban primary care centres', 'নগর প্রাথমিক স্বাস্থ্যকেন্দ্র'], secondary: ['District and general hospitals', 'জেলা ও জেনারেল হাসপাতাল'], tertiary: ['Tertiary facilities', 'টারশিয়ারি প্রতিষ্ঠান'] };
      return [{ kind: 'map', w: 4, wm: 12, max: 420, level: 'district', key: 'flagged', unit: PCT, title: ['Published locations flagged (%)', 'চিহ্নিত প্রকাশিত অবস্থান (%)'], ramp: 'amber', breaks: [10, 15, 20, 25, 35] },
        { kind: 'group', w: 8, panels: [
          { kind: 'bars', title: ['Location status of active records', 'সক্রিয় রেকর্ডের অবস্থানের অবস্থা'], rows: [[['Usable', 'ব্যবহারযোগ্য'], q.usable, 'public'], [['No coordinates', 'স্থানাঙ্ক নেই'], q.missing, ink('grey')], [['Flagged', 'চিহ্নিত'], q.flagged, 'blood'], [['Outside Bangladesh', 'বাংলাদেশের বাইরে'], q.outside, 'blood'], [['Invalid', 'অবৈধ'], q.invalid, 'blood']].map(([label, v, c]) => ({ label, values: [{ v, c, show: N(v) }] })) },
          { kind: 'bars', title: ['Listings with a published coordinate inside Bangladesh, by care tier (%)', 'দেশের ভেতরে প্রকাশিত স্থানাঙ্ক আছে এমন তালিকা, সেবা-স্তর অনুযায়ী (%)'], max: 100, rows: D.system.tiers.map(([k, n, e]) => ({ label: TIER[k], values: [{ v: 100 * e / n, c: 'public', show: N(100 * e / n, 1) + '%', tip: `${T(TIER[k])}\n${N(e)} / ${N(n)}` }] })) }] }];
    },
    osm: () => [{ kind: 'map', w: 5, wm: 12, max: 440, level: 'district', key: 'osm_gain', title: ['Gain in people within 5 km (percentage points)', '৫ কিমির মধ্যে মানুষের বৃদ্ধি (শতাংশ পয়েন্ট)'], ramp: 'green', breaks: [0.5, 1, 2, 4], ringPoints: 'osm', extra: 1 },
      { kind: 'bars', w: 7, title: ['Ten largest gains (percentage points)', 'সবচেয়ে বড় দশ বৃদ্ধি (শতাংশ পয়েন্ট)'], rows: D.district.name.map((n, i) => [n, D.district.osm_gain[i]]).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n, v]) => ({ label: place(n), values: [{ v, c: 'public', show: N(v, 1) }] })) }]
  };
  const four = (c, land) => [['public_hospital', ['Government hospital', 'সরকারি হাসপাতাল'], 'public'], ['any_hospital', ['Any hospital', 'যেকোনো হাসপাতাল'], 'any'], ['primary_care', ['Primary care', 'প্রাথমিক সেবা'], 'primary'], ['blood_bank', ['Blood bank', 'ব্লাড ব্যাংক'], 'blood']]
    .filter(([k]) => c[k]).map(([k, label, color]) => ({ label: land ? [label[0] + ', land', label[1] + ', ভূমি'] : label, color, dash: land, points: c[k] }));
  const WHEN = { f2019_07: ['Jul–Aug 2019', 'জুলাই–আগস্ট ২০১৯'], f2020_07: ['Jun–Aug 2020', 'জুন–আগস্ট ২০২০'], f2022_05: ['May 2022', 'মে ২০২২'], f2022_06: ['Jun 2022', 'জুন ২০২২'], f2024_06: ['Jun 2024', 'জুন ২০২৪'], f2024_08: ['Aug 2024', 'আগস্ট ২০২৪'], f2024_10: ['Oct 2024', 'অক্টোবর ২০২৪'], f2025_06: ['May–Jun 2025', 'মে–জুন ২০২৫'] };

  // ---------- Layout ----------
  function compose(name, W) {
    const narrow = W < 660, gap = narrow ? 18 : 28, col = (W - gap * 11) / 12, hits = []; let letter = 0, body = '', y = 0;
    const draw = (p, w, x, top) => {
      if (p.kind === 'group') { let h = 0; for (const q of p.panels) { if (h) h += 30; h += draw(q, w, x, top + h) + 14; } return h; }
      let head = 0, s = '';
      if (!p.bare) {
        const mark = window.SiteI18n.language === 'bn' ? 'কখগঘঙচছজঝঞ'[letter++] : 'abcdefghij'[letter++], lines = wrap(T(p.title), 13.5, w - 18, 600);
        s += text(0, 13, mark, { size: 15, weight: 700 }); lines.forEach((l, i) => { s += text(18, 13 + i * 17, l, { size: 13.5, weight: 600 }); });
        head = (p.lines2 || lines.length) * 17 + 8;
      }
      const out = KIND[p.kind](p, w);
      body += `<g transform="translate(${x.toFixed(1)} ${top.toFixed(1)})">${s}<g transform="translate(0 ${head})">${out.svg}</g></g>`;
      if (out.hit) hits.push({ ...out.hit, x, y: top + head });
      return head + out.h;
    };
    const panels = PLATES[name](); let row = [], used = 0;
    const flush = () => {
      if (!row.length) return;
      const most = Math.max(...row.map(([p, , w]) => (p.bare || p.kind === 'group' ? 1 : wrap(T(p.title), 13.5, w - 18, 600).length)));
      let h = 0; for (const [p, x, w] of row) { if (p.kind !== 'group') p.lines2 = most; h = Math.max(h, draw(p, w, x, y)); }
      y += h + (narrow ? 26 : 32); row = []; used = 0;
    };
    for (const p of panels) {
      const span = narrow ? p.wm || 12 : p.w; if (used + span > 12) flush();
      row.push([p, used * (col + gap), span * col + (span - 1) * gap]); used += span;
    }
    flush();
    const H = Math.ceil(y - 20);
    return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family='${FONT}' role="img">${body}</svg>`, hits, H };
  }

  // ---------- Drawing, hover and download ----------
  const drawn = new Map(), tip = document.createElement('div'); tip.className = 'plate-tip'; tip.hidden = true;
  const lexicon = { upazila: null, district: null };
  const shapes = (level) => (lexicon[level] ||= D[level].d.map((d) => new Path2D(d)));
  function render(fig) {
    const box = $('.plate-body', fig), W = Math.floor(box.clientWidth); if (!W || !D) return;
    dark = document.documentElement.dataset.theme === 'dark';
    const out = compose(fig.dataset.plate, W); box.innerHTML = out.svg;
    const svg = box.firstElementChild, caption = $('figcaption', fig); if (caption) svg.setAttribute('aria-labelledby', caption.id);
    drawn.set(fig, { W, hits: out.hits }); fig.dataset.ready = 'true';
  }
  function hover(fig, event) {
    const svg = $('.plate-body svg', fig); if (!svg) return;
    const r = svg.getBoundingClientRect(), x = event.clientX - r.left, y = event.clientY - r.top; let words = event.target.dataset?.t || '', mark = '';
    if (!words) for (const h of drawn.get(fig)?.hits || []) {
      const px = x - h.x, py = y - h.y; if (px < 0 || py < 0 || px > h.w || py > h.h) continue;
      if (h.kind === 'map') { const i = shapes(h.level).findIndex((p) => pen.isPointInPath(p, px / h.k, py / h.k)); if (i >= 0) { words = h.tip(i); mark = `<path d="${D[h.level].d[i]}" transform="translate(${h.x} ${h.y}) scale(${h.k})" fill="none" stroke="${ink('ink')}" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`; } }
      else if (px >= h.left && px <= h.right && py >= h.top) { const v = (px - h.left) / (h.right - h.left) * h.xmax; words = h.tip(h.xmax > 50 ? Math.round(v) : Math.round(v * 2) / 2); mark = rule(x, h.y + h.top, x, h.y + h.bottom, ink('axis')); }
    }
    let g = $('.plate-mark', svg); if (!g) { g = document.createElementNS('http://www.w3.org/2000/svg', 'g'); g.setAttribute('class', 'plate-mark'); g.setAttribute('pointer-events', 'none'); svg.append(g); }
    g.innerHTML = mark;
    if (!words) { tip.hidden = true; return; }
    const [first, ...rest] = words.split('\n'), strong = document.createElement('strong'); strong.textContent = first;
    tip.replaceChildren(strong, ...rest.map((l) => { const d = document.createElement('div'); d.textContent = l; return d; })); tip.hidden = false;
    const w = tip.offsetWidth; tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, event.clientX + 14)) + 'px'; tip.style.top = (event.clientY + 18 + tip.offsetHeight > innerHeight ? event.clientY - tip.offsetHeight - 12 : event.clientY + 18) + 'px';
  }
  const dataUrl = async (url) => { const blob = await (await fetch(url)).blob(); return new Promise((done) => { const f = new FileReader(); f.onload = () => done(f.result); f.readAsDataURL(blob); }); };
  async function download(fig, kind) {
    const W = 1040, pad = 24, was = dark; dark = false; const out = compose(fig.dataset.plate, W); dark = was;
    let inner = out.svg; for (const url of new Set([...inner.matchAll(/href="(\.\/[^"]+)"/g)].map((m) => m[1]))) inner = inner.replaceAll(url, await dataUrl(url));
    const font = await dataUrl('./vendor/fonts/source-sans-3/source-sans-3-latin-wght-normal.woff2').catch(() => null);
    const style = font ? `<style>@font-face{font-family:"Source Sans 3";font-weight:200 900;src:url(${font}) format("woff2")}</style>` : '';
    const full = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-pad} ${-pad} ${W + pad * 2} ${out.H + pad * 2}" width="${W + pad * 2}" height="${out.H + pad * 2}">${style}<rect x="${-pad}" y="${-pad}" width="100%" height="100%" fill="#fff"/>${inner}</svg>`;
    let blob = new Blob([full], { type: 'image/svg+xml' });
    if (kind === 'png') {
      const img = new Image(), url = URL.createObjectURL(blob); await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
      const c = document.createElement('canvas'), k = 2.5; c.width = (W + pad * 2) * k; c.height = (out.H + pad * 2) * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      blob = await new Promise((done) => c.toBlob(done, 'image/png'));
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `bangladesh-health-access-figure-${fig.dataset.number}.${kind}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  // ---------- Interactive appendix: each tool loads its scripts when it is opened ----------
  const loaded = new Map();
  const script = (src) => { if (!loaded.has(src)) loaded.set(src, new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.body.append(s); })); return loaded.get(src); };
  async function start(tool) {
    if (tool.dataset.started) return; tool.dataset.started = 'true';
    try { for (const src of tool.dataset.scripts.split(' ')) await script(src); }
    catch (_) { delete tool.dataset.started; const p = document.createElement('p'); p.className = 'atlas-error'; p.textContent = T(['This tool could not be loaded. Check your connection and reload the page.', 'টুলটি লোড হয়নি। সংযোগ দেখে পৃষ্ঠাটি আবার লোড করুন।']); tool.append(p); }
  }
  function reveal(hash) {
    let target = null; try { target = hash && hash.length > 1 ? document.getElementById(decodeURIComponent(hash.slice(1))) : null; } catch (_) { return; }
    const tool = target?.closest('details.tool'); if (!tool) return;
    if (!tool.open) { tool.open = true; start(tool); }
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start' }));
  }

  // ---------- Contents list follows the reader ----------
  function contents() {
    const links = new Map($$('.toc a').map((a) => [a.getAttribute('href').slice(1), a])), heads = [...links.keys()].map((id) => document.getElementById(id)).filter(Boolean);
    const update = () => { let now = heads[0]; for (const h of heads) if (h.getBoundingClientRect().top < 140) now = h; links.forEach((a, id) => { if (id === now.id) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }); };
    let wait = false; addEventListener('scroll', () => { if (!wait) { wait = true; requestAnimationFrame(() => { wait = false; update(); }); } }, { passive: true }); update();
  }

  async function init() {
    const figs = $$('[data-plate]'); document.body.append(tip);
    $$('details.tool').forEach((t) => t.addEventListener('toggle', () => { if (t.open) start(t); }));
    document.addEventListener('click', (e) => { const a = e.target.closest('a[href^="#"]'); if (a) reveal(a.getAttribute('href')); const m = e.target.closest('.toc-toggle'); if (m) m.parentElement.classList.toggle('open'); else if (e.target.closest('.toc a')) $('.toc').classList.remove('open'); });
    addEventListener('hashchange', () => reveal(location.hash)); reveal(location.hash); contents();
    $('#print-article')?.addEventListener('click', () => print());
    try { const r = await fetch('./data/research/figures.json', { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); D = await r.json(); }
    catch (_) { figs.forEach((f) => { $('.plate-body', f).textContent = T(['The figure data could not be loaded. Reload the page.', 'চিত্রের তথ্য লোড হয়নি। পৃষ্ঠাটি আবার লোড করুন।']); }); return; }
    if (document.fonts) await Promise.race([Promise.all([document.fonts.load('400 13px "Source Sans 3"'), document.fonts.load('600 13px "Source Sans 3"')]), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
    const near = new IntersectionObserver((seen) => seen.forEach((e) => { if (e.isIntersecting) { near.unobserve(e.target); render(e.target); } }), { rootMargin: '900px 0px' });
    figs.forEach((f) => {
      near.observe(f); const body = $('.plate-body', f);
      body.addEventListener('pointermove', (e) => hover(f, e)); body.addEventListener('pointerdown', (e) => hover(f, e));
      body.addEventListener('pointerleave', () => { tip.hidden = true; const g = $('.plate-mark', f); if (g) g.innerHTML = ''; });
      $$('[data-save]', f).forEach((b) => b.addEventListener('click', async () => { b.disabled = true; try { await download(f, b.dataset.save); } finally { b.disabled = false; } }));
    });
    const again = () => drawn.forEach((_, f) => render(f));
    document.addEventListener('site-language', again); document.addEventListener('site-theme', again);
    let timer; addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => drawn.forEach((d, f) => { if (Math.floor($('.plate-body', f).clientWidth) !== d.W) render(f); }), 150); });
    // Every figure is drawn, in the light theme, before the page is printed.
    addEventListener('beforeprint', () => { document.documentElement.dataset.theme = 'light'; figs.forEach(render); });
    addEventListener('afterprint', () => { document.documentElement.dataset.theme = window.SiteTheme.get(); again(); });
    window.ResearchFigures = { drawAll: () => figs.forEach(render), compose };
  }
  init();
})();
