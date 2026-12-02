/* The same maths as PN_engine_model.xlsx, as plain functions. Every weight is made up. */
(function (root) {
  const STATES = ['New or sampling', 'Hooked', 'Waiting', 'Between stories', 'Never hooked', 'Paused mid-story', 'Gave up waiting', 'Drifted away'];
  const OFF = [0.0, 2.4, 0.5, 0.2, -0.5, -0.2, 0.0, -0.9];
  const BUD = [2, 1, 2, 1, 1, 1, 1, 1];
  const ACT = ['A', 'A', 'A', 'A', 'L', 'L', 'L', 'L'];
  const VAL = { U: 1.3, N: 1.2, R: 1.2, F: 1.1, S: 0.8, D: 1.0, P: 0.7 };
  const PROMO = 'FSDP';
  const LIFT = {
    U: [0, 0.5, 1.6, 1.0, 0, 1.2, 1.5, 0.8], N: [0, 0.6, 1.1, 0.8, 0, 1.2, 0.9, 0.5], R: [0, 0, 0, 0, 0, 2.0, 0, 0],
    F: [0, 0, 0, 1.4, 0, 0, 0, 0.9], S: [0.6, 0.3, 0.8, 0.7, 0, 0.5, 0.4, 0.4], D: [1.3, 0, 0.7, 1.0, 1.0, 0, 0.5, 0.7], P: [1.0, 0, 0.5, 0.9, 0.4, 0, 0, 0.5]
  };
  const NAMES = {
    U: 'The next episode is free', N: 'A new episode just dropped', R: 'Pick up where you stopped', F: 'Your next story',
    S: 'Streak reminder', D: 'A show to try', P: 'An explore pick (new show)'
  };
  const COMMENTS = ['Nothing notable', 'Excited about a character', 'Upset about a plot twist', 'Complained about too many pushes'];
  const TODAY_TIMES = { A: [8, 11, 13, 17, 22], L: [12, 20] };
  const MANY = 'Complained about too many pushes', TWIST = 'Upset about a plot twist';
  // [state, usual hour, now, listening days in 28, days silent, streak, ignored in a row, sent today, new episode, wait timer ended, permission, comment]
  const PRESETS = [
    ['Waiting', 22, 19, 24, 1, 8, 0, 0, 0, 1, 1, 'Excited about a character'],
    ['Hooked', 19, 8, 27, 0, 20, 0, 0, 1, 0, 1, 'Nothing notable'],
    ['Between stories', 22, 14, 15, 1, 0, 0, 0, 0, 0, 1, 'Nothing notable'],
    ['Paused mid-story', 13, 8, 6, 7, 0, 1, 0, 0, 0, 1, 'Nothing notable'],
    ['Drifted away', 22, 14, 1, 30, 0, 6, 0, 0, 0, 1, 'Nothing notable'],
    ['Gave up waiting', 22, 14, 4, 5, 0, 1, 0, 0, 1, 1, 'Upset about a plot twist'],
    ['New or sampling', 19, 8, 3, 0, 0, 2, 0, 0, 0, 1, 'Complained about too many pushes'],
    ['Never hooked', 20, 14, 2, 10, 0, 0, 0, 0, 0, 1, 'Nothing notable']
  ];
  const KEYS = ['state', 'hab', 'now', 'ld', 'ds', 'strk', 'ign', 'sent', 'newep', 'timer', 'perm', 'com'];
  const toInput = a => { const o = {}; KEYS.forEach((k, i) => { o[k] = a[i]; }); return o; };
  const DEFAULTS = { q: 0.25, s: 0.5, V: 2, mc: 40, pop: 1e6, mix: [0.20, 0.20, 0.12, 0.14, 0.08, 0.03, 0.05, 0.18] };
  const lg = z => 1 / (1 + Math.exp(-z));
  const logit = p => Math.log(p / (1 - p));
  const hourFit = (t, hab) => Math.exp(-0.5 * Math.pow((t - (hab - 0.25)) / 1.5, 2));

  function candidates(x, p0, hf) {
    const si = STATES.indexOf(x.state);
    const out = [];
    for (const c of 'UNRFSDP') {
      const ev = { U: !!x.timer, N: !!x.newep, R: x.state === 'Paused mid-story', F: true, S: x.strk > 0, D: true, P: x.ign < 3 && !!x.perm && x.com !== MANY }[c];
      const allowed = !(PROMO.includes(c) && !x.perm) && !('DP'.includes(c) && x.com === MANY);
      const sh = LIFT[c][si];
      const o = { c, name: NAMES[c], ev, allowed, sh, applies: sh > 0 };
      if (sh > 0) {
        o.p1 = lg(logit(p0) + sh * hf); o.up = o.p1 - p0;
        o.upMax = lg(logit(p0) + sh) - p0;
        o.score = o.up * VAL[c] - (0.03 * x.ign + 0.04 * x.sent) - (0.03 + 0.25 * p0);
        o.live = ev && allowed;
      }
      out.push(o);
    }
    return out;
  }

  function compute(x) {
    const si = STATES.indexOf(x.state);
    const z = -2.0 + OFF[si] + 0.03 * x.ld - 0.06 * Math.min(x.ds, 14) + 0.04 * Math.min(x.strk, 10) + 0.3 * (x.newep ? 1 : 0) + 0.4 * (x.timer ? 1 : 0);
    const p0 = lg(z);
    const t = Math.min(22.5, Math.max(7, x.now + 0.1667, x.hab - 0.25));
    const hf = hourFit(t, x.hab);
    const cands = candidates(x, p0, hf);
    let best = null, bu1 = 0;
    for (const o of cands) if (o.live) { if (!best || o.score > best.score) best = o; bu1 = Math.max(bu1, o.upMax); }
    let bud = BUD[si];
    bud = x.ign >= 6 ? 0 : (x.ign >= 3 || x.com === MANY) ? Math.min(bud, 1) : bud;
    const bestScore = best ? best.score : -9;
    let send = true, why = 'The best push adds enough listening to be worth interrupting for.';
    if (x.now + 0.1667 > 22.5) { send = false; why = 'Too late today: nothing goes out after 10:30 pm.'; }
    else if (x.com === TWIST) { send = false; why = 'The agent reviewer holds it: this listener is upset about a plot twist.'; }
    else if (x.sent >= bud || x.sent >= 3) { send = false; why = bud === 0 ? 'They have ignored 6 or more pushes in a row, so the engine stops trying for now.' : 'Today\'s push budget for this listener is already used.'; }
    else if (!best) { send = false; why = 'No push fits this listener right now.'; }
    else if (bestScore <= 0) { send = false; why = 'No push adds more listening than it costs in tiredness and interruption, so nothing goes.'; }
    const N = ACT[si] === 'L' ? 2 : 5;
    return { x, si, p0, t, hf, cands, best, bestScore, bu1, bud, send, why, N, up: best ? best.up : 0 };
  }

  const fmtT = h => { let hh = Math.floor(h + 1e-9), mm = Math.round((h - hh) * 60); if (mm === 60) { hh++; mm = 0; } const ap = hh >= 12 && hh < 24 ? 'pm' : 'am'; const h12 = hh % 12 === 0 ? 12 : hh % 12; return h12 + ':' + String(mm).padStart(2, '0') + ' ' + ap; };

  let cache = null;
  const archetypes = () => cache || (cache = PRESETS.map(p => compute(toInput(p))));

  function population(prm) {
    const p = Object.assign({}, DEFAULTS, prm || {});
    const sum = p.mix.reduce((a, b) => a + b, 0) || 1;
    const t = { pt: 0, pe: 0, xt: 0, xe: 0, mt: 0, me: 0 };
    archetypes().forEach((r, i) => {
      const w = p.mix[i] / sum, x = r.x;
      t.pt += w * r.N; t.pe += w * p.s * (r.send ? 1 : 0);
      t.xt += w * p.s * 28 * Math.max(0.01, r.bu1) * (1 - Math.pow(1 - p.q, r.N));
      t.xe += w * p.s * 28 * (r.send ? r.up : 0);
      t.mt += w * 28 * 1000 * r.N * (5e-5 + 1e-4 * x.ign + 8e-5 * (r.N - 1) / 2);
      t.me += w * p.s * 28 * 1000 * (r.send ? 1 : 0) * (5e-5 + 1e-4 * x.ign + 8e-5 * x.sent);
    });
    const net = (xx, mm) => xx * p.pop * p.V - mm / 1000 * p.pop * p.mc;
    t.netT = net(t.xt, t.mt); t.netE = net(t.xe, t.me); t.gain = t.netE - t.netT;
    return t;
  }

  // sample size for a holdout to see a lift of `delta` days per listener in 28 days (80% power, 5% significance)
  const minLift = (n, sigma) => 4 * sigma / Math.sqrt(n);
  const llmNeed = (cost, V, pop) => cost / (V * pop);

  const api = { STATES, OFF, VAL, NAMES, COMMENTS, PRESETS, KEYS, toInput, DEFAULTS, TODAY_TIMES, ACT, compute, candidates, hourFit, population, archetypes, fmtT, minLift, llmNeed, lg, logit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PN = api;
})(typeof window !== 'undefined' ? window : globalThis);
