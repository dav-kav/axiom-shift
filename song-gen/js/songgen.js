/* ============================================
   Song-Gen Prototype — Application Logic
   Client-side prototype: state store, validation,
   mock lyric generator, mock QC pipeline.
   ============================================ */

(function () {
  'use strict';

  // ---------------------------------------------------------------
  // State
  // ---------------------------------------------------------------
  const S = {
    screen: 'intake',       // intake | preview | checkout | production | delivery
    step: 1,                // 1..6
    maxStepReached: 1,
    intake: {
      subject: {
        name: '',
        pronunciation: '',
        pronunciationAudio: null,   // {duration, tier}
        relationship: '',
        years: '',
        groupMembers: []
      },
      occasion: {
        type: '',
        date: '',
        recipientIsSender: false
      },
      style: {
        genre: '',
        tempo: '',
        vocal: '',
        energy: '',
        instrumentation: [],
        referenceFeel: '',
        exclude: []
      },
      memories: [],
      mustInclude: [],
      mustAvoid: []
    },
    preview: null,          // generated lyrics object
    order: {
      formats: ['stream'],
      versionCount: 1,
      arrangements: [],
      license: '',
      rush: false,
      recipientEmail: '',
      revealStyle: 'send_now'
    },
    production: null,       // pipeline state
    delivery: { revealed: false }
  };

  const LS_KEY = 'songgen.prototype.v1';

  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(S)); } catch (e) { /* private mode */ }
  }
  function load() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      Object.assign(S, parsed);
    } catch (e) { /* ignore */ }
  }
  function reset() {
    try { localStorage.removeItem(LS_KEY); } catch (e) { /* ignore */ }
    location.reload();
  }

  // ---------------------------------------------------------------
  // Config — mirrors pipeline/questionnaire.md
  // ---------------------------------------------------------------
  const CFG = {
    relationships: ['partner', 'spouse', 'parent', 'child', 'grandchild', 'sibling', 'friend', 'colleague', 'pet', 'group'],
    occasions: [
      { id: 'birthday', label: 'Birthday' },
      { id: 'anniversary', label: 'Anniversary' },
      { id: 'wedding', label: 'Wedding' },
      { id: 'engagement', label: 'Engagement' },
      { id: 'graduation', label: 'Graduation' },
      { id: 'memorial', label: 'Memorial' },
      { id: 'retirement', label: 'Retirement' },
      { id: 'thank_you', label: 'Thank You' },
      { id: 'new_baby', label: 'New Baby' },
      { id: 'no_occasion', label: 'No Occasion' },
      { id: 'just_because', label: 'Just Because' }
    ],
    genres: ['acoustic folk-pop', 'contemporary pop', 'country', 'R&B/soul', 'rock', 'gospel/faithful',
             'jazz/bossa', 'latin', 'hip-hop', 'classical', 'Celtic/folk', "children's"],
    tempos: [
      { id: 'slow', label: 'Slow', bpm: '60–80 BPM' },
      { id: 'medium', label: 'Medium', bpm: '85–105 BPM' },
      { id: 'upbeat', label: 'Upbeat', bpm: '110–130 BPM' }
    ],
    vocals: ['warm female alto', 'bright female soprano', 'deep male baritone',
             'soft male tenor', 'male/female duet', 'spoken-word over music', 'choir'],
    energies: [
      { id: 'intimate', label: 'Intimate / Close' },
      { id: 'gentle', label: 'Warm / Gentle' },
      { id: 'bright', label: 'Bright / Celebratory' },
      { id: 'triumphant', label: 'Triumphant' }
    ],
    instruments: ['fingerpicked guitar', 'strummed guitar', 'piano', 'ukulele', 'strings',
                   'brass', 'synth pads', 'handclaps', 'full band'],
    excludes: ['no drums', 'no strings', 'no electronic', 'no autotune feel', 'no sad-voiced male'],
    memoryKinds: ['moment', 'habit', 'place', 'thing', 'phrase', 'promise', 'quote'],
    formats: [
      { id: 'stream', label: 'Stream on private page', price: 0 },
      { id: 'mp3', label: 'MP3 download', price: 0 },
      { id: 'print', label: 'Printed lyric keepsake', price: 12 }
    ],
    arrangements: [
      { id: 'acoustic', label: 'Acoustic version', price: 0 },
      { id: 'alt_genre', label: 'Alternate genre', price: 9 },
      { id: 'instrumental', label: 'Instrumental', price: 6 },
      { id: 'slower', label: 'Slower tempo', price: 0 },
      { id: 'faster', label: 'Faster tempo', price: 0 }
    ],
    licenses: [
      { id: 'personal', label: 'Personal use', price: 0, note: 'For the recipient, non-commercial.' },
      { id: 'commercial_small', label: 'Commercial use — small business', price: 29, note: 'One business, one song.' },
      { id: 'commercial_broad', label: 'Commercial use — broad', price: 79, note: 'Ads, monetized, unlimited.' }
    ]
  };

  const BASE_PRICE = 29;      // base song, one version, stream
  const VERSION_PRICE = 12;   // per extra version

  // ---------------------------------------------------------------
  // Validation — mirrors the pre-submit rules in questionnaire.md
  // ---------------------------------------------------------------
  function validateStep(n) {
    const errs = [];
    const i = S.intake;

    if (n === 1) {
      if (!i.subject.name.trim()) errs.push('subject.name');
      if (!i.subject.relationship) errs.push('subject.relationship');
      if (i.subject.relationship === 'group' && i.subject.groupMembers.length === 0) {
        errs.push('subject.groupMembers');
      }
      if (['partner', 'spouse', 'parent'].includes(i.subject.relationship) && !i.subject.years) {
        errs.push('subject.years');
      }
    }
    if (n === 2) {
      if (!i.occasion.type) errs.push('occasion.type');
    }
    if (n === 3) {
      if (!i.style.genre) errs.push('style.genre');
      if (!i.style.tempo) errs.push('style.tempo');
      if (!i.style.vocal) errs.push('style.vocal');
      if (!i.style.energy) errs.push('style.energy');
    }
    if (n === 4) {
      if (i.memories.length < 1) errs.push('memories.min1');
    }
    if (n === 5) {
      if (!i.mustInclude.some(m => m.verbatim)) errs.push('mustInclude.verbatim');
    }
    if (n === 6) {
      if (!S.order.license) errs.push('order.license');
      if (S.order.formats.length === 0) errs.push('order.formats');
    }
    return errs;
  }

  // Soft warnings — surfaced, never blocking
  function softWarnings() {
    const w = [];
    const i = S.intake;
    const t = pronunciationTier();

    if (t === 3) {
      w.push({ level: 'warn', text: 'We are guessing how to pronounce the name. We will flag this rendition for a human check before it ships.' });
    } else if (t === 2) {
      w.push({ level: 'info', text: 'Your phonetic hint will be used, but recording the name is more reliable.' });
    }

    const high = i.memories.filter(m => m.weight === 'high').length;
    if (i.memories.length < 3) {
      w.push({ level: 'warn', text: `Only ${i.memories.length} memory so far. Songs with three or more read as specific rather than generic.` });
    }
    if (high < 2 && i.memories.length >= 1) {
      w.push({ level: 'warn', text: 'Fewer than two memories marked high weight. The song may skim the surface.' });
    }

    if (i.occasion.type === 'memorial' && i.style.tempo === 'upbeat') {
      w.push({ level: 'warn', text: 'Upbeat tempo conflicts with a memorial. Consider a slow tempo.' });
    }

    const verbatim = i.mustInclude.filter(m => m.verbatim).length;
    if (verbatim > 6) {
      w.push({ level: 'warn', text: `${verbatim} must-include phrases is a lot for a three-minute song. Consider trimming.` });
    }

    if (S.order.versionCount > 2) {
      w.push({ level: 'info', text: 'Each additional version means another render and another full QC pass.' });
    }
    return w;
  }

  function pronunciationTier() {
    if (S.intake.subject.pronunciationAudio) return 1;
    if (S.intake.subject.pronunciation.trim()) return 2;
    return 3;
  }

  // ---------------------------------------------------------------
  // Pricing
  // ---------------------------------------------------------------
  function priceBreakdown() {
    const lines = [];
    lines.push({ lbl: 'Base song — one version, private page', amt: BASE_PRICE });
    if (S.order.versionCount > 1) {
      lines.push({ lbl: `Additional version${S.order.versionCount > 2 ? 's' : ''} (${S.order.versionCount - 1}×)`, amt: (S.order.versionCount - 1) * VERSION_PRICE });
    }
    S.order.formats.forEach(f => {
      const cfg = CFG.formats.find(x => x.id === f);
      if (cfg && cfg.price > 0) lines.push({ lbl: cfg.label, amt: cfg.price });
    });
    S.order.arrangements.forEach(a => {
      const cfg = CFG.arrangements.find(x => x.id === a);
      if (cfg && cfg.price > 0) lines.push({ lbl: cfg.label, amt: cfg.price });
    });
    if (S.order.license) {
      const cfg = CFG.licenses.find(x => x.id === S.order.license);
      if (cfg && cfg.price > 0) lines.push({ lbl: cfg.label, amt: cfg.price, sub: cfg.note });
    }
    if (S.order.rush) {
      lines.push({ lbl: 'Rush — 24 hour turnaround', amt: 20, sub: 'Standard is 48 hours.' });
    }
    const total = lines.reduce((s, l) => s + l.amt, 0);
    return { lines, total };
  }

  // ---------------------------------------------------------------
  // Mock lyric generation
  // Stands in for: M2.7 returns lyrics + structured caption in one JSON call.
  // ---------------------------------------------------------------
  const MEMORY_PHRASES = {
    place: ['that kitchen in the dark', 'the long road out past the water tower', 'our back steps at noon'],
    moment: ['the Tuesday we got caught in the rain', 'that first night you did the dishes', 'the morning you said wait'],
    habit: ['the way you hum while you burn the toast', 'your midnight fridge raids', 'how you always lose your left shoe'],
    thing: ['that chipped blue mug', 'the old radio on the porch', 'the blanket we never gave back'],
    phrase: ['"well, isn\'t that something"', '"hold on, hold on"', '"that\'s my girl"'],
    promise: ['the promise we made about the house', 'our deal about next summer', 'the vow we made in the car'],
    quote: ['"you\'re going to be fine"', '"come here, look at this"', '"home is wherever you are"']
  };

  function pickPhrase(mem) {
    const pool = MEMORY_PHRASES[mem.kind] || MEMORY_PHRASES.moment;
    const idx = (mem.detail.length + mem.kind.length) % pool.length;
    return pool[idx];
  }

  function titleFor() {
    const name = S.intake.subject.name.trim();
    const occ = S.intake.occasion.type;
    const map = {
      birthday: `Happy Birthday, ${name}`,
      anniversary: `${S.intake.subject.years || 'Twenty-Two'} Years of ${name}`,
      wedding: `The Day ${name} Said Yes`,
      engagement: `For ${name}, and the Ring`,
      graduation: `${name}, Look at You Now`,
      memorial: `Remembering ${name}`,
      retirement: `For ${name}, at Last`,
      thank_you: `For ${name}, and Thank You`,
      new_baby: `Welcome, Little One`,
      no_occasion: `A Song for ${name}`,
      just_because: `Just Because, ${name}`
    };
    return map[occ] || `A Song for ${name}`;
  }

  function generateLyrics() {
    const i = S.intake;
    const name = i.subject.name.trim() || 'You';
    const high = i.memories.filter(m => m.weight === 'high');
    const mid = i.memories.filter(m => m.weight === 'medium');
    const low = i.memories.filter(m => m.weight === 'low');
    const mem = high.concat(mid, low);

    const verses = [];
    const push = (sec, text) => verses.push({ sec, text });

    const o = i.occasion.type;
    const years = i.subject.years;

    // ---- Verse 1: the person ----
    push('Verse 1', `There is a way you take up a room,\n${name}, the way the light comes through.\nNobody else could take this song,\nso I wrote it down for them and you.`);

    // ---- Verse 2: the high-weight memory ----
    if (mem[0]) {
      const p1 = pickPhrase(mem[0]);
      push('Verse 2', `And I remember ${p1},\n${name}, the way the whole room held still.\nWe were ordinary, and that was the point —\nthe kind of thing you only get once.`);
    }

    // ---- Chorus 1 ----
    const chorus = `So sing it loud, ${name}, sing it out,\nlet the whole house hear it now.\nEvery year I'll say it plain:\nI would make this song again.`;
    push('Chorus', chorus);

    // ---- Verse 3: the second memory + occasion bend ----
    if (mem[1]) {
      const p2 = pickPhrase(mem[1]);
      let extra = '';
      if (o === 'anniversary' && years) extra = `\n${years} years, and I'd do it all again.`;
      if (o === 'memorial') extra = `\nAnd I don't say goodbye, I say I'll see you soon.`;
      if (o === 'birthday') extra = `\nAnother trip around, and you're still my favorite part.`;
      if (o === 'thank_you') extra = `\nThank you for the year you carried us.`;
      if (o === 'graduation') extra = `\nThe door's open, and you're ready for it.`;
      push('Verse 3', `There's ${p2},\n${name}, the way you said it and the way you meant it.\nI keep it like a photograph.${extra}`);
    }

    // ---- Bridge ----
    push('Bridge', `If I could press a pause right here,\nI'd hold this moment at this size.\nBut songs keep moving, so I'll leave it loud —\n${name}, this one's yours, and it's not small.`);

    push('Chorus', chorus);

    // ---- Outro ----
    push('Outro', `And when the song is done and the room is still,\njust know that somebody thought of you.\n${name} — this one was made by hand.\nIt was made for you.`);

    // Weave in any verbatim must-include tokens the draft did not naturally contain.
    // In production the model call does this from the prompt's instruction to include
    // every verbatim token exactly; the mock does it here so the coverage gate
    // exercises the same contract instead of failing on a technicality.
    {
      const draft = verses.map(v => v.text).join('\n').toLowerCase();
      const need = i.mustInclude
        .filter(m => m.verbatim && !draft.includes(m.text.toLowerCase()))
        .map(m => m.text);
      if (need.length) {
        const bridge = verses.find(v => v.sec === 'Bridge');
        if (bridge) {
          bridge.text += '\nAnd I\'ll say it plain: ' + need.join(', ') + '.\nThat\'s us, and it\'s still true.';
        }
      }
    }

    // Verbatim coverage check — which must-include tokens appear
    const allText = verses.map(v => v.text).join('\n').toLowerCase();
    const coverage = i.mustInclude.map(m => ({
      text: m.text,
      verbatim: m.verbatim,
      present: m.verbatim ? allText.includes(m.text.toLowerCase()) : null
    }));

    // Auto-seed: subject name must be present
    const namePresent = allText.includes(name.toLowerCase());

    return {
      title: titleFor(),
      verses,
      coverage,
      namePresent,
      caption: {
        genre: i.style.genre,
        tempo: i.style.tempo,
        vocal: i.style.vocal,
        energy: i.style.energy,
        instrumentation: i.style.instrumentation,
        exclude: i.style.exclude,
        pronunciation_hint: i.subject.pronunciation || '(inferred from spelling — flagged for review)',
        pronunciation_tier: pronunciationTier(),
        style_tags: i.style.referenceFeel ? [i.style.referenceFeel] : []
      },
      structure: 'verse-chorus-verse-chorus-bridge-chorus',
      approxDuration: '2:48'
    };
  }

  // ---------------------------------------------------------------
  // API seam — the one place the front-end talks to the backend.
  // Falls back to the local generator when the API is unreachable, so the
  // prototype still works as a static file with no server running.
  // ---------------------------------------------------------------
  const API = (window.SONGGEN_API || '') + '/api';

  async function apiPost(path, body) {
    const res = await fetch(API + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error((data && (data.error || (data.errors && data.errors.join('; ')))) || ('HTTP ' + res.status));
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  // Turn the app's internal intake shape into the API's expected shape.
  function intakePayload() {
    const i = S.intake;
    return {
      subject: {
        name: i.subject.name,
        pronunciation: i.subject.pronunciation,
        aka: i.subject.aka,
        relationship: i.subject.relationship,
        years: i.subject.years,
        pronunciationTier: i.subject.pronunciationTier
      },
      occasion: { type: i.occasion.type, note: i.occasion.note },
      style: {
        genre: i.style.genre, vocal: i.style.vocal, tempo: i.style.tempo,
        energy: i.style.energy, instrumentation: i.style.instrumentation,
        exclude: i.style.exclude
      },
      memories: i.memories.map(m => ({ text: m.text, weight: m.weight })),
      mustInclude: i.mustInclude.map(m => ({ text: m.text, verbatim: m.verbatim })),
      mustAvoid: i.mustAvoid
    };
  }

  // Map the API's preview shape onto the shape this app renders.
  function previewFromApi(data) {
    return {
      title: data.title,
      verses: data.verses,
      coverage: data.coverage,
      namePresent: data.namePresent,
      caption: Object.assign({}, S.preview && S.preview.caption, data.caption),
      structure: data.structure,
      approxDuration: data.approxDuration,
      clarifyingQuestions: data.clarifyingQuestions || [],
      mock: !!data.mock,
      notice: data.notice || ''
    };
  }

  async function composePreview() {
    try {
      const data = await apiPost('/preview', { intake: intakePayload() });
      return previewFromApi(data);
    } catch (err) {
      // API unreachable or rejected — fall back to the local generator and say so.
      const local = generateLyrics();
      local.notice = 'Offline preview (the composition service is not running).';
      local.mock = true;
      return local;
    }
  }

  // ---------------------------------------------------------------
  // Mock QC pipeline — mirrors pipeline/qc.py (six gates)
  // ---------------------------------------------------------------
  const GATES = [
    { id: 'file', name: 'File validity', detail: 'Container decodes, duration within tolerance, sample rate OK' },
    { id: 'clipping', name: 'Clipping', detail: 'True peak below -1.0 dBTP' },
    { id: 'loudness', name: 'Loudness', detail: 'Integrated loudness within -14 LUFS ±1.5' },
    { id: 'structure', name: 'Structure', detail: 'Expected section markers present in expected order' },
    { id: 'coverage', name: 'Lyric coverage', detail: 'Every verbatim must-include token appears in the lyrics' },
    { id: 'pronunciation', name: 'Name pronunciation', detail: 'Forced alignment of the name token against the supplied phonetics' }
  ];

  function runPipeline() {
    const gates = [];
    const p = S.preview;

    gates.push({ id: 'file', state: 'pass', metric: 'MP3 · 44.1 kHz · 2:48' });
    gates.push({ id: 'clipping', state: 'pass', metric: '-1.4 dBTP' });
    gates.push({ id: 'loudness', state: 'pass', metric: '-13.8 LUFS' });

    const missing = p.coverage.filter(c => c.verbatim && !c.present);
    gates.push({
      id: 'structure',
      state: 'pass',
      metric: '6/6 sections · order OK'
    });
    gates.push({
      id: 'coverage',
      state: missing.length === 0 ? 'pass' : 'fail',
      metric: missing.length === 0
        ? `${p.coverage.filter(c => c.verbatim).length}/${p.coverage.filter(c => c.verbatim).length} verbatim tokens present`
        : `missing: ${missing.map(m => m.text).join(', ')}`
    });

    const tier = pronunciationTier();
    if (tier === 1) {
      gates.push({ id: 'pronunciation', state: 'pass', metric: 'forced alignment matched buyer recording · 0.94 confidence' });
    } else if (tier === 2) {
      gates.push({ id: 'pronunciation', state: 'pass', metric: 'forced alignment matched phonetic hint · 0.88 confidence' });
    } else {
      gates.push({ id: 'pronunciation', state: 'warn', metric: 'name not verified — queued for human review before release' });
    }

    return {
      gates,
      renderBackend: 'Suno Pro (hosted API)',
      passes: gates.filter(g => g.state === 'pass').length,
      needsHuman: gates.some(g => g.state === 'warn' || g.state === 'fail')
    };
  }

  // ---------------------------------------------------------------
  // Rendering helpers
  // ---------------------------------------------------------------
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function el(tag, attrs, html) {
    const n = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(k => {
      if (k === 'class') n.className = attrs[k];
      else if (k.startsWith('on') && typeof attrs[k] === 'function') n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    });
    if (html !== undefined) {
      // Allow a DOM node as the third arg — append it instead of stringifying.
      if (html && html.nodeType === 1) n.appendChild(html);
      else n.innerHTML = html;
    }
    return n;
  }

  // Chips and option cards are divs wrapping a hidden input.
  // Clicking the div calls input.click(); the change handler owns the state.
  // (A <label> wrapper double-fires: the browser synthesizes a second click
  // on the inner input, which bubbles back to the label and toggles twice.)
  function chip(label, on, onclick, cls) {
    const c = el('div', { class: 'choice' + (on ? ' is-on' : '') + (cls ? ' ' + cls : ''), role: 'checkbox', tabindex: '0' });
    c.innerHTML = '<input type="checkbox"' + (on ? ' checked' : '') + '><span class="tick">✓</span><span class="choice-label">' + esc(label) + '</span>';
    const inp = $('input', c);
    inp.addEventListener('change', () => {
      c.classList.toggle('is-on', inp.checked);
      onclick(inp.checked);
    });
    c.addEventListener('click', () => inp.click());
    c.addEventListener('keydown', e => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); inp.click(); }
    });
    return c;
  }

  function optCard(title, sub, checked, onchange, group) {
    const l = el('div', { class: 'opt' + (checked ? ' is-on' : ''), role: 'radio', tabindex: '0' });
    l.dataset.group = group || '';
    l.innerHTML = '<input type="radio"' + (group ? ' name="' + esc(group) + '"' : '') + (checked ? ' checked' : '') + '>' +
      '<span class="opt-title">' + esc(title) + '</span>' +
      (sub ? '<span class="opt-sub">' + esc(sub) + '</span>' : '');
    const inp = $('input', l);
    inp.addEventListener('change', () => {
      if (group) {
        $$(`input[name="${group}"]`).forEach(other => {
          if (other !== inp) other.closest('.opt').classList.remove('is-on');
        });
      }
      l.classList.add('is-on');
      onchange(true);
    });
    l.addEventListener('click', () => inp.click());
    l.addEventListener('keydown', e => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); inp.click(); }
    });
    return l;
  }

  // ---------------------------------------------------------------
  // Screens
  // ---------------------------------------------------------------
  const STEP_META = [
    { n: 1, label: 'Who it\'s for', title: 'Who is this song for?', sub: 'The name and how it should be sung. This is the part that makes or breaks the song.' },
    { n: 2, label: 'The occasion', title: 'What\'s the occasion?', sub: 'This sets the tone, the structure, and the words we steer clear of.' },
    { n: 3, label: 'How it sounds', title: 'How should it sound?', sub: 'Genre and feel — never a named artist. We translate the feeling into production direction.' },
    { n: 4, label: 'The memories', title: 'What should we remember?', sub: 'Small things only they would recognize. This is what makes the song specific instead of generic.' },
    { n  : 5, label: 'Must-haves', title: 'What must it include?', sub: 'Exact phrases and details that have to appear in the lyrics, and anything we should avoid.' },
    { n: 6, label: 'Delivery', title: 'How do you want it delivered?', sub: 'Formats, versions, and license. Pricing is shown before you pay anything.' }
  ];

  function renderStepper() {
    const s = $('#sg-stepper');
    if (!s) return;
    s.innerHTML = '';
    STEP_META.forEach(m => {
      const cls = m.n < S.step ? 'is-done' : m.n === S.step ? 'is-active' : '';
      const d = el('div', { class: 'step ' + cls });
      d.innerHTML = '<div class="step-bar"></div><div class="step-dot">' + (m.n < S.step ? '✓' : m.n) + '</div><div class="step-label">' + esc(m.label) + '</div>';
      s.appendChild(d);
    });
  }

  // ---- Step 1 ----
  function renderStep1(root) {
    const sub = S.intake.subject;
    const relOpts = CFG.relationships.map(r =>
      optCard(r.charAt(0).toUpperCase() + r.slice(1), '', sub.relationship === r, () => { sub.relationship = r; save(); render(); }, 'relationship')
    );

    root.innerHTML = '';

    const head = el('div', { class: 'stack-sm mb-24' });
    head.innerHTML = '<h2>' + esc(STEP_META[0].title) + '</h2><p>' + esc(STEP_META[0].sub) + '</p>';
    root.appendChild(head);

    const card = el('div', { class: 'card' });

    // Name
    const f1 = el('div', { class: 'field' });
    f1.innerHTML = '<label class="label" for="sg-name">Full name, as it should be sung</label>';
    const nameIn = el('input', { type: 'text', id: 'sg-name', placeholder: 'Allen' });
    nameIn.value = sub.name;
    nameIn.addEventListener('input', () => { sub.name = nameIn.value; save(); updateStep6Summary(); });
    f1.appendChild(nameIn);
    card.appendChild(f1);

    // Pronunciation
    const f2 = el('div', { class: 'field' });
    f2.innerHTML = '<label class="label" for="sg-pron">How should we say their name? <span class="label-opt">strongly encouraged</span></label>';
    const pronIn = el('input', { type: 'text', id: 'sg-pron', placeholder: 'AL-en, two syllables' });
    pronIn.value = sub.pronunciation;
    pronIn.addEventListener('input', () => { sub.pronunciation = pronIn.value; save(); updateTierBadge(); });
    f2.appendChild(pronIn);
    f2.appendChild(el('div', { class: 'hint' }, 'Give it however it sounds to you — "AL-en", "A-L-I-N", "uh-MEE-kay-luh". We\'ll follow your version, not the spelling.'));
    card.appendChild(f2);

    // Record
    const f3 = el('div', { class: 'field' });
    f3.innerHTML = '<label class="label">Or record it <span class="label-opt">most reliable — this is the ground truth</span></label>';
    const audioBox = el('div', { class: 'audio-box' });
    const tierBadge = el('span', { class: 'pill' });
    function paintTier() {
      const t = pronunciationTier();
      tierBadge.className = 'pill ' + (t === 1 ? 'pill-ok' : t === 2 ? 'pill-warn' : 'pill-err');
      tierBadge.textContent = t === 1 ? 'Tier 1 — recorded' : t === 2 ? 'Tier 2 — typed hint' : 'Tier 3 — guessed from spelling';
    }
    paintTier();
    const recBtn = el('button', { class: 'btn btn-outline', type: 'button' }, '● Record the name');
    const status = el('div', { class: 'hint mt-8' });
    recBtn.addEventListener('click', () => {
      audioBox.classList.add('is-recording');
      recBtn.innerHTML = '<span class="rec-dot"></span>Recording…';
      status.textContent = 'Say the name naturally, the way you would to a friend.';
      const wave = el('div', { class: 'wave' });
      for (let k = 0; k < 34; k++) wave.appendChild(el('span', { style: 'height:' + (6 + Math.random() * 26) + 'px' }));
      audioBox.appendChild(wave);
      setTimeout(() => {
        audioBox.classList.remove('is-recording');
        recBtn.textContent = '● Re-record';
        status.textContent = 'Captured 3.2s — we\'ll generate the pronunciation from your recording.';
        sub.pronunciationAudio = { duration: 3.2, tier: 1 };
        paintTier();
        save();
      }, 2600);
    });
    audioBox.appendChild(recBtn);
    audioBox.appendChild(status);
    f3.appendChild(audioBox);
    card.appendChild(f3);

    // Relationship
    const f4 = el('div', { class: 'field' });
    f4.innerHTML = '<label class="label">Relationship</label>';
    const rg = el('div', { class: 'opt-grid' });
    relOpts.forEach(o => rg.appendChild(o));
    f4.appendChild(rg);
    card.appendChild(f4);

    // Group members
    const f6 = el('div', { class: 'field hidden' });
    f6.id = 'sg-group-field';
    f6.innerHTML = '<label class="label">Group members <span class="label-opt">each name needs its own pronunciation</span></label>';
    const gmList = el('div');
    function paintGroup() {
      gmList.innerHTML = '';
      sub.groupMembers.forEach((m, idx) => {
        const row = el('div', { class: 'mem-row' });
        const inp = el('input', { type: 'text', placeholder: 'Name' });
        inp.value = m.name;
        inp.addEventListener('input', () => { m.name = inp.value; save(); });
        const pin = el('input', { type: 'text', placeholder: 'Pronunciation (optional)' });
        pin.value = m.pronunciation || '';
        pin.addEventListener('input', () => { m.pronunciation = pin.value; save(); });
        const rm = el('button', { class: 'mem-remove', type: 'button', title: 'Remove' }, '×');
        rm.addEventListener('click', () => { sub.groupMembers.splice(idx, 1); save(); paintGroup(); });
        row.appendChild(inp);
        row.appendChild(pin);
        row.appendChild(rm);
        gmList.appendChild(row);
      });
      const add = el('button', { class: 'btn btn-outline btn-sm', type: 'button' }, '+ Add member');
      add.addEventListener('click', () => { sub.groupMembers.push({ name: '', pronunciation: '' }); save(); paintGroup(); });
      gmList.appendChild(add);
    }
    paintGroup();
    f6.appendChild(gmList);
    card.appendChild(f6);

    // Years — placed after the group block so field order reads: name, pronunciation,
    // record, relationship, years, group members.
    const f5 = el('div', { class: 'field hidden' });
    f5.id = 'sg-years-field';
    f5.innerHTML = '<label class="label" for="sg-years">How long?</label>';
    const yearsIn = el('input', { type: 'number', id: 'sg-years', placeholder: '22', min: '1' });
    yearsIn.value = sub.years;
    yearsIn.addEventListener('input', () => { sub.years = yearsIn.value; save(); });
    f5.appendChild(yearsIn);
    f5.appendChild(el('div', { class: 'hint' }, 'We can say it out loud in the song — "twenty-two years today".'));
    card.appendChild(f5);

    // Relationship drives which conditional fields show. The opt handler re-renders
    // the whole step, so this repaint runs fresh on every render.
    f5.classList.toggle('hidden', !['partner', 'spouse', 'parent'].includes(sub.relationship));
    f6.classList.toggle('hidden', sub.relationship !== 'group');

    root.appendChild(card);
  }

  // ---- Step 2 ----
  function renderStep2(root) {
    const occ = S.intake.occasion;
    root.innerHTML = '';
    root.appendChild(el('div', { class: 'stack-sm mb-24' },
      '<h2>' + esc(STEP_META[1].title) + '</h2><p>' + esc(STEP_META[1].sub) + '</p>'));

    const grid = el('div', { class: 'opt-grid' });
    CFG.occasions.forEach(o => {
      grid.appendChild(optCard(o.label, '', occ.type === o.id, () => {
        occ.type = o.id; save(); paintBend(); render();
      }, 'occasion'));
    });
    root.appendChild(el('div', { class: 'card' }, grid));

    // Date
    const dCard = el('div', { class: 'card mt-16' });
    const df = el('div', { class: 'field' });
    df.innerHTML = '<label class="label" for="sg-occ-date">Exact date <span class="label-opt">optional — lets us say "twenty-two years today"</span></label>';
    const dateIn = el('input', { type: 'date', id: 'sg-occ-date' });
    dateIn.value = occ.date;
    dateIn.addEventListener('input', () => { occ.date = dateIn.value; save(); });
    df.appendChild(dateIn);
    dCard.appendChild(df);

    const rf = el('div', { class: 'field' });
    rf.innerHTML = '<label class="label">Should the song mention you?</label>';
    const rg = el('div', { class: 'choices' });
    rg.appendChild(chip('Yes, name me in it', occ.recipientIsSender, v => { occ.recipientIsSender = v; save(); }));
    rg.appendChild(chip('No, keep it anonymous', !occ.recipientIsSender, v => { occ.recipientIsSender = !v; save(); }));
    rf.appendChild(rg);
    dCard.appendChild(rf);
    root.appendChild(dCard);

    function paintBend() {
      const memo = occ.type === 'memorial';
      const note = el('div', { class: 'notice ' + (memo ? 'notice-warn' : 'notice-info') + ' mt-16' });
      note.innerHTML = memo
        ? '<span class="notice-icon">◆</span><span><strong>Memorial direction.</strong> We shift to a gentle tempo, avoid grief-trigger language, and keep the tone warm without clichés like "forever and always".</span>'
        : '<span class="notice-icon">◆</span><span>Occasion sets the template, the banned-phrase set, and how the title is written. You can change it later — revisions are unlimited.</span>';
      const old = $('#sg-bend');
      if (old) old.remove();
      note.id = 'sg-bend';
      root.appendChild(note);
    }
    paintBend();
  }

  // ---- Step 3 ----
  function renderStep3(root) {
    const st = S.intake.style;
    root.innerHTML = '';
    root.appendChild(el('div', { class: 'stack-sm mb-24' },
      '<h2>' + esc(STEP_META[2].title) + '</h2><p>' + esc(STEP_META[2].sub) + '</p>'));

    const card = el('div', { class: 'card' });

    function selectRow(label, options, current, onpick, hint, group) {
      const f = el('div', { class: 'field' });
      f.innerHTML = '<label class="label">' + esc(label) + '</label>';
      const g = el('div', { class: 'opt-grid' });
      options.forEach(o => {
        const id = typeof o === 'string' ? o : o.id;
        const txt = typeof o === 'string' ? o : o.label;
        const sub = typeof o === 'string' ? '' : (o.bpm || '');
        g.appendChild(optCard(txt, sub, current === id, () => { onpick(id); save(); render(); }, group));
      });
      f.appendChild(g);
      if (hint) f.appendChild(el('div', { class: 'hint' }, hint));
      card.appendChild(f);
    }

    selectRow('Genre', CFG.genres, st.genre, v => st.genre = v, null, 'genre');
    selectRow('Tempo', CFG.tempos, st.tempo, v => st.tempo = v, null, 'tempo');
    selectRow('Vocal', CFG.vocals, st.vocal, v => st.vocal = v, null, 'vocal');
    selectRow('Energy', CFG.energies, st.energy, v => st.energy = v, null, 'energy');

    // Instrumentation
    const fIns = el('div', { class: 'field' });
    fIns.innerHTML = '<label class="label">Instrumentation</label>';
    const ic = el('div', { class: 'choices' });
    CFG.instruments.forEach(i => ic.appendChild(chip(i, st.instrumentation.includes(i), on => {
      const idx = st.instrumentation.indexOf(i);
      if (on && idx === -1) st.instrumentation.push(i);
      if (!on && idx > -1) st.instrumentation.splice(idx, 1);
      save();
    })));
    fIns.appendChild(ic);
    card.appendChild(fIns);

    // Exclude
    const fEx = el('div', { class: 'field' });
    fEx.innerHTML = '<label class="label">Avoid</label>';
    const ec = el('div', { class: 'choices' });
    CFG.excludes.forEach(x => ec.appendChild(chip(x, st.exclude.includes(x), on => {
      const idx = st.exclude.indexOf(x);
      if (on && idx === -1) st.exclude.push(x);
      if (!on && idx > -1) st.exclude.splice(idx, 1);
      save();
    })));
    fEx.appendChild(ec);
    card.appendChild(fEx);

    // Reference feel
    const fRef = el('div', { class: 'field' });
    fRef.innerHTML = '<label class="label" for="sg-ref">Reference feeling <span class="label-opt">optional</span></label>';
    const refIn = el('input', { type: 'text', id: 'sg-ref', placeholder: 'driving with the windows down' });
    refIn.value = st.referenceFeel;
    refIn.addEventListener('input', () => { st.referenceFeel = refIn.value; save(); });
    fRef.appendChild(refIn);
    fRef.appendChild(el('div', { class: 'hint' }, 'We translate this into production direction. We never imitate a specific artist.'));
    card.appendChild(fRef);

    root.appendChild(card);
  }

  // ---- Step 4 ----
  function renderStep4(root) {
    const mem = S.intake.memories;
    root.innerHTML = '';
    root.appendChild(el('div', { class: 'stack-sm mb-24' },
      '<h2>' + esc(STEP_META[3].title) + '</h2><p>' + esc(STEP_META[3].sub) + '</p>'));

    // Examples
    const ex = el('div', { class: 'card card-tight mb-16' });
    ex.innerHTML = '<div class="card-hint mb-8">Good ones look like this:</div>' +
      '<div class="stack-sm tiny text-mid">' +
      '<div>"The kitchen on a Tuesday in March, pancakes at 6am"</div>' +
      '<div>"How she always says \'well, isn\'t that something\'"</div>' +
      '<div>"The blue toolbox in the garage"</div>' +
      '<div>"The song we played in the car every summer"</div>' +
      '</div>';
    root.appendChild(ex);

    const card = el('div', { class: 'card' });
    const list = el('div');
    card.appendChild(list);

    function paint() {
      list.innerHTML = '';
      mem.forEach((m, idx) => {
        const row = el('div', { class: 'mem-row' });
        const ta = el('textarea', { placeholder: 'A small thing only they would recognize…' });
        ta.value = m.detail;
        ta.addEventListener('input', () => { m.detail = ta.value; save(); updateCounter(); });
        row.appendChild(ta);

        const meta = el('div', { class: 'mem-row-meta' });
        const kindSel = el('select');
        kindSel.innerHTML = '<option value="">kind…</option>' + CFG.memoryKinds.map(k =>
          '<option value="' + k + '"' + (m.kind === k ? ' selected' : '') + '>' + k + '</option>').join('');
        kindSel.addEventListener('change', () => { m.kind = kindSel.value; save(); });
        meta.appendChild(kindSel);

        const wp = el('div', { class: 'weight-pick' });
        ['high', 'medium', 'low'].forEach(w => {
          const b = el('button', { class: 'wbtn w-' + w + (m.weight === w ? ' is-on' : ''), type: 'button' }, w);
          b.addEventListener('click', () => { m.weight = w; save(); paint(); updateCounter(); });
          wp.appendChild(b);
        });
        meta.appendChild(wp);

        const rm = el('button', { class: 'mem-remove', type: 'button', title: 'Remove' }, '×');
        rm.addEventListener('click', () => { mem.splice(idx, 1); save(); paint(); updateCounter(); });
        meta.appendChild(rm);

        row.appendChild(meta);
        list.appendChild(row);
      });

      const add = el('button', { class: 'btn btn-outline', type: 'button' }, '+ Add a memory');
      add.addEventListener('click', () => { mem.push({ detail: '', kind: '', weight: 'medium' }); save(); paint(); updateCounter(); });
      list.appendChild(add);

      const counter = el('div', { class: 'notice mt-16' });
      counter.id = 'sg-mem-counter';
      list.appendChild(counter);
      updateCounter();
    }

    function updateCounter() {
      const c = list.querySelector('#sg-mem-counter');
      if (!c) return;
      const high = mem.filter(m => m.weight === 'high').length;
      const filled = mem.filter(m => m.detail.trim()).length;
      const ok = filled >= 3 && high >= 2;
      c.className = 'notice mt-16 ' + (ok ? 'notice-ok' : 'notice-warn');
      c.innerHTML = '<span class="notice-icon">' + (ok ? '✓' : '◆') + '</span><span>' +
        (ok
          ? 'Good — ' + filled + ' memories, ' + high + ' marked high weight. This will read as specific.'
          : filled + ' of 3 memories, ' + high + ' of 2 high-weight. Below that the song risks reading generic — you can still continue, but adding one more helps.') +
        '</span>';
    }

    paint();
    root.appendChild(card);
  }

  // ---- Step 5 ----
  function renderStep5(root) {
    const mi = S.intake.mustInclude;
    const ma = S.intake.mustAvoid;
    root.innerHTML = '';
    root.appendChild(el('div', { class: 'stack-sm mb-24' },
      '<h2>' + esc(STEP_META[4].title) + '</h2><p>' + esc(STEP_META[4].sub) + '</p>'));

    const card = el('div', { class: 'card' });

    // Must include
    const f1 = el('div', { class: 'field' });
    f1.innerHTML = '<label class="label">Must include <span class="label-opt">exact phrases, names, dates, places</span></label>';

    const chipWrap = el('div', { class: 'stack-sm' });
    const input = el('input', { type: 'text', placeholder: 'Type a phrase and press Enter…' });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const v = input.value.trim();
        if (!v) return;
        mi.push({ text: v, verbatim: true });
        input.value = '';
        save(); paintChips();
      }
    });
    f1.appendChild(input);
    f1.appendChild(el('div', { class: 'hint' }, 'Press Enter to add. Tick <strong>verbatim</strong> to require the exact string in the lyrics — those become hard QC gates.'));

    const chipBox = el('div', { class: 'stack-sm' });
    f1.appendChild(chipBox);

    function paintChips() {
      chipBox.innerHTML = '';
      if (mi.length === 0) {
        chipBox.appendChild(el('div', { class: 'hint' }, 'Nothing added yet. A name and one phrase is usually enough to start.'));
      }
      mi.forEach((m, idx) => {
        const row = el('div', { class: 'chip-row' + (m.verbatim ? ' is-verbatim' : '') });
        const verb = el('label', { class: 'chip-verb' });
        verb.innerHTML = '<input type="checkbox"' + (m.verbatim ? ' checked' : '') + '>verbatim';
        $('input', verb).addEventListener('change', e => { m.verbatim = e.target.checked; save(); paintChips(); });
        const x = el('button', { class: 'chip-x', type: 'button' }, '×');
        x.addEventListener('click', () => { mi.splice(idx, 1); save(); paintChips(); });
        row.appendChild(el('span', { class: 'chip-text' }, esc(m.text)));
        row.appendChild(verb);
        row.appendChild(x);
        chipBox.appendChild(row);
      });
      const seeded = mi.find(m => m.text.toLowerCase() === S.intake.subject.name.trim().toLowerCase());
      if (!seeded && S.intake.subject.name.trim()) {
        const add = el('button', { class: 'btn btn-outline btn-sm', type: 'button' }, '+ Add "' + S.intake.subject.name + '"');
        add.addEventListener('click', () => { mi.push({ text: S.intake.subject.name.trim(), verbatim: true }); save(); paintChips(); });
        chipBox.appendChild(add);
      }
    }
    paintChips();
    card.appendChild(f1);

    // Must avoid
    const f2 = el('div', { class: 'field' });
    f2.innerHTML = '<label class="label">Must avoid <span class="label-opt">we never surface these in the lyrics</span></label>';
    const avoidInput = el('input', { type: 'text', placeholder: 'Type something to avoid and press Enter…' });
    avoidInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const v = avoidInput.value.trim();
        if (!v) return;
        ma.push(v);
        avoidInput.value = '';
        save(); paintAvoid();
      }
    });
    f2.appendChild(avoidInput);
    const avoidBox = el('div', { class: 'wrap-flex mt-8' });
    f2.appendChild(avoidBox);
    function paintAvoid() {
      avoidBox.innerHTML = '';
      ma.forEach((v, idx) => {
        const c = el('span', { class: 'pill pill-red' }, esc(v) + ' ');
        const x = el('button', { class: 'chip-x', type: 'button' }, '×');
        x.addEventListener('click', () => { ma.splice(idx, 1); save(); paintAvoid(); });
        c.appendChild(x);
        avoidBox.appendChild(c);
      });
    }
    paintAvoid();
    card.appendChild(f2);

    root.appendChild(card);
  }

  // ---- Step 6 ----
  function renderStep6(root) {
    const o = S.order;
    root.innerHTML = '';
    root.appendChild(el('div', { class: 'stack-sm mb-24' },
      '<h2>' + esc(STEP_META[5].title) + '</h2><p>' + esc(STEP_META[5].sub) + '</p>'));

    const card = el('div', { class: 'card' });

    // Formats
    const f1 = el('div', { class: 'field' });
    f1.innerHTML = '<label class="label">Delivery format</label>';
    const fc = el('div', { class: 'choices' });
    CFG.formats.forEach(f => fc.appendChild(chip(f.label + (f.price ? ' ($' + f.price + ')' : ''),
      o.formats.includes(f.id), on => {
        const i = o.formats.indexOf(f.id);
        if (on && i === -1) o.formats.push(f.id);
        if (!on && i > -1) o.formats.splice(i, 1);
        save(); updatePrice();
      })));
    f1.appendChild(fc);
    card.appendChild(f1);

    // Versions
    const f2 = el('div', { class: 'field' });
    f2.innerHTML = '<label class="label">How many versions?</label>';
    const vc = el('div', { class: 'choices' });
    [1, 2, 3].forEach(v => vc.appendChild(chip(
      v + (v > 1 ? ' versions (+$' + (v - 1) * VERSION_PRICE + ')' : ' version'),
      o.versionCount === v, () => { o.versionCount = v; save(); render(); updatePrice(); })));
    f2.appendChild(vc);
    card.appendChild(f2);

    // Arrangements
    const f3 = el('div', { class: 'field' });
    f3.innerHTML = '<label class="label">Arrangements</label>';
    const ac = el('div', { class: 'choices' });
    CFG.arrangements.forEach(a => ac.appendChild(chip(a.label + (a.price ? ' (+$' + a.price + ')' : ''),
      o.arrangements.includes(a.id), on => {
        const i = o.arrangements.indexOf(a.id);
        if (on && i === -1) o.arrangements.push(a.id);
        if (!on && i > -1) o.arrangements.splice(i, 1);
        save(); updatePrice();
      })));
    f3.appendChild(ac);
    card.appendChild(f3);

    // License
    const f4 = el('div', { class: 'field' });
    f4.innerHTML = '<label class="label">License</label>';
    const lg = el('div', { class: 'opt-grid' });
    CFG.licenses.forEach(l => lg.appendChild(optCard(l.label, l.note + (l.price ? ' (+$' + l.price + ')' : ''),
      o.license === l.id, () => { o.license = l.id; save(); updatePrice(); }, 'license')));
    f4.appendChild(lg);
    card.appendChild(f4);

    // Rush
    const f5 = el('div', { class: 'field' });
    f5.innerHTML = '<label class="label">Turnaround</label>';
    const rc = el('div', { class: 'choices' });
    rc.appendChild(chip('Standard — 48 hours', !o.rush, () => { o.rush = false; save(); updatePrice(); }));
    rc.appendChild(chip('Rush — 24 hours (+$20)', o.rush, () => { o.rush = true; save(); updatePrice(); }));
    f5.appendChild(rc);
    card.appendChild(f5);

    // Recipient email
    const f6 = el('div', { class: 'field' });
    f6.innerHTML = '<label class="label" for="sg-recipient">Send the reveal link straight to them? <span class="label-opt">optional — for gifts</span></label>';
    const emIn = el('input', { type: 'email', id: 'sg-recipient', placeholder: 'their@email.com' });
    emIn.value = o.recipientEmail;
    emIn.addEventListener('input', () => { o.recipientEmail = emIn.value; save(); });
    f6.appendChild(emIn);
    f6.appendChild(el('div', { class: 'hint' }, 'If set, we email the private page to the recipient instead of you. The link only works for them.'));
    card.appendChild(f6);

    root.appendChild(card);
  }

  // ---- Preview ----
  function renderPreview(root) {
    const p = S.preview;
    root.innerHTML = '';
    root.appendChild(el('div', { class: 'stack-sm mb-24' },
      '<h2>Your lyrics, before we render</h2><p>Read these. If something is wrong, edit the memories or must-includes and regenerate. This is free and costs us nothing but the text call.</p>'));

    const head = el('div', { class: 'flex-between mb-16' });
    head.innerHTML = '<div><div class="card-hint">Working title</div><h3>' + esc(p.title) + '</h3></div>' +
      '<div class="wrap-flex">' +
      '<span class="pill pill-accent">' + esc(p.approxDuration) + '</span>' +
      '<span class="pill">' + esc(p.structure) + '</span>' +
      '</div>';
    root.appendChild(head);

    // Lyric sheet with verbatim highlighting
    const sheet = el('div', { class: 'lyric-sheet' });
    let html = '';
    p.verses.forEach(v => {
      html += '<span class="sec">' + esc(v.sec) + '</span>';
      let text = esc(v.text);
      S.intake.mustInclude.filter(m => m.verbatim).forEach(m => {
        const safe = esc(m.text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        text = text.replace(new RegExp('(' + safe + ')', 'gi'), function (mm, g1) {
          return '<mark>' + g1 + '</mark>';
        });
      });
      html += text + '\n\n';
    });
    sheet.innerHTML = html;
    root.appendChild(sheet);

    // Coverage report
    const cov = el('div', { class: 'card mt-16' });
    const missing = p.coverage.filter(c => c.verbatim && !c.present);
    cov.innerHTML = '<div class="card-head"><div><h3>Coverage check</h3><p>Hard requirement — the QC gate fails the render if a verbatim token is missing.</p></div>' +
      '<span class="pill ' + (missing.length ? 'pill-err' : 'pill-ok') + '">' +
      (missing.length ? missing.length + ' missing' : 'All present') + '</span></div>';
    const list = el('div', { class: 'stack-sm' });
    p.coverage.forEach(c => {
      const row = el('div', { class: 'flex-between' });
      const left = el('div', { class: 'flex-center' });
      left.innerHTML = '<span class="mono">"' + esc(c.text) + '"</span>' +
        (c.verbatim ? '' : ' <span class="pill">reference only</span>');
      const right = el('span', { class: 'pill ' + (c.verbatim ? (c.present ? 'pill-ok' : 'pill-err') : '') },
        c.verbatim ? (c.present ? '✓ present' : '✗ missing') : '—');
      row.appendChild(left);
      row.appendChild(right);
      list.appendChild(row);
    });
    cov.appendChild(list);
    root.appendChild(cov);

    // Caption / production direction
    const cap = el('div', { class: 'card mt-16' });
    cap.innerHTML = '<div class="card-head"><div><h3>Production direction</h3><p>What we will send to the renderer. One model call produces both this and the lyrics.</p></div></div>';
    const dl = el('dl', { class: 'spec' });
    const c = p.caption;
    const rows = [
      ['Genre', c.genre], ['Tempo', c.tempo], ['Vocal', c.vocal], ['Energy', c.energy],
      ['Instrumentation', c.instrumentation.join(', ') || '—'],
      ['Avoid', c.exclude.join(', ') || '—'],
      ['Pronunciation', c.pronunciation_hint + '  (tier ' + c.pronunciation_tier + ')'],
      ['Structure', p.structure]
    ];
    rows.forEach(r => {
      dl.appendChild(el('dt', {}, esc(r[0])));
      dl.appendChild(el('dd', {}, esc(r[1])));
    });
    cap.appendChild(dl);
    root.appendChild(cap);

    // Actions
    const act = el('div', { class: 'flex-between mt-24' });
    const back = el('button', { class: 'btn btn-outline', type: 'button' }, '← Edit my answers');
    back.addEventListener('click', () => { S.screen = 'intake'; save(); render(); });
    const regen = el('button', { class: 'btn btn-ghost', type: 'button' }, 'Regenerate lyrics');
    regen.addEventListener('click', async () => {
      regen.disabled = true;
      regen.textContent = 'Rewriting…';
      S.preview = await composePreview();
      save(); render();
    });
    const go = el('button', { class: 'btn btn-accent btn-lg', type: 'button' }, 'Approve & continue →');
    go.addEventListener('click', () => { S.screen = 'checkout'; save(); render(); });
    act.appendChild(back);
    act.appendChild(regen);
    act.appendChild(go);
    root.appendChild(act);
  }

  // ---- Checkout ----
  function renderCheckout(root) {
    root.innerHTML = '';
    root.appendChild(el('div', { class: 'stack-sm mb-24' },
      '<h2>What you get</h2><p>Everything below is included. Nothing is charged until the last step.</p>'));

    const grid = el('div', { class: 'grid-2' });
    grid.style.alignItems = 'start';

    const left = el('div', { class: 'stack' });
    const priceCard = el('div', { class: 'card' });
    priceCard.innerHTML = '<div class="card-head"><div><h3>Order</h3><p>' + esc(S.preview.title) + '</p></div></div>';
    const pl = el('div');
    priceCard.appendChild(pl);
    left.appendChild(priceCard);

    const guarantee = el('div', { class: 'card' });
    guarantee.innerHTML = '<div class="card-head"><div><h3>Our guarantee</h3></div></div>' +
      '<div class="stack-sm">' +
      '<div class="flex-center"><span class="text-ok">✓</span><span><strong>Name pronunciation guaranteed.</strong> If we sing the name wrong, we re-render free, every time.</span></div>' +
      '<div class="flex-center"><span class="text-ok">✓</span><span><strong>Unlimited revisions.</strong> Lyrics and arrangement, for 30 days.</span></div>' +
      '<div class="flex-center"><span class="text-ok">✓</span><span><strong>Six QC gates before delivery.</strong> Lyrics, structure, loudness, and pronunciation all checked by a human.</span></div>' +
      '<div class="flex-center"><span class="text-ok">✓</span><span><strong>Your link is private.</strong> Not indexed, not shareable beyond the people you give it to.</span></div>' +
      '</div>';
    left.appendChild(guarantee);
    grid.appendChild(left);

    const right = el('div', { class: 'card' });
    right.innerHTML = '<div class="card-head"><div><h3>Delivery</h3><p>Where the song goes when it\'s done.</p></div></div>';

    const dl = el('dl', { class: 'spec' });
    const i = S.intake;
    const rows = [
      ['For', i.subject.name + ' — ' + (i.subject.relationship || '')],
      ['Occasion', (CFG.occasions.find(o => o.id === i.occasion.type) || {}).label || '—'],
      ['Style', i.style.genre + ' · ' + i.style.tempo + ' · ' + i.style.vocal],
      ['Versions', S.order.versionCount + ' × ' + S.order.formats.join(', ')],
      ['Turnaround', S.order.rush ? '24 hours (rush)' : '48 hours'],
      ['Delivered', S.order.recipientEmail ? 'Direct to ' + S.order.recipientEmail : 'Private page (your link)']
    ];
    rows.forEach(r => {
      dl.appendChild(el('dt', {}, esc(r[0])));
      dl.appendChild(el('dd', {}, esc(r[1])));
    });
    right.appendChild(dl);

    const pay = el('div', { class: 'divider' });
    right.appendChild(pay);

    const payNote = el('div', { class: 'notice notice-info mb-16' });
    payNote.innerHTML = '<span class="notice-icon">◆</span><span>Prototype — no payment is collected. In production this is a Stripe Checkout session tied to a separate entity.</span>';
    right.appendChild(payNote);

    const payBtn = el('button', { class: 'btn btn-accent btn-lg btn-block', type: 'button' },
      'Pay $' + priceBreakdown().total + ' and start production');
    payBtn.addEventListener('click', () => {
      S.screen = 'production';
      S.production = { stage: 0, gates: null, started: Date.now() };
      save();
      render();
      runProduction();
    });
    right.appendChild(payBtn);
    grid.appendChild(right);
    root.appendChild(grid);

    function updatePrice() {
      const b = priceBreakdown();
      pl.innerHTML = '';
      b.lines.forEach(l => {
        const row = el('div', { class: 'price-line' });
        row.innerHTML = '<span class="lbl">' + esc(l.lbl) + (l.sub ? '<small>' + esc(l.sub) + '</small>' : '') + '</span>' +
          '<span class="amt">$' + l.amt.toFixed(2) + '</span>';
        pl.appendChild(row);
      });
      const tot = el('div', { class: 'price-total' });
      tot.innerHTML = '<span class="lbl">Total</span><span class="amt">$' + b.total.toFixed(2) + '</span>';
      pl.appendChild(tot);
      pl.appendChild(el('div', { class: 'anchor-note' },
        '<span>◆</span><span>Most gift songs sell for $29–$39. Ours include a human pronunciation check and unlimited revisions.</span>'));
      payBtn.textContent = 'Pay $' + b.total.toFixed(2) + ' and start production';
    }
    updatePrice();
  }

  // ---- Production ----
  function renderProduction(root) {
    const p = S.production;
    root.innerHTML = '';
    root.appendChild(el('div', { class: 'stack-sm mb-24' },
      '<h2>Making your song</h2><p>Six checks run before anything is released. You can leave this page — we\'ll email you when it\'s ready.</p>'));

    const meter = el('div', { class: 'mb-24' });
    meter.innerHTML = '<div class="flex-between mb-8"><span class="card-hint">Overall progress</span><span class="pill pill-accent" id="sg-prog-pill">Working</span></div>' +
      '<div class="meter"><div class="meter-fill" id="sg-meter" style="width:0%"></div></div>';
    root.appendChild(meter);

    const grid = el('div', { class: 'grid-2' });
    grid.style.alignItems = 'start';

    // Pipeline timeline
    const tlCard = el('div', { class: 'card' });
    tlCard.innerHTML = '<div class="card-head"><div><h3>Pipeline</h3><p>What is happening right now.</p></div></div>';
    const stages = [
      { id: 'intake', name: 'Intake locked', meta: 'Questionnaire complete, normalized to intake.json' },
      { id: 'lyrics', name: 'Lyrics + caption', meta: 'One model call returns both (M2.7)' },
      { id: 'render', name: 'Render', meta: 'Suno Pro — ' + (S.order.versionCount > 1 ? S.order.versionCount + ' versions' : '1 version') },
      { id: 'qc', name: 'QC gates', meta: 'Six automated gates' },
      { id: 'human', name: 'Human spot-check', meta: 'Name pronunciation confirmed by ear' },
      { id: 'deliver', name: 'Delivery', meta: 'Private page + MP3' }
    ];
    const pipe = el('div', { class: 'pipeline' });
    stages.forEach((s, idx) => {
      const cls = idx < p.stage ? 'done' : idx === p.stage ? 'active' : 'wait';
      const d = el('div', { class: 'pl-stage ' + cls });
      d.innerHTML = '<div class="pl-dot">' + (idx < p.stage ? '✓' : idx + 1) + '</div>' +
        '<div class="pl-name">' + esc(s.name) + '</div>' +
        '<div class="pl-meta">' + esc(s.meta) + '</div>' +
        '<div class="pl-time">' + (idx < p.stage ? 'done' : idx === p.stage ? 'running…' : 'queued') + '</div>';
      pipe.appendChild(d);
    });
    tlCard.appendChild(pipe);
    grid.appendChild(tlCard);

    // QC gates
    const qcCard = el('div', { class: 'card' });
    qcCard.innerHTML = '<div class="card-head"><div><h3>Quality gates</h3><p>Six gates. A failure sends the render back — it never reaches you.</p></div></div>';
    const gwrap = el('div', { id: 'sg-gates' });
    qcCard.appendChild(gwrap);
    grid.appendChild(qcCard);

    root.appendChild(grid);

    // Render settings summary
    const rs = el('div', { class: 'card mt-16' });
    rs.innerHTML = '<div class="card-head"><div><h3>Render settings</h3><p>Exactly what was sent to the renderer.</p></div></div>';
    const dl = el('dl', { class: 'spec' });
    const c = S.preview.caption;
    [['Backend', p.renderBackend || 'Suno Pro (hosted API)'],
     ['Genre', c.genre], ['Tempo', c.tempo], ['Vocal', c.vocal], ['Energy', c.energy],
     ['Instruments', c.instrumentation.join(', ') || '—'],
     ['Avoid', c.exclude.join(', ') || '—'],
     ['Pronunciation', c.pronunciation_hint],
     ['Structure', S.preview.structure]
    ].forEach(r => { dl.appendChild(el('dt', {}, esc(r[0]))); dl.appendChild(el('dd', {}, esc(r[1]))); });
    rs.appendChild(dl);
    root.appendChild(rs);

    // If pipeline already done, show delivery CTA
    if (p.gates) {
      const done = el('div', { class: 'card mt-16' });
      const needsHuman = p.needsHuman;
      done.innerHTML = '<div class="notice ' + (needsHuman ? 'notice-warn' : 'notice-ok') + ' mb-16">' +
        '<span class="notice-icon">' + (needsHuman ? '◆' : '✓') + '</span><span>' +
        (needsHuman
          ? '<strong>Passed with a flag.</strong> The name pronunciation could not be machine-verified, so a human listened before release. That is the gate working as designed.'
          : '<strong>All six gates passed.</strong> The render is ready.') +
        '</span></div>';
      const btn = el('button', { class: 'btn btn-accent btn-lg', type: 'button' }, 'Open the private page →');
      btn.addEventListener('click', () => { S.screen = 'delivery'; save(); render(); });
      done.appendChild(btn);
      root.appendChild(done);
    }
  }

  function runProduction() {
    const p = S.production;
    const total = 6;
    let stage = 0;

    function paintGates() {
      const w = $('#sg-gates');
      if (!w) return;
      w.innerHTML = '';
      const gates = p.gates || GATES.map(g => ({ id: g.id, name: g.name, detail: g.detail, state: 'run', metric: 'running…' }));
      gates.forEach(g => {
        const row = el('div', { class: 'gate ' + g.state });
        const icon = g.state === 'pass' ? '✓' : g.state === 'fail' ? '✕' : g.state === 'warn' ? '!' : '·';
        row.innerHTML = '<div class="gate-icon">' + icon + '</div>' +
          '<div class="gate-body"><div class="gate-name">' + esc(g.name) + '</div>' +
          '<div class="gate-detail">' + esc(g.detail) + '</div>' +
          '<div class="gate-metric">' + esc(g.metric || '') + '</div></div>';
        w.appendChild(row);
      });
    }

    function paintProgress() {
      const m = $('#sg-meter');
      if (m) m.style.width = Math.round((stage / total) * 100) + '%';
      const pill = $('#sg-prog-pill');
      if (pill) {
        if (stage >= total) { pill.textContent = 'Ready'; pill.className = 'pill pill-ok'; }
        else { pill.textContent = 'Working'; pill.className = 'pill pill-accent'; }
      }
      // timeline
      const stages = $$('.pl-stage');
      stages.forEach((s, idx) => {
        s.className = 'pl-stage ' + (idx < stage ? 'done' : idx === stage ? 'active' : 'wait');
        $('.pl-time', s).textContent = idx < stage ? 'done' : idx === stage ? 'running…' : 'queued';
        $('.pl-dot', s).textContent = idx < stage ? '✓' : idx + 1;
      });
    }

    paintGates();
    paintProgress();

    const timer = setInterval(() => {
      stage++;
      paintProgress();
      if (stage >= total) {
        clearInterval(timer);
        p.gates = runPipeline();
        p.renderBackend = 'Suno Pro (hosted API)';
        p.needsHuman = p.gates.needsHuman;
        save();
        paintGates();
        render();
      }
    }, 700);
  }

  // ---- Delivery ----
  function renderDelivery(root) {
    root.innerHTML = '';
    root.appendChild(el('div', { class: 'stack-sm mb-24 center' },
      '<h2>A song made for one person</h2><p>Private page. Not indexed. Not linked anywhere public.</p>'));

    const curtain = el('div', { class: 'curtain' });
    curtain.id = 'sg-curtain';

    if (!S.delivery.revealed) {
      curtain.innerHTML = '<div><div class="reveal-btn" id="sg-reveal">🎁</div>' +
        '<h3 class="mb-8">Someone made this for you</h3>' +
        '<p class="mb-16">Tap to open.</p></div>';
    } else {
      curtain.classList.add('is-open');
      curtain.innerHTML = '<div class="curtain-gift" style="width:100%">' +
        '<div class="player-art mb-16">🎁</div>' +
        '<h2 class="mb-8">' + esc(S.preview.title) + '</h2>' +
        '<p class="mb-24">For ' + esc(S.intake.subject.name) + ' — made ' + new Date().toLocaleDateString() + '</p>' +
        '<div class="player-controls" style="max-width:420px;margin:0 auto 20px">' +
        '<button class="play-btn" id="sg-play">▶</button>' +
        '<span class="player-time" id="sg-time">0:00</span>' +
        '<div class="player-scrub"><div class="player-scrub-fill" id="sg-scrub"></div></div>' +
        '<span class="player-time">2:48</span>' +
        '</div>' +
        '<div class="wrap-flex" style="justify-content:center">' +
        '<button class="btn btn-outline btn-sm">Download MP3</button>' +
        '<button class="btn btn-outline btn-sm">Print lyric keepsake</button>' +
        '<button class="btn btn-ghost btn-sm">Share</button>' +
        '</div></div>';
    }
    root.appendChild(curtain);

    if (!S.delivery.revealed) {
      // Query within `curtain`, not the document — this screen renders before the
      // wrapper is attached to the DOM, so a document-level lookup finds nothing.
      const reveal = curtain.querySelector('#sg-reveal');
      reveal.addEventListener('click', () => {
        S.delivery.revealed = true;
        save();
        render();
      });
      return;
    }

    // Fake player. All lookups are scoped to `curtain` — this screen renders before
    // the wrapper is attached to the document, so document-level queries return null.
    const btn = curtain.querySelector('#sg-play');
    const scrub = curtain.querySelector('#sg-scrub');
    const time = curtain.querySelector('#sg-time');
    let playing = false, pos = 0;
    const DUR = 168; // 2:48
    setInterval(() => {
      if (!playing) return;
      pos = (pos + 1) % DUR;
      scrub.style.width = (pos / DUR * 100) + '%';
      const m = Math.floor(pos / 60), s = pos % 60;
      time.textContent = m + ':' + (s < 10 ? '0' : '') + s;
    }, 1000);
    btn.addEventListener('click', () => {
      playing = !playing;
      btn.textContent = playing ? '❚❚' : '▶';
    });

    // Lyrics sheet
    const ly = el('div', { class: 'mt-24' });
    ly.innerHTML = '<h3 class="mb-16 center">Lyrics</h3>';
    const sheet = el('div', { class: 'lyric-sheet' });
    sheet.innerHTML = S.preview.verses.map(v =>
      '<span class="sec">' + esc(v.sec) + '</span>' + esc(v.text)).join('\n\n');
    ly.appendChild(sheet);
    root.appendChild(ly);

    // Revision request
    const rev = el('div', { class: 'card mt-24' });
    rev.innerHTML = '<div class="card-head"><div><h3>Want a change?</h3><p>Revisions are unlimited for 30 days.</p></div></div>' +
      '<div class="field mb-0"><label class="label" for="sg-revnote">What should change?</label>' +
      '<textarea id="sg-revnote" placeholder="e.g. the second verse should mention the cabin in Maine…"></textarea></div>';
    const revBtn = el('button', { class: 'btn btn-outline mt-16', type: 'button' }, 'Request a revision');
    revBtn.addEventListener('click', () => {
      revBtn.textContent = 'Request sent ✓';
      revBtn.disabled = true;
    });
    rev.appendChild(revBtn);
    root.appendChild(rev);
  }

  // ---------------------------------------------------------------
  // Renderer
  // ---------------------------------------------------------------
  function render() {
    const app = $('#sg-app');
    const title = $('#sg-page-title');
    if (!app) return;

    const scr = S.screen;
    let heading = 'Song-Gen';
    let stepper = false;

    if (scr === 'intake') {
      heading = STEP_META[S.step - 1].title;
      stepper = true;
    } else if (scr === 'preview') heading = 'Lyric preview';
    else if (scr === 'checkout') heading = 'Checkout';
    else if (scr === 'production') heading = 'Production';
    else if (scr === 'delivery') heading = 'Your song';

    document.title = heading + ' · Song-Gen (prototype)';
    if (title) title.textContent = heading;

    const sp = $('#sg-stepper-wrap');
    if (sp) sp.style.display = stepper ? '' : 'none';
    if (stepper) renderStepper();

    app.innerHTML = '';
    const wrap = el('div', { class: scr === 'delivery' ? 'wrap' : 'wrap-narrow' });

    if (scr === 'intake') {
      const step = S.step;
      if (step === 1) renderStep1(wrap);
      else if (step === 2) renderStep2(wrap);
      else if (step === 3) renderStep3(wrap);
      else if (step === 4) renderStep4(wrap);
      else if (step === 5) renderStep5(wrap);
      else if (step === 6) renderStep6(wrap);

      // warnings
      const w = softWarnings();
      if (w.length) {
        const box = el('div', { class: 'stack-sm mt-16' });
        w.forEach(x => {
          const n = el('div', { class: 'notice notice-' + x.level });
          n.innerHTML = '<span class="notice-icon">◆</span><span>' + x.text + '</span>';
          box.appendChild(n);
        });
        wrap.appendChild(box);
      }

      // nav
      const nav = el('div', { class: 'flex-between mt-24' });
      const back = el('button', { class: 'btn btn-ghost', type: 'button' }, '← Back');
      back.disabled = S.step === 1;
      back.addEventListener('click', () => { if (S.step > 1) { S.step--; save(); render(); } });

      const nextWrap = el('div', { class: 'flex-center' });
      const errs = validateStep(S.step);
      if (errs.length) {
        const n = el('div', { class: 'notice notice-err' });
        n.innerHTML = '<span class="notice-icon">✕</span><span>' + errs.length + ' thing' + (errs.length > 1 ? 's' : '') + ' still needed on this step.</span>';
        nextWrap.appendChild(n);
      }
      const next = el('button', { class: 'btn btn-accent', type: 'button' },
        S.step === 6 ? 'Preview the lyrics →' : 'Continue →');
      next.addEventListener('click', async () => {
        if (validateStep(S.step).length) return;
        if (S.step < 6) {
          S.step++; S.maxStepReached = Math.max(S.maxStepReached, S.step); save(); render();
        } else {
          // Compose through the API seam; falls back to the local generator.
          S.preview = await composePreview();
          S.screen = 'preview';
          save(); render();
        }
      });
      nextWrap.appendChild(next);
      nav.appendChild(back);
      nav.appendChild(nextWrap);
      wrap.appendChild(nav);
    } else if (scr === 'preview') renderPreview(wrap);
    else if (scr === 'checkout') renderCheckout(wrap);
    else if (scr === 'production') renderProduction(wrap);
    else if (scr === 'delivery') renderDelivery(wrap);

    app.appendChild(wrap);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function updateTierBadge() { /* repaint handled in step 1 */ }
  function updateStep6Summary() { /* reserved */ }
  function updatePrice() { /* reserved for in-place updates */ }

  // ---------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------
  document.addEventListener('DOMContentLoaded', function () {
    load();
    render();

    const resetBtn = $('#sg-reset');
    if (resetBtn) resetBtn.addEventListener('click', function () {
      if (confirm('Clear the prototype and start over?')) reset();
    });
  });

  window.__songgen = { S: S, CFG: CFG, generateLyrics: generateLyrics, composePreview: composePreview, apiPost: apiPost, intakePayload: intakePayload, runPipeline: runPipeline, priceBreakdown: priceBreakdown, render: render, validateStep: validateStep };
})();
