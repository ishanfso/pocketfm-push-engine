/* Illustrative push-engine logic for the Pocket FM case simulator.
   Mirrors sections 4.1 to 4.5 of the case: candidates -> eligibility -> score -> copy -> send/hold.
   Every number below is an assumption chosen to show the logic. None of it is Pocket FM data. */
(function (root) {
  const STATES = {
    new:     { label: 'New or sampling',  lapsed: false, mid: false, base: 0.20, budget: 2, goal: "Help me find a story I'll love, fast." },
    hooked:  { label: 'Hooked',           lapsed: false, mid: true,  base: 0.85, budget: 1, goal: "Keep me going without losing the thread, and don't interrupt me while I'm listening." },
    waiting: { label: 'Waiting',          lapsed: false, mid: false, base: 0.35, budget: 2, goal: "Tell me the moment the next episode is free or out." },
    between: { label: 'Between stories',  lapsed: false, mid: false, base: 0.30, budget: 1, goal: "Give me a next story that fits me, the same night." },
    never:   { label: 'Never hooked',     lapsed: true,  mid: false, base: 0.08, budget: 1, goal: "Show me one story worth trying, not a list." },
    paused:  { label: 'Paused mid-story', lapsed: true,  mid: true,  base: 0.12, budget: 1, goal: "Take me back to exactly where I stopped." },
    gaveup:  { label: 'Gave up waiting',  lapsed: true,  mid: false, base: 0.15, budget: 1, goal: "Tell me it's ready now." },
    drifted: { label: 'Drifted away',     lapsed: true,  mid: false, base: 0.05, budget: 1, goal: "Give me a reason to come back that is about my taste, not the app." }
  };

  const TYPES = {
    U: { name: 'Episode is free',        check: 'Story',     value: 1.3, explore: false, promo: false },
    N: { name: 'New episode out',        check: 'Story',     value: 1.2, explore: false, promo: false },
    R: { name: 'Pick up where you stopped', check: 'Story',  value: 1.2, explore: false, promo: false },
    F: { name: 'Next story after finishing', check: 'Story', value: 1.1, explore: false, promo: true },
    S: { name: 'Streak ends tonight',    check: 'Habit',     value: 0.8, explore: false, promo: true },
    D: { name: 'A show to try',          check: 'Discovery', value: 1.0, explore: false, promo: true },
    P: { name: 'New pilot (explore)',    check: 'Discovery', value: 0.7, explore: true,  promo: true }
  };

  // Extra chance of listening a push adds at the listener's best hour (absolute, 0 to 1).
  const GAIN = {
    U: { waiting: 0.48, gaveup: 0.40, hooked: 0.08, paused: 0.30, between: 0.25, drifted: 0.20 },
    N: { hooked: 0.10, waiting: 0.30, paused: 0.28, gaveup: 0.22, between: 0.15, drifted: 0.12 },
    R: { paused: 0.32 },
    F: { between: 0.30, drifted: 0.14 },
    S: { hooked: 0.05, waiting: 0.18, between: 0.15, new: 0.12, paused: 0.10, gaveup: 0.10, drifted: 0.08 },
    D: { new: 0.28, never: 0.12, drifted: 0.10, between: 0.22, waiting: 0.14, gaveup: 0.08, paused: 0.04 },
    P: { between: 0.20, new: 0.22, waiting: 0.10, drifted: 0.08, never: 0.06 }
  };

  const SHOWS = {
    revenge:  { show: 'Badle ki Aag',   char: 'Ria',           other: 'Sindoor ka Hisaab', genre: 'revenge drama' },
    romance:  { show: 'Chai Pe Charcha', char: 'Meera',        other: 'Dil ke Do Rang',    genre: 'romance' },
    thriller: { show: 'Raat Ka Raaz',   char: 'Inspector Dev', other: 'Neeli Haveli',      genre: 'thriller' }
  };

  const COPY = {
    en: {
      U: { cliff: (c) => `Episode ${c.ep} is free now. ${c.char} has one night to change everything.`, comment: (c) => `${c.char} finally has the proof. Episode ${c.ep} is free tonight.` },
      N: { cliff: (c) => `A new episode of ${c.show} just dropped. ${c.char} won't see it coming.`,   comment: (c) => `You wanted ${c.char} to win. Episode ${c.ep} is out.` },
      R: { cliff: (c) => `${c.char} was one door away from the truth. Pick up episode ${c.ep} where you left off.`, comment: (c) => `${c.char} was one door away from the truth. Pick up episode ${c.ep} where you left off.` },
      F: { cliff: (c) => `You finished ${c.show}. If you loved ${c.char}'s story, ${c.other} is next.`, comment: (c) => `You finished ${c.show}. If you loved ${c.char}'s story, ${c.other} is next.` },
      S: { cliff: (c) => `Your ${c.streak}-day streak ends tonight. One episode keeps it alive.`, comment: (c) => `Your ${c.streak}-day streak ends tonight. One episode keeps it alive.` },
      D: { cliff: (c) => `A ${c.genre} picked for you: ${c.other}. Start with episode 1.`, comment: (c) => `A ${c.genre} picked for you: ${c.other}. Start with episode 1.` },
      P: { cliff: (c) => `New on Pocket FM: ${c.other}, loved by listeners like you. Try episode 1.`, comment: (c) => `New on Pocket FM: ${c.other}, loved by listeners like you. Try episode 1.` }
    },
    hi: {
      U: { cliff: (c) => `Episode ${c.ep} free hai. ${c.char} ke paas bas ek raat hai.`, comment: (c) => `${c.char} ke paas ab saboot hai. Episode ${c.ep} aaj raat free hai.` },
      N: { cliff: (c) => `${c.show} ka naya episode aa gaya. ${c.char} ko kuch pata nahi.`, comment: (c) => `Aap chahte the ${c.char} jeete. Episode ${c.ep} aa gaya.` },
      R: { cliff: (c) => `${c.char} sach se bas ek darwaza door thi. Episode ${c.ep} wahin se suno jahan chhoda tha.`, comment: (c) => `${c.char} sach se bas ek darwaza door thi. Episode ${c.ep} wahin se suno jahan chhoda tha.` },
      F: { cliff: (c) => `Aapne ${c.show} khatam ki. Agar ${c.char} ki kahani pasand aayi, to ${c.other} agli hai.`, comment: (c) => `Aapne ${c.show} khatam ki. Agar ${c.char} ki kahani pasand aayi, to ${c.other} agli hai.` },
      S: { cliff: (c) => `Aapka ${c.streak} din ka streak aaj raat tootega. Ek episode se bach jayega.`, comment: (c) => `Aapka ${c.streak} din ka streak aaj raat tootega. Ek episode se bach jayega.` },
      D: { cliff: (c) => `Aapke liye ek ${c.genre}: ${c.other}. Episode 1 se shuru karein.`, comment: (c) => `Aapke liye ek ${c.genre}: ${c.other}. Episode 1 se shuru karein.` },
      P: { cliff: (c) => `Pocket FM par naya: ${c.other}, aap jaise listeners ko pasand hai. Episode 1 suniye.`, comment: (c) => `Pocket FM par naya: ${c.other}, aap jaise listeners ko pasand hai. Episode 1 suniye.` }
    }
  };

  const FIXED = {
    active: [
      { h: 8,  type: 'streak',    words: 'Keep your streak going!' },
      { h: 11, type: 'character', words: 'A character you follow is waiting for you' },
      { h: 13, type: 'content',   words: 'Continue listening: your next episode' },
      { h: 17, type: 'social',    words: 'Trending now: a show everyone is listening to' },
      { h: 22, type: 'content',   words: 'Continue listening: your next episode' }
    ],
    lapsed: [
      { h: 12, type: 'lapsed',    words: null },
      { h: 20, type: 'lapsed',    words: null }
    ]
  };

  const hh = (m) => { const h = Math.floor(m / 60), mm = m % 60; const ap = h >= 12 ? 'pm' : 'am'; const h12 = ((h + 11) % 12) + 1; return `${h12}:${String(mm).padStart(2, '0')} ${ap}`; };
  const hour = (h) => hh(h * 60);
  const pct = (x) => Math.round(x * 100) + '%';
  const hf = (tMin, habit) => { const t = tMin / 60, c = habit - 0.25; return Math.exp(-0.5 * Math.pow((t - c) / 1.5, 2)); };
  const ADVICE_HOLD = 'angry';

  function run(inp) {
    const S = STATES[inp.state], taste = SHOWS[inp.taste], lang = inp.lang;
    const trace = [];
    const signals = [];
    signals.push(`Local time now ${hour(inp.now)}; usually starts listening around ${hour(inp.habit)}`);
    signals.push(S.mid ? 'Has a story in progress' : 'No story in progress');
    if (inp.timer === 'ended') signals.push('Wait timer ended: the next episode is free to play');
    if (inp.timer === 'running') signals.push('Wait timer running: the next episode is still locked');
    if (inp.newEp) signals.push('A new episode dropped today in a show they follow');
    signals.push(inp.streak > 0 ? `${inp.streak}-day streak, not listened yet today` : 'No streak');
    signals.push(inp.coins ? 'Has coins' : 'No coins');
    signals.push(`${inp.ignored} pushes ignored in a row; ${inp.sent} already sent today`);
    signals.push(inp.perm === 'all' ? 'Notifications on for all types' : 'Muted promotional pushes; episode alerts only');
    if (inp.comment === 'excited') signals.push('Latest comment: excited about a character, wants them to win');
    if (inp.comment === 'angry') signals.push('Latest comment: upset about a plot twist');
    if (inp.comment === 'notif') signals.push('Latest review: complained about too many notifications');
    trace.push({ step: 1, name: 'Signals', lines: signals });

    trace.push({ step: 2, name: 'Listener model', lines: [
      `State: ${S.label} (${S.lapsed ? 'lapsed' : 'active'})`,
      `Goal in their words: "${S.goal}"`,
      `Long-term profile: likes ${taste.genre}; ${lang === 'hi' ? 'Hindi' : 'English'}; habit hour ${hour(inp.habit)}`
    ] });

    // 3. candidates
    const cands = [];
    const add = (k, why) => cands.push({ k, why });
    const hasStory = !['new', 'never'].includes(inp.state);
    if (inp.timer === 'ended' && hasStory) add('U', 'The next episode unlocked on their wait timer');
    if (inp.newEp && ['hooked', 'waiting', 'paused', 'gaveup', 'between'].includes(inp.state)) add('N', 'A new episode dropped in a show they follow');
    if (inp.state === 'paused') add('R', 'They stopped partway through a story');
    if (['between', 'drifted'].includes(inp.state)) add('F', 'They finished a story and have not started another');
    if (inp.streak > 0) add('S', `Their ${inp.streak}-day streak breaks if they do not listen today`);
    const exploreOK = inp.ignored < 3 && inp.perm === 'all' && inp.comment !== 'notif';
    if (!S.mid) add('D', inp.state === 'new' || inp.state === 'never' ? 'Not hooked yet: one story worth trying' : 'Not mid-story, so discovery is open');
    if (exploreOK && ['between', 'new', 'waiting', 'drifted'].includes(inp.state)) add('P', 'Inside the explore budget (about 5% of pushes)');
    trace.push({ step: 3, name: 'Candidate generator', lines: cands.length ? cands.map(c => `${TYPES[c.k].check}: ${TYPES[c.k].name}. ${c.why}`) : ['Nothing fires for this listener right now'] });

    // 4. eligibility
    const elig = [], dropped = [];
    let capHit = inp.sent >= 3;
    for (const c of cands) {
      if (inp.perm !== 'all' && TYPES[c.k].promo) dropped.push(`${TYPES[c.k].name}: they muted promotional pushes`);
      else if (capHit) dropped.push(`${TYPES[c.k].name}: daily cap of 3 reached`);
      else elig.push(c);
    }
    // agent: complaint about notifications pauses explore and discovery pushes
    let agentLines = [];
    let agentHold = false;
    let agentHook = false;
    if (inp.comment === 'notif') {
      for (let i = elig.length - 1; i >= 0; i--) if (['D', 'P'].includes(elig[i].k)) { dropped.push(`${TYPES[elig[i].k].name}: agent flagged a notification complaint, explore paused`); elig.splice(i, 1); }
      agentLines.push('Read the review: they complained about notifications. Advice: pause explore and discovery pushes for this listener.');
    }
    if (inp.comment === ADVICE_HOLD) { agentHold = true; agentLines.push('Read the comment: upset about a plot twist. Advice: hold the push for a day.'); }
    if (inp.comment === 'excited') { agentHook = true; agentLines.push('Read the comment: wants a character to win. Advice: use that character in the text.'); }
    if (!agentLines.length) agentLines.push('No comment or review that changes the plan. No advice.');
    trace.push({ step: 4, name: 'Eligibility rules', lines: [...dropped.map(d => 'Dropped. ' + d), `${elig.length} candidate${elig.length === 1 ? '' : 's'} pass${elig.length === 1 ? 'es' : ''}`, 'Quiet hours: nothing is sent before 7:00 am or after 10:30 pm'] });

    // 5. decision policy
    let budget = S.budget;
    const bl = [`Budget for ${S.label}: ${budget} push${budget === 1 ? '' : 'es'} a day`];
    if (inp.ignored >= 6) { budget = 0; bl.push('Tired: 6 or more ignored in a row, so the budget drops to 0 until they re-engage'); }
    else if (inp.ignored >= 3) { budget = Math.min(budget, 1); bl.push('3 or more ignored in a row: budget capped at 1'); }
    if (inp.comment === 'notif') budget = Math.min(budget, 1);
    const result = { decision: 'HOLD', reason: '', push: null, hours: [], table: [], tr: trace };
    const startMin = Math.max(inp.now * 60 + 10, 7 * 60), endMin = 22 * 60 + 30;
    const grid = []; for (let m = Math.ceil(startMin / 15) * 15; m <= endMin; m += 15) grid.push(m);
    const T = 0.03 * inp.ignored + 0.04 * inp.sent;
    const c0 = 0.05 + 0.5 * S.base;
    let best = null;
    const rows = [];
    if (budget <= inp.sent) bl.push(inp.sent >= budget && budget > 0 ? `Already sent ${inp.sent} today: budget used` : 'No budget left today');
    const budgetOk = budget > inp.sent;
    if (!grid.length) bl.push('No allowed time left today');
    if (elig.length && budgetOk && grid.length) {
      for (const c of elig) {
        const g = (GAIN[c.k] && GAIN[c.k][inp.state]) || 0.1;
        let bh = null;
        for (const m of grid) { const f = hf(m, inp.habit); const sc = g * TYPES[c.k].value * f - T - c0; if (!bh || sc > bh.sc) bh = { m, f, sc }; }
        rows.push({ k: c.k, g, bh });
      }
      rows.sort((a, b) => b.bh.sc - a.bh.sc);
      best = rows[0];
    }
    // table for display
    result.table = rows.map(r => ({ k: r.k, name: TYPES[r.k].name, time: hh(r.bh.m), sendP: Math.min(0.99, S.base + r.g * r.bh.f), anyway: S.base, value: TYPES[r.k].value, tired: T, cost: c0, score: r.bh.sc }));
    result.hours = (function () {
      if (!best) return [];
      const out = [];
      for (let h = 7; h <= 22; h++) { const t = h * 60 + 45; const f = hf(t, inp.habit); out.push({ h, v: best.g * TYPES[best.k].value * f - T - c0, past: h * 60 + 59 < inp.now * 60 + 10 }); }
      return out;
    })();

    let finalLines = [...bl];
    let sendIt = false;
    if (budget === 0) result.reason = 'They have ignored 6 or more pushes in a row. The engine stops sending and waits for them to come back.';
    else if (!budgetOk) result.reason = 'Today\'s budget is already used.';
    else if (!grid.length) result.reason = 'There is no allowed time left today (quiet hours start at 10:30 pm).';
    else if (!elig.length) result.reason = cands.length ? 'Every candidate was removed by the rules or the agent\'s advice, so nothing is sent.' : 'Nothing worth pushing right now.';
    else if (agentHold) result.reason = 'The agent advised holding the push for a day because the listener is upset about a plot twist. The policy follows the advice and sends nothing today.';
    else if (best.bh.sc <= 0) result.reason = `Best option (${TYPES[best.k].name}) scores below zero. ${S.base >= 0.6 ? `They would listen anyway (${pct(S.base)} chance), so a push only risks interrupting them.` : 'The expected extra listening does not beat the cost of interrupting.'}`;
    else sendIt = true;
    if (rows.length) finalLines.push(sendIt ? `Highest score: ${TYPES[best.k].name} at ${hh(best.bh.m)}, above zero, so it is sent` : 'Highest score is not above zero, or the push was held');
    if (sendIt) {
      const skipped = rows.slice(1).map(r => TYPES[r.k].name);
      if (best.k !== 'S' && elig.find(c => c.k === 'S')) finalLines.push('Skips the streak reminder: listening to this push also saves the streak');
      if (rows.some(r => r.k === 'P' || r.k === 'D') && best.k !== 'P' && best.k !== 'D') finalLines.push('Keeps the new-show push for later, when they finish this story');
    }
    trace.push({ step: 5, name: 'Decision policy', lines: finalLines, agent: agentLines, table: result.table, hours: result.hours, bestIdx: best ? Math.floor(best.bh.m / 60) : null });

    if (sendIt) {
      const c = { ep: best.k === 'R' ? 87 : best.k === 'N' ? 213 : 212, show: taste.show, char: taste.char, other: taste.other, genre: taste.genre, streak: inp.streak };
      const variant = agentHook && ['U', 'N'].includes(best.k) ? 'comment' : 'cliff';
      const text = COPY[lang][best.k][variant](c);
      trace.push({ step: 6, name: 'Copy studio', lines: [`Writes from the episode, not a template${variant === 'comment' ? ' and uses what the listener said' : ''}`, `Checked: ${lang === 'hi' ? 'Hindi' : 'English'}, short, nothing past episode ${c.ep - (best.k === 'N' ? 0 : 1)}`] });
      trace.push({ step: 7, name: 'Send and log', lines: [`Sent at ${hh(best.bh.m)}${best.bh.m === Math.round((inp.habit - 0.25) * 60) ? ', just before their usual listening time' : ''}`, 'Logged with features, scores and the explore flag; results compared with the holdout group'] });
      result.decision = 'SEND';
      result.push = { k: best.k, name: TYPES[best.k].name, time: hh(best.bh.m), text, explore: TYPES[best.k].explore };
      const near = best.bh.m === Math.round((inp.habit - 0.25) * 60);
      const extra = finalLines.filter(l => /^(Skips|Keeps)/.test(l));
      result.reason = `${TYPES[best.k].name} scores highest (${best.bh.sc.toFixed(2)}) at ${hh(best.bh.m)}${near ? ', just before they usually listen' : ''}, and beats sending nothing. ${extra.join('. ')}${extra.length ? '.' : ''}`.trim();
    } else {
      trace.push({ step: 6, name: 'Copy studio', lines: ['Nothing to write: no push was chosen'] });
      trace.push({ step: 7, name: 'Send and log', lines: ['Nothing sent. The hold is still logged, so we can later check whether holding was right'] });
    }

    // today's timetable, for comparison
    const slots = (S.lapsed ? FIXED.lapsed : FIXED.active).map(sl => {
      let words = sl.words, type = sl.type, fit = 'ok', note = '';
      if (sl.type === 'lapsed') { type = inp.coins ? 'content' : 'discovery'; words = inp.coins ? 'You have coins. Unlock your next episode' : 'A new show to try'; }
      const near = Math.abs(sl.h - (inp.habit - 0.25)) <= 1.5;
      if (type === 'streak' && inp.streak === 0) { fit = 'miss'; note = 'No streak to protect'; }
      else if (type === 'content' && ['between', 'drifted', 'never', 'new'].includes(inp.state)) { fit = 'miss'; note = inp.state === 'new' ? 'No story to continue yet' : 'They have no episode waiting to continue'; }
      else if (type === 'content' && inp.timer === 'running') { fit = 'miss'; note = 'Next episode is still locked'; }
      else if (type === 'content' && S.base >= 0.6) { fit = 'miss'; note = 'They would listen anyway'; }
      else if (type === 'social') { fit = 'miss'; note = 'Popular with everyone, not picked for them'; }
      else if (type === 'character' && !S.mid && inp.state !== 'waiting') { fit = 'miss'; note = 'No character story in progress'; }
      if (fit === 'ok' && !near) { fit = 'miss'; note = `Lands far from their usual ${hour(inp.habit)} listening`; }
      if (fit === 'ok' && S.base >= 0.6 && type !== 'content') { fit = 'miss'; note = 'They already listen daily'; }
      return { time: hour(sl.h), type, words, fit, note };
    });
    result.today = { slots, count: slots.length, poor: slots.filter(s => s.fit === 'miss').length };
    result.state = S;
    return result;
  }

  const PRESETS = [
    { id: 'priya', name: 'Priya: waiting, timer just ended', d: 'Finished ep 211 on a cliffhanger. Episode 212 unlocked at 6 pm while she was at work.', v: { state: 'waiting', habit: 22, now: 19, streak: 8, timer: 'ended', newEp: false, coins: false, ignored: 0, sent: 0, perm: 'all', comment: 'excited', taste: 'revenge', lang: 'hi' } },
    { id: 'binger', name: 'The daily binger', d: 'Listens every day, mid-story. A new episode dropped.', v: { state: 'hooked', habit: 19, now: 8, streak: 8, timer: 'none', newEp: true, coins: true, ignored: 0, sent: 0, perm: 'all', comment: 'none', taste: 'thriller', lang: 'en' } },
    { id: 'finished', name: 'Just finished a story', d: 'Ended the series last night. Nothing else started.', v: { state: 'between', habit: 22, now: 14, streak: 0, timer: 'none', newEp: false, coins: false, ignored: 0, sent: 0, perm: 'all', comment: 'none', taste: 'romance', lang: 'en' } },
    { id: 'paused', name: 'Paused mid-story, a week ago', d: 'Stopped halfway through episode 87 and has not been back.', v: { state: 'paused', habit: 13, now: 8, streak: 0, timer: 'none', newEp: false, coins: true, ignored: 1, sent: 0, perm: 'all', comment: 'none', taste: 'revenge', lang: 'hi' } },
    { id: 'ignoring', name: 'Drifted, ignoring every push', d: 'Gone for weeks and has ignored 6 pushes in a row.', v: { state: 'drifted', habit: 22, now: 14, streak: 0, timer: 'none', newEp: false, coins: false, ignored: 6, sent: 0, perm: 'all', comment: 'none', taste: 'thriller', lang: 'en' } },
    { id: 'twist', name: 'Upset about the twist', d: 'Gave up waiting after a twist she hated, then commented about it.', v: { state: 'gaveup', habit: 22, now: 14, streak: 0, timer: 'ended', newEp: false, coins: false, ignored: 1, sent: 0, perm: 'all', comment: 'angry', taste: 'revenge', lang: 'hi' } },
    { id: 'complaint', name: 'Complained about notifications', d: 'New listener who left a review saying there are too many pushes.', v: { state: 'new', habit: 19, now: 8, streak: 0, timer: 'none', newEp: false, coins: false, ignored: 2, sent: 0, perm: 'all', comment: 'notif', taste: 'romance', lang: 'en' } }
  ];

  const api = { run, PRESETS, STATES, TYPES, hour };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PNEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
