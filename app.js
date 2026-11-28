(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };

  /* ---------- reading mode ---------- */
  const body = document.body;
  function setMode(m) {
    body.dataset.mode = m;
    $('#m-doc').setAttribute('aria-pressed', m === 'doc');
    $('#m-talk').setAttribute('aria-pressed', m === 'talk');
    $('#modeHint').textContent = m === 'doc' ? 'The document as written.' : 'The same story as a script, the way I would say it.';
    store.set('pn-mode', m);
  }
  if ($('#m-doc')) { $('#m-doc').addEventListener('click', () => setMode('doc')); $('#m-talk').addEventListener('click', () => setMode('talk')); setMode(store.get('pn-mode') === 'talk' ? 'talk' : 'doc'); }

  /* ---------- collapsible sections ---------- */
  const secs = $$('section.sec').filter(s => $('.tog', s));
  const setOpen = (s, open) => { s.classList.toggle('closed', !open); $('.tog', s).setAttribute('aria-expanded', open); };
  function openFor(hash) { const t = hash && document.getElementById(hash.slice(1)); if (t && t.classList.contains('sec')) { let p = t; while (p) { setOpen(p, true); p = p.parentElement && p.parentElement.closest('section.sec'); } return t; } return null; }
  secs.forEach(s => { $('.tog', s).addEventListener('click', () => setOpen(s, s.classList.contains('closed'))); });
  secs.forEach(s => setOpen(s, s.dataset.open === '1' || s.id === 's1'));
  const ea = $('#expall');
  function syncAll() { if (ea) ea.textContent = secs.every(s => !s.classList.contains('closed')) ? 'Collapse all' : 'Expand all'; }
  if (ea) ea.addEventListener('click', () => { const allOpen = secs.every(s => !s.classList.contains('closed')); secs.forEach(s => setOpen(s, !allOpen)); syncAll(); });
  secs.forEach(s => $('.tog', s).addEventListener('click', syncAll));
  const goto = () => { const t = openFor(location.hash); syncAll(); if (t) setTimeout(() => t.scrollIntoView(), 30); };
  window.addEventListener('hashchange', goto);
  $$('#secnav a').forEach(a => a.addEventListener('click', () => { const t = document.getElementById(a.dataset.sec); if (t) { setOpen(t, true); syncAll(); } }));
  syncAll(); if (location.hash) goto();

  /* ---------- quick / full version ---------- */
  const vbtns = $$('.vsw button');
  if (vbtns.length) {
    const setView = (v, keepScroll) => {
      body.dataset.view = v;
      vbtns.forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v));
      store.set('pn-view', v);
      const p = $('#problem'); if (p) { setOpen(p, v === 'full'); syncAll(); }
      if (!keepScroll) { window.scrollTo(0, 0); document.dispatchEvent(new Event('pn-view')); }
    };
    vbtns.forEach(b => b.addEventListener('click', () => setView(b.dataset.v)));
    $$('[data-setview]').forEach(b => b.addEventListener('click', () => setView(b.dataset.setview)));
    const qv = new URLSearchParams(location.search).get('view');
    const hashSec = location.hash && document.getElementById(location.hash.slice(1));
    setView(qv === 'full' || qv === 'quick' ? qv : (hashSec && hashSec.classList.contains('sec') && hashSec.id !== 'problem') ? 'full' : (store.get('pn-view') === 'full' ? 'full' : 'quick'), true);
  }

  /* ---------- first-visit pointer at the Quick / Full switch ---------- */
  const ft = $('#ftux'), sw = $('.vsw');
  if (ft && sw) {
    let shown = false;
    const place = () => { const r = sw.getBoundingClientRect(); ft.style.top = (r.bottom + 56) + 'px'; ft.style.right = Math.max(16, window.innerWidth - r.right) + 'px'; };
    const hide = () => { ft.hidden = true; sw.classList.remove('pulse'); store.set('pn-ftux', '1'); };
    if (!store.get('pn-ftux')) setTimeout(() => { place(); ft.hidden = false; sw.classList.add('pulse'); shown = true; }, 900);
    window.addEventListener('resize', () => { if (shown && !ft.hidden) place(); });
    $('#ftuxok').addEventListener('click', hide);
    $$('.vsw button').forEach(b => b.addEventListener('click', hide));
    document.addEventListener('pn-view', hide);
  }

  /* ---------- section nav highlight ---------- */
  const links = $$('#secnav a');
  const byId = Object.fromEntries(links.map(a => [a.dataset.sec, a]));
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => {
      es.forEach(e => {
        if (!e.isIntersecting) return;
        const top = e.target.id.startsWith('s4-') ? 's4' : e.target.id;
        links.forEach(a => a.classList.toggle('on', a.dataset.sec === top));
        const a = byId[top]; if (a && a.scrollIntoView) { const sn = $('#secnav'); sn.scrollTo({ left: a.offsetLeft - 40, behavior: 'smooth' }); }
      });
    }, { rootMargin: '-30% 0px -60% 0px' });
    $$('section.sec[id^="s"]').forEach(s => { if (s.id !== 'sim') io.observe(s); });
  }

  /* ---------- audio ---------- */
  const aud = $('#aud'), player = $('#player'), pp = $('#pp'), pti = $('#pti'), pfill = $('#pfill'), ptm = $('#ptm'), pbar = $('#pbar'), pspd = $('#pspd');
  const order = []; $$('[data-clip]').forEach(el => { if (!order.includes(el.dataset.clip)) order.push(el.dataset.clip); });
  const titles = { intro: 'Start here', sim: 'Try the engine' };
  $$('section.sec[data-clip]').forEach(s => { const h = $('h2,h3', s); if (h) titles[s.dataset.clip] = h.textContent.trim(); });
  let cur = null, chain = false;
  const mmss = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  fetch('durations.json').then(r => r.json()).then(d => { $$('[data-dur]').forEach(el => { const v = d[el.dataset.dur]; if (v) el.textContent = mmss(v); }); }).catch(() => {});

  function paint() {
    $$('.say').forEach(b => { const on = b.dataset.clip === cur && !aud.paused; b.setAttribute('aria-pressed', on); const l = $('.lbl', b); if (l) l.textContent = on ? 'Pause' : (b.dataset.clip === 'intro' ? 'Hear the intro' : 'Listen'); });
    $$('section.sec').forEach(s => { const h = $('h2,h3', s); if (h) h.classList.toggle('cur', s.dataset.clip === cur && !aud.paused); });
    const pa = $('#playAll'); if (pa) { $('.lbl', pa).textContent = chain && !aud.paused ? 'Pause' : 'Listen to the whole thing'; }
    pp.innerHTML = aud.paused ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L6.5 3.64A1 1 0 0 0 5 4.5z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>';
    pp.setAttribute('aria-label', aud.paused ? 'Play' : 'Pause');
  }
  function load(id) { cur = id; aud.src = 'audio/' + id + '.mp3'; aud.playbackRate = rates[ri]; pti.textContent = (titles[id] || id); player.classList.add('on'); }
  function play(id, auto) {
    if (cur !== id) load(id);
    aud.play().catch(() => { /* blocked or missing: leave the button state as paused */ paint(); });
    if (auto) { const sec = $('section[data-clip="' + id + '"]'); if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    paint();
  }
  const rates = [1, 1.25, 1.5], rate0 = parseInt(store.get('pn-rate') || '0', 10); let ri = rates[rate0] ? rate0 : 0; pspd.textContent = rates[ri] + 'x';
  pspd.addEventListener('click', () => { ri = (ri + 1) % rates.length; aud.playbackRate = rates[ri]; pspd.textContent = rates[ri] + 'x'; store.set('pn-rate', ri); });
  $$('.say').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.clip; chain = false;
    if (cur === id && !aud.paused) aud.pause(); else play(id, false);
  }));
  if ($('#playAll')) $('#playAll').addEventListener('click', () => { if (chain && !aud.paused) { aud.pause(); return; } chain = true; play(cur && chain && aud.paused && order.includes(cur) ? cur : 'intro', true); });
  pp.addEventListener('click', () => { if (!cur) return; if (aud.paused) aud.play().catch(() => {}); else aud.pause(); });
  $('#pnext').addEventListener('click', () => { chain = true; next(); });
  $('#pclose').addEventListener('click', () => { aud.pause(); chain = false; player.classList.remove('on'); paint(); });
  function next() { const i = order.indexOf(cur); if (i >= 0 && i < order.length - 1) play(order[i + 1], true); else { chain = false; paint(); } }
  aud.addEventListener('play', paint); aud.addEventListener('pause', paint);
  aud.addEventListener('ended', () => { if (chain) next(); else paint(); });
  aud.addEventListener('timeupdate', () => { if (aud.duration) { pfill.style.width = (aud.currentTime / aud.duration * 100) + '%'; ptm.textContent = mmss(aud.currentTime) + ' / ' + mmss(aud.duration); } });
  pbar.addEventListener('click', (e) => { const r = pbar.getBoundingClientRect(); if (aud.duration) aud.currentTime = aud.duration * ((e.clientX - r.left) / r.width); });
  aud.addEventListener('error', () => { chain = false; pti.textContent = 'Audio not available yet'; paint(); });
  document.addEventListener('keydown', (e) => { if (e.key === ' ' && e.target === document.body && cur) { e.preventDefault(); pp.click(); } });

  /* ---------- simulator ---------- */
  const E = window.PNEngine;
  const F = ['state', 'habit', 'now', 'taste', 'lang', 'streak', 'timer', 'newEp', 'coins', 'ignored', 'sent', 'perm', 'comment'];
  const num = ['habit', 'now', 'streak', 'ignored', 'sent'], bool = ['newEp', 'coins'];
  function read() {
    const v = {};
    F.forEach(k => { const val = $('#f-' + k).value; v[k] = num.includes(k) ? parseFloat(val) : bool.includes(k) ? val === '1' : val; });
    return v;
  }
  function write(v) {
    F.forEach(k => { const el = $('#f-' + k); const val = bool.includes(k) ? (v[k] ? '1' : '0') : String(v[k]); el.value = val; });
  }
  const presetsEl = $('#presets');
  if (!presetsEl) return;
  E.PRESETS.forEach((p, i) => {
    const b = document.createElement('button'); b.className = 'chip'; b.type = 'button'; b.textContent = p.name; b.setAttribute('aria-pressed', 'false'); b.dataset.id = p.id;
    b.addEventListener('click', () => { write(p.v); select(p.id); render(); });
    presetsEl.appendChild(b);
  });
  function select(id) { $$('.chip', presetsEl).forEach(c => c.setAttribute('aria-pressed', c.dataset.id === id)); const p = E.PRESETS.find(x => x.id === id); $('#presetDesc').textContent = p ? p.d : 'Custom listener: change any setting.'; }

  function render() {
    const v = read(); const r = E.run(v);
    // compare
    const slots = r.today.slots.map(s => `<div class="slot"><span class="t">${esc(s.time)}</span><span class="w">${esc(s.words)}${s.fit === 'miss' ? `<span class="n">${esc(s.note)}</span>` : ''}</span><span class="${s.fit}" aria-label="${s.fit === 'ok' ? 'fits' : 'poor fit'}">${s.fit === 'ok' ? '✓' : '✕'}</span></div>`).join('');
    const left = `<div class="col"><h3>Today's fixed timetable</h3><p class="big">${r.today.count} pushes, ${r.today.poor} poor fit${r.today.poor === 1 ? '' : 's'}</p>${slots}</div>`;
    let right;
    if (r.decision === 'SEND') {
      right = `<div class="col new"><h3><span class="tag send">Send</span>The engine</h3><p class="big">1 push, at ${esc(r.push.time)}</p>
        <div class="phone"><div class="time">${esc(r.push.time.replace(/ (am|pm)/, ''))}</div><div class="date">${esc(r.push.name)}${r.push.explore ? ' · explore' : ''}</div>
        <div class="notif"><div class="app"><b>POCKET FM</b><span>now</span></div><div class="tx">${esc(r.push.text)}</div></div></div>
        <p class="why"><b>Why:</b> ${esc(r.reason)}</p></div>`;
    } else {
      right = `<div class="col new"><h3><span class="tag hold">Hold</span>The engine</h3><p class="big">No push today</p>
        <div class="phone"><div class="nopush">Nothing sent.<br>Saving their attention.</div></div>
        <p class="why"><b>Why:</b> ${esc(r.reason)}</p></div>`;
    }
    const diff = r.today.count - (r.decision === 'SEND' ? 1 : 0);
    $('#compare').innerHTML = left + right;
    // trace
    const T = r.tr;
    const sum = {
      1: `${T[0].lines.length} signals`, 2: r.state.label, 3: `${T[2].lines[0].startsWith('Nothing') ? 0 : T[2].lines.length} candidate${T[2].lines.length === 1 ? '' : 's'}`,
      4: T[3].lines.find(l => /pass/.test(l)) || '', 5: r.decision === 'SEND' ? `Send at ${r.push.time}` : 'Hold', 6: r.decision === 'SEND' ? 'Written from the episode' : 'Nothing to write', 7: r.decision === 'SEND' ? `Sent ${r.push.time}` : 'Nothing sent'
    };
    let tr = '<h3>How it decided, step by step</h3>';
    T.forEach(s => {
      let inner = `<ul>${s.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`;
      if (s.step === 5) {
        if (s.agent) inner += `<div class="agent"><b>Agent review (advice only):</b> ${s.agent.map(esc).join(' ')}</div>`;
        if (s.table && s.table.length) {
          inner += `<div class="tblwrap"><table><thead><tr><th>Candidate at its best hour</th><th>Listen if sent</th><th>Listen anyway</th><th>Value</th><th>Tired</th><th>Interrupt cost</th><th>Score</th></tr></thead><tbody>${s.table.map((x, i) => `<tr class="${i === 0 ? 'win' : ''}"><td>${esc(x.name)}, ${esc(x.time)}</td><td>${Math.round(x.sendP * 100)}%</td><td>${Math.round(x.anyway * 100)}%</td><td>×${x.value.toFixed(1)}</td><td>${x.tired.toFixed(2)}</td><td>${x.cost.toFixed(2)}</td><td class="sc">${x.score.toFixed(2)}</td></tr>`).join('')}</tbody></table></div>
          <p class="fine" style="margin-top:6px">Score = extra chance of listening × value − tiredness − cost of interrupting. Send only if the best score is above zero.</p>`;
        }
        if (s.hours && s.hours.length) {
          const vals = s.hours.map(x => x.v); const mx = Math.max(0.0001, Math.max.apply(null, vals));
          inner += `<p class="fine" style="margin:10px 0 2px">Score by hour for the winning push (greyed hours have passed):</p><div class="bars">${s.hours.map(x => `<i class="${x.past ? 'past' : ''} ${x.h === s.bestIdx ? 'best' : ''}" style="height:${Math.max(4, Math.round(Math.max(0, x.v) / mx * 100))}%" title="${x.h}:00"></i>`).join('')}</div><div class="axis">${s.hours.map(x => `<span>${[7, 10, 13, 16, 19, 22].includes(x.h) ? (((x.h + 11) % 12) + 1) + (x.h >= 12 ? 'p' : 'a') : ''}</span>`).join('')}</div>`;
        }
      }
      tr += `<details class="stp"${[3, 5].includes(s.step) ? ' open' : ''}><summary><span class="n">${s.step}</span>${esc(s.name)}<span class="r">${esc(sum[s.step] || '')}</span></summary><div class="bd">${inner}</div></details>`;
    });
    $('#trace').innerHTML = tr;
    // fix: sum[3] when none
    const first = $$('.stp')[2]; if (first && T[2].lines[0].startsWith('Nothing')) $('.r', first).textContent = 'none';
    const cm = E.PRESETS.find(p => F.every(k => p.v[k] === v[k])); select(cm ? cm.id : null);
  }
  $$('#sim select').forEach(s => s.addEventListener('change', render));
  write(E.PRESETS[0].v); select('priya'); render();
})();
