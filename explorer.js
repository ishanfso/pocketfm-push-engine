(function () {
  const P = window.PN;
  const $ = (s, r) => (r || document).querySelector(s);
  const el = (h) => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const inr = v => { const a = Math.abs(v), s = v < 0 ? '-' : ''; if (a >= 1e7) return s + '₹' + (a / 1e7).toFixed(2) + ' cr'; if (a >= 1e5) return s + '₹' + (a / 1e5).toFixed(1) + ' lakh'; return s + '₹' + Math.round(a).toLocaleString('en-IN'); };
  const pct = v => (v * 100).toFixed(v < 0.1 ? 1 : 0) + '%';

  /* ---------- small svg helpers ---------- */
  function lineChart(o) {
    const W = 720, H = o.h || 300, m = { l: 58, r: 18, t: 16, b: 46 };
    const X = x => m.l + (x - o.xmin) / (o.xmax - o.xmin) * (W - m.l - m.r);
    const Y = y => H - m.b - (y - o.ymin) / (o.ymax - o.ymin) * (H - m.t - m.b);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.label)}">`;
    (o.yticks || []).forEach(t => { s += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${Y(t)}" y2="${Y(t)}"/><text class="tick" x="${m.l - 8}" y="${Y(t) + 4}" text-anchor="end">${esc((o.yfmt || String)(t))}</text>`; });
    (o.xticks || []).forEach(t => { s += `<line class="grid v" x1="${X(t)}" x2="${X(t)}" y1="${m.t}" y2="${H - m.b}"/><text class="tick" x="${X(t)}" y="${H - m.b + 18}" text-anchor="middle">${esc((o.xfmt || String)(t))}</text>`; });
    (o.bands || []).forEach(b => { s += `<rect class="band ${b.cls || ''}" x="${X(b.a)}" y="${m.t}" width="${Math.max(0, X(b.b) - X(b.a))}" height="${H - m.t - m.b}"/>`; if (b.label) s += `<text class="tick" x="${(X(b.a) + X(b.b)) / 2}" y="${m.t + 12}" text-anchor="middle">${esc(b.label)}</text>`; });
    if (o.ymin < 0 && o.ymax > 0) s += `<line class="zero" x1="${m.l}" x2="${W - m.r}" y1="${Y(0)}" y2="${Y(0)}"/>`;
    o.series.forEach(se => {
      const pts = se.xs.map((x, i) => se.ys[i] == null ? null : [X(x), Y(se.ys[i])]);
      let d = '', pen = false; pts.forEach(p => { if (!p) { pen = false; return; } d += (pen ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); pen = true; });
      s += `<path class="ln ${se.cls}" d="${d}"/>`;
    });
    (o.vlines || []).forEach(v => { s += `<line class="vl ${v.cls || ''}" x1="${X(v.x)}" x2="${X(v.x)}" y1="${m.t}" y2="${H - m.b}"/><text class="vt ${v.cls || ''}" x="${X(v.x) + (v.dx || 5)}" y="${m.t + (v.dy || 26)}" text-anchor="${v.anchor || 'start'}">${esc(v.label)}</text>`; });
    (o.dots || []).forEach(d => { s += `<circle class="dot ${d.cls || ''}" cx="${X(d.x)}" cy="${Y(d.y)}" r="5"/>`; });
    s += `<text class="axl" x="${(m.l + W - m.r) / 2}" y="${H - 6}" text-anchor="middle">${esc(o.xlabel || '')}</text>`;
    s += `<text class="axl" transform="translate(14 ${(m.t + H - m.b) / 2}) rotate(-90)" text-anchor="middle">${esc(o.ylabel || '')}</text>`;
    return s + '</svg>';
  }
  const legend = items => `<div class="lgd">${items.map(i => `<span><i class="sw ${i[0]}"></i>${esc(i[1])}</span>`).join('')}</div>`;

  /* ---------- tabs ---------- */
  const tabs = document.querySelectorAll('[data-tab]');
  function showTab(name) {
    tabs.forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    document.querySelectorAll('.xpanel').forEach(p => { p.hidden = p.id !== 'tab-' + name; });
    try { history.replaceState(null, '', '#' + name); } catch (e) { }
  }
  tabs.forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));
  const h = (location.hash || '').slice(1);
  showTab(['one', 'many', 'what'].includes(h) ? h : 'one');

  /* ---------- tab 1: one listener ---------- */
  const S = P.toInput(P.PRESETS[0]);
  const controls = [
    ['state', 'Where they are in the story', 'select', P.STATES],
    ['hab', 'Usually listens around', 'range', 6, 23.5, 0.5, P.fmtT],
    ['now', 'Right now it is', 'range', 6, 23.5, 0.5, P.fmtT],
    ['ld', 'Listening days in the last 28', 'range', 0, 28, 1, v => v + ' of 28'],
    ['ds', 'Days since they last listened', 'range', 0, 30, 1, v => v + (v === 1 ? ' day' : ' days')],
    ['strk', 'Streak', 'range', 0, 30, 1, v => v + (v === 1 ? ' day' : ' days')],
    ['ign', 'Pushes ignored in a row', 'range', 0, 10, 1, String],
    ['sent', 'Pushes already sent today', 'range', 0, 4, 1, String],
    ['newep', 'A new episode is out', 'check'],
    ['timer', 'Their wait timer just ended', 'check'],
    ['perm', 'Push permission is fully on', 'check'],
    ['com', 'What they said in a comment', 'select', P.COMMENTS]
  ];
  function buildControls() {
    const box = $('#ctl'); box.innerHTML = '';
    controls.forEach(c => {
      const [k, label, type] = c; let w;
      if (type === 'select') w = el(`<label class="f"><span>${label}</span><select data-k="${k}">${c[3].map(o => `<option>${esc(o)}</option>`).join('')}</select></label>`);
      else if (type === 'range') w = el(`<label class="f"><span>${label}<b data-o="${k}"></b></span><input type="range" data-k="${k}" min="${c[3]}" max="${c[4]}" step="${c[5]}"></label>`);
      else w = el(`<label class="f chk"><input type="checkbox" data-k="${k}"><span>${label}</span></label>`);
      box.appendChild(w);
    });
    box.addEventListener('input', e => {
      const t = e.target, k = t.dataset.k; if (!k) return;
      S[k] = t.type === 'checkbox' ? (t.checked ? 1 : 0) : t.type === 'range' ? parseFloat(t.value) : t.value;
      markPreset(-1); draw1();
    });
  }
  function syncControls() {
    controls.forEach(c => {
      const i = $(`[data-k="${c[0]}"]`); if (!i) return;
      if (c[2] === 'check') i.checked = !!S[c[0]]; else i.value = S[c[0]];
      const o = $(`[data-o="${c[0]}"]`); if (o) o.textContent = c[6](S[c[0]]);
    });
  }
  const presetNames = ['Waiting for tonight\'s unlock', 'Binger, mid-story', 'Just finished a story', 'Paused a week ago', 'Gone for a month', 'Gave up waiting, upset', 'New, says "too many pushes"', 'Never got hooked'];
  function buildPresets() {
    const b = $('#presets'); b.innerHTML = presetNames.map((n, i) => `<button type="button" data-p="${i}">${esc(n)}</button>`).join('');
    b.addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return; Object.assign(S, P.toInput(P.PRESETS[+t.dataset.p])); markPreset(+t.dataset.p); syncControls(); draw1(); });
  }
  function markPreset(i) { document.querySelectorAll('#presets button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.p === i))); }

  function timeline(r) {
    const W = 720, H = 168, l = 112, rr = 14, X = h => l + h / 24 * (W - l - rr);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Today's timetable against the engine's decision, across 24 hours">`;
    s += `<rect class="band quiet" x="${X(0)}" y="14" width="${X(7) - X(0)}" height="104"/><rect class="band quiet" x="${X(22.5)}" y="14" width="${X(24) - X(22.5)}" height="104"/>`;
    s += `<rect class="band habit" x="${X(r.x.hab - 1)}" y="14" width="${X(r.x.hab + 0.5) - X(r.x.hab - 1)}" height="104"/><text class="tick" x="${X(r.x.hab - 0.25)}" y="28" text-anchor="middle">usual listening</text>`;
    for (let h = 0; h <= 24; h += 3) s += `<line class="grid v" x1="${X(h)}" x2="${X(h)}" y1="14" y2="118"/><text class="tick" x="${X(h)}" y="136" text-anchor="middle">${h === 0 || h === 24 ? '12 am' : h === 12 ? '12 pm' : h > 12 ? h - 12 + ' pm' : h + ' am'}</text>`;
    s += `<text class="rowl" x="${l - 10}" y="62" text-anchor="end">Today's timetable</text><text class="rowl" x="${l - 10}" y="100" text-anchor="end">The engine</text>`;
    P.TODAY_TIMES[P.ACT[r.si]].forEach(t => { s += `<circle class="dot muted" cx="${X(t)}" cy="58" r="7"/>`; });
    if (r.send) s += `<g><circle class="dot" cx="${X(r.t)}" cy="96" r="9"/><text class="vt" x="${X(r.t)}" y="${r.t > 18 ? 76 : 76}" text-anchor="${r.t > 20 ? 'end' : 'middle'}">${esc(P.fmtT(r.t))}</text></g>`;
    else s += `<text class="vt hold" x="${X(12)}" y="100" text-anchor="middle">nothing sent</text>`;
    s += `<line class="vl now" x1="${X(r.x.now)}" x2="${X(r.x.now)}" y1="14" y2="118"/><text class="tick" x="${X(r.x.now) + 4}" y="154">now</text>`;
    return s + '</svg>';
  }

  function scoreCurve(r) {
    const xs = [], ys = [];
    for (let t = 7; t <= 22.5001; t += 0.25) {
      xs.push(t);
      if (t < r.x.now + 0.1667) { ys.push(null); continue; }
      let b = null; P.candidates(r.x, r.p0, P.hourFit(t, r.x.hab)).forEach(o => { if (o.live && (b === null || o.score > b)) b = o.score; });
      ys.push(b);
    }
    const vals = ys.filter(v => v != null), lo = Math.min(-0.3, ...vals) - 0.05, hi = Math.max(0.4, ...vals) + 0.05;
    const dots = r.best && r.send ? [{ x: r.t, y: r.bestScore }] : [];
    return lineChart({
      label: 'Best score by send hour', xmin: 6.5, xmax: 23, ymin: lo, ymax: hi, h: 250,
      xticks: [8, 10, 12, 14, 16, 18, 20, 22], xfmt: t => (t > 12 ? t - 12 + 'p' : t + 'a'), yticks: [-0.2, 0, 0.2, 0.4].filter(t => t > lo && t < hi), yfmt: t => t.toFixed(1),
      xlabel: 'Hour the push would go out', ylabel: 'Score of the best push',
      bands: [{ a: 6.5, b: 7, cls: 'quiet' }, { a: 22.5, b: 23, cls: 'quiet' }, { a: Math.max(6.5, r.x.hab - 1), b: r.x.hab + 0.5, cls: 'habit' }],
      series: [{ xs, ys, cls: 'blue' }], dots, vlines: [{ x: r.x.now, cls: 'now', label: 'now', dy: 12 }]
    });
  }

  function candRows(r) {
    const rows = r.cands.filter(o => o.applies).sort((a, b) => (b.live - a.live) || (b.score - a.score));
    if (!rows.length) return '<p class="muted">No push type applies to this kind of listener.</p>';
    return rows.map(o => {
      const chosen = r.best && o.c === r.best.c && r.send;
      let tag = chosen ? '<em class="xtag go">goes out</em>' : !o.allowed ? '<em class="xtag no">blocked by a hard rule</em>' : !o.ev ? '<em class="xtag no">nothing to say right now</em>' : o.score <= 0 ? '<em class="xtag no">not worth it</em>' : (r.best && o.c === r.best.c) ? '<em class="xtag no">best, but held</em>' : '<em class="tag">runner-up</em>';
      return `<div class="cand ${o.live ? '' : 'dim'}"><div class="cn"><b>${esc(o.name)}</b>${tag}</div>
        <div class="cb"><div class="pbar"><i class="b0" style="width:${(r.p0 * 100).toFixed(1)}%"></i><i class="b1" style="width:${(o.p1 * 100).toFixed(1)}%"></i></div>
        <div class="cv"><span>${pct(r.p0)} → ${pct(o.p1)} chance of listening</span><span>uplift +${(o.up * 100).toFixed(1)} pts</span><span class="sc ${o.score > 0 ? 'pos' : 'neg'}">score ${o.score > 0 ? '+' : ''}${o.score.toFixed(2)}</span></div></div></div>`;
    }).join('');
  }

  function draw1() {
    syncControls();
    const r = P.compute(S);
    const name = r.best ? r.best.name : 'nothing';
    $('#verdict').innerHTML = r.send
      ? `<div class="v go"><b>Send</b> “${esc(name)}” at <b>${P.fmtT(r.t)}</b></div><p>${esc(r.why)}</p><p class="muted">Today's timetable would send ${P.TODAY_TIMES[P.ACT[r.si]].length} pushes to this listener.</p>`
      : `<div class="v hold"><b>Hold.</b> Send nothing today</div><p>${esc(r.why)}</p><p class="muted">Today's timetable would still send ${P.TODAY_TIMES[P.ACT[r.si]].length} pushes to this listener.</p>`;
    $('#tl').innerHTML = timeline(r);
    $('#cands').innerHTML = candRows(r);
    $('#curve').innerHTML = scoreCurve(r) + legend([['blue', 'Score of the best push at that hour'], ['habit', 'Their usual listening window']]);
    $('#base').textContent = pct(r.p0);
  }

  /* ---------- tab 2: a million listeners ---------- */
  const A = Object.assign({}, P.DEFAULTS, { mix: P.DEFAULTS.mix.slice() });
  const assume = [
    ['q', 'Chance a listener comes back on their own after a fixed push', 0, 0.95, 0.05, v => pct(v)],
    ['s', 'Share of days a push opportunity arises', 0.1, 1, 0.05, v => pct(v)],
    ['V', 'Value of one listening day', 0.5, 6, 0.5, v => '₹' + v.toFixed(1)],
    ['mc', 'Cost of one mute', 5, 150, 5, v => '₹' + v]
  ];
  function build2() {
    $('#mix').innerHTML = P.PRESETS.map((p, i) => `<label class="f"><span>${esc(presetNames[i])}<b data-m="${i}"></b></span><input type="range" data-mi="${i}" min="0" max="40" step="1" value="${Math.round(A.mix[i] * 100)}"></label>`).join('');
    $('#assume').innerHTML = assume.map(a => `<label class="f"><span>${a[1]}<b data-a="${a[0]}"></b></span><input type="range" data-ak="${a[0]}" min="${a[2]}" max="${a[3]}" step="${a[4]}" value="${A[a[0]]}"></label>`).join('');
    $('#tab-many').addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.mi != null) A.mix[+t.dataset.mi] = parseFloat(t.value) / 100;
      if (t.dataset.ak) A[t.dataset.ak] = parseFloat(t.value);
      draw2();
    });
    $('#resetmix').addEventListener('click', () => { Object.assign(A, P.DEFAULTS, { mix: P.DEFAULTS.mix.slice() }); $('#mix').querySelectorAll('input').forEach(i => { i.value = Math.round(A.mix[+i.dataset.mi] * 100); }); $('#assume').querySelectorAll('input').forEach(i => { i.value = A[i.dataset.ak]; }); draw2(); });
  }
  function stat(title, a, b, fmt, better, note) {
    const mx = Math.max(a, b, 1e-9);
    const good = better === 'high' ? b >= a : b <= a;
    return `<div class="stat"><h4>${esc(title)}</h4><div class="xtwo"><div><small>Today</small><strong>${fmt(a)}</strong><div class="pbar sm"><i class="b0" style="width:${Math.max(0, a / mx * 100)}%"></i></div></div>
      <div><small>Engine</small><strong class="${good ? 'win' : 'lose'}">${fmt(b)}</strong><div class="pbar sm"><i class="b1" style="width:${Math.max(0, b / mx * 100)}%"></i></div></div></div><p class="muted">${esc(note)}</p></div>`;
  }
  function draw2() {
    const t = P.population(A), sum = A.mix.reduce((x, y) => x + y, 0) || 1;
    document.querySelectorAll('[data-m]').forEach(o => { o.textContent = Math.round(A.mix[+o.dataset.m] / sum * 100) + '% of listeners'; });
    assume.forEach(a => { const o = $(`[data-a="${a[0]}"]`); if (o) o.textContent = a[5](A[a[0]]); });
    $('#stats').innerHTML =
      stat('Pushes per listener per day', t.pt, t.pe, v => v.toFixed(2), 'low', 'Fewer, better: the engine sends only when a push is worth it.') +
      stat('Extra listening days per listener, 28 days', t.xt, t.xe, v => v.toFixed(2), 'high', 'Days of listening that a push caused.') +
      stat('Mutes per 1,000 listeners, 28 days', t.mt, t.me, v => v.toFixed(1), 'low', 'Each mute removes a listener from every later push.') +
      stat('Net value over 28 days, 1 million listeners', t.netT, t.netE, inr, 'high', 'Listening days × value, minus mutes × cost.');
    $('#gain').innerHTML = `<b>${t.gain >= 0 ? 'The engine is ahead by ' : 'Today\'s timetable is ahead by '}${inr(Math.abs(t.gain))}</b> over 28 days with these inputs.`;
    const rows = P.archetypes().map((r, i) => {
      const w = A.mix[i] / sum;
      return `<tr><td>${esc(presetNames[i])}</td><td>${(w * 100).toFixed(0)}%</td><td>${P.TODAY_TIMES[P.ACT[r.si]].length} a day</td><td class="${r.send ? 'pos' : 'neg'}">${r.send ? esc(r.best.name) + ' at ' + P.fmtT(r.t) : 'nothing today'}</td></tr>`;
    }).join('');
    $('#arch').innerHTML = rows;
  }

  /* ---------- tab 3: what would change the answer ---------- */
  function tornado() {
    const base = P.population().gain;
    const run = o => P.population(o).gain;
    const rows = [
      ['Chance they return on their own', run({ q: 0.1 }), run({ q: 0.6 }), '10%', '60%'],
      ['Value of a listening day', run({ V: 1 }), run({ V: 4 }), '₹1', '₹4'],
      ['Cost of a mute', run({ mc: 10 }), run({ mc: 100 }), '₹10', '₹100'],
      ['Days a push opportunity arises', run({ s: 0.3 }), run({ s: 0.8 }), '30%', '80%'],
      ['How many bingers there are', run({ mix: [0.20, 0.40, 0.12, 0.14, 0.08, 0.03, 0.05, 0.18] }), run({ mix: [0.20, 0.10, 0.12, 0.14, 0.08, 0.03, 0.05, 0.18] }), 'twice as many', 'half as many']
    ].map(r => ({ l: r[0], lo: r[1], hi: r[2], ll: r[3], hl: r[4] }));
    const mx = Math.max(...rows.flatMap(r => [r.lo, r.hi]), base) * 1.08, mn = Math.min(0, ...rows.flatMap(r => [r.lo, r.hi]));
    const W = 720, rowH = 54, H = 40 + rows.length * rowH, l = 235, rr = 90, X = v => l + (v - mn) / (mx - mn) * (W - l - rr);
    let s = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="How the engine's net gain changes when each assumption moves">`;
    s += `<line class="vl base" x1="${X(base)}" x2="${X(base)}" y1="12" y2="${H - 8}"/><text class="vt" x="${X(base) + 5}" y="14">default: ${inr(base)}</text>`;
    if (mn < 0) s += `<line class="zero" x1="${X(0)}" x2="${X(0)}" y1="22" y2="${H - 8}"/>`;
    rows.forEach((r, i) => {
      const y = 40 + i * rowH, a = Math.min(r.lo, r.hi), b = Math.max(r.lo, r.hi);
      s += `<text class="rowl" x="${l - 12}" y="${y + 5}" text-anchor="end">${esc(r.l)}</text><rect class="tor" x="${X(a)}" y="${y - 10}" width="${Math.max(2, X(b) - X(a))}" height="20" rx="4"/>`;
      s += `<text class="tick" x="${X(r.lo) + (r.lo <= r.hi ? -6 : 6)}" y="${y + 4}" text-anchor="${r.lo <= r.hi ? 'end' : 'start'}">${esc(r.ll)}</text><text class="tick" x="${X(r.hi) + (r.hi >= r.lo ? 6 : -6)}" y="${y + 4}" text-anchor="${r.hi >= r.lo ? 'start' : 'end'}">${esc(r.hl)}</text>`;
    });
    return s + '</svg>';
  }
  function qcurve() {
    const xs = [], a = [], b = [];
    for (let q = 0; q <= 1.0001; q += 0.05) { xs.push(q); const t = P.population({ q }); a.push(t.netT / 1e5); b.push(t.netE / 1e5); }
    const hi = Math.max(...a, ...b) * 1.1;
    return lineChart({
      label: 'Net value against the chance listeners return on their own', xmin: 0, xmax: 1, ymin: 0, ymax: hi, h: 280,
      xticks: [0, 0.25, 0.5, 0.75, 1], xfmt: v => pct(v), yticks: [0, 10, 20, 30, 40, 50].filter(v => v < hi), yfmt: v => v + 'L',
      xlabel: 'Chance a listener comes back on their own after a fixed push (the model default is 25%)', ylabel: 'Net value, ₹ lakh / 28 days',
      series: [{ xs, ys: a, cls: 'grey' }, { xs, ys: b, cls: 'blue' }], vlines: [{ x: 0.25, label: 'default', cls: '' }]
    }) + legend([['grey', 'Today\'s timetable'], ['blue', 'The engine']]);
  }
  const R = { sigma: 9, cost: 60000, V: 2, pop: 1e6 };
  function holdChart() {
    const ns = [], ys = []; for (let e = 3; e <= 5.7; e += 0.05) { const n = Math.pow(10, e); ns.push(e); ys.push(P.minLift(n, R.sigma)); }
    const hi = Math.max(...ys) * 1.05;
    const mark = [5000, 14400, 50000, 200000].map(n => ({ x: Math.log10(n), y: P.minLift(n, R.sigma) }));
    return lineChart({
      label: 'Smallest lift a holdout can detect', xmin: 3, xmax: 5.7, ymin: 0, ymax: hi, h: 280, xticks: [3, 4, 5], xfmt: v => Math.pow(10, v).toLocaleString('en-IN'),
      yticks: [0.5, 1, 1.5, 2].filter(v => v < hi), yfmt: v => v.toFixed(1), xlabel: 'Listeners held out (log scale)', ylabel: 'Smallest detectable lift, days per listener / 28 days',
      series: [{ xs: ns, ys, cls: 'blue' }], dots: mark
    });
  }
  function llmChart() {
    const xs = [], ys = [], y2 = [], y3 = []; for (let c = 0; c <= 200000; c += 5000) { xs.push(c / 1000); ys.push(P.llmNeed(c, R.V, 5e5)); y2.push(P.llmNeed(c, R.V, 1e6)); y3.push(P.llmNeed(c, R.V, 2e6)); }
    const hi = Math.max(...ys) * 1.05;
    return lineChart({
      label: 'Extra listening an LLM feature has to add to pay for itself', xmin: 0, xmax: 200, ymin: 0, ymax: hi, h: 280, xticks: [0, 50, 100, 150, 200], xfmt: v => '₹' + v + 'k',
      yticks: [0.05, 0.1, 0.15, 0.2].filter(v => v < hi), yfmt: v => v.toFixed(2), xlabel: 'Monthly cost of the LLM feature', ylabel: 'Extra listening days per listener / month to break even',
      series: [{ xs, ys, cls: 'orange' }, { xs, ys: y2, cls: 'blue' }, { xs, ys: y3, cls: 'grey' }], dots: [{ x: R.cost / 1000, y: P.llmNeed(R.cost, R.V, R.pop) }]
    }) + legend([['orange', '500,000 listeners'], ['blue', '1,000,000 listeners'], ['grey', '2,000,000 listeners']]);
  }
  function draw3() {
    $('#tor').innerHTML = tornado();
    $('#qc').innerHTML = qcurve();
    $('#hold').innerHTML = holdChart();
    $('#llm').innerHTML = llmChart();
    $('#sg').textContent = R.sigma;
    $('#need').textContent = P.llmNeed(R.cost, R.V, R.pop).toFixed(3);
    $('#nd').textContent = (R.cost / R.V).toLocaleString('en-IN');
  }
  $('#sigma').addEventListener('input', e => { R.sigma = parseFloat(e.target.value); draw3(); });

  buildControls(); buildPresets(); markPreset(0); draw1();
  build2(); draw2(); draw3();
})();
