// Supper Court front end. Every server value is set with textContent; only https links are used.
const $ = s => document.querySelector(s);
const INITIALS = { mo: 'MM', tony: 'TT', nonna: 'CN', penny: 'P', clerk: 'C', judge: 'J' };
const MODE_WORD = { walk: 'Walk', transit: 'Muni/BART', drive: 'Rideshare' };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let debateId = null;
let controller = null;
let map, layer;
const markers = new Map();

// ---- Gift intro (once per tab)
const gift = $('#gift');
if (sessionStorage.getItem('opened')) gift.remove();
$('#open-gift')?.addEventListener('click', () => {
  gift.setAttribute('data-opening', '');
  setTimeout(() => { gift.setAttribute('data-open', ''); sessionStorage.setItem('opened', '1'); $('#mood').focus(); }, reduced ? 0 : 650);
  setTimeout(() => gift.remove(), reduced ? 0 : 1100);
});

// ---- Profile
const profile = await fetch('/api/profile')
  .then(r => (r.ok ? r.json() : null))
  .catch(() => null);
if (!profile) {
  $('#session').textContent = 'The court cannot be reached. Reload the page in a moment.';
  $('#start').disabled = true;
  $('.map-card').hidden = true;
  throw new Error('profile unavailable');
}
document.querySelectorAll('[data-recipient]').forEach(el => { el.textContent = profile.recipient; });
document.querySelectorAll('[data-from]').forEach(el => { el.textContent = profile.from; });
document.querySelectorAll('[data-note]').forEach(el => { el.textContent = profile.note; });
document.querySelectorAll('#modes .chip').forEach(chip => {
  chip.setAttribute('aria-pressed', String(profile.modes.includes(chip.dataset.mode)));
  chip.addEventListener('click', () => chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true')));
});
if (!profile.live || profile.sample) {
  const demo = $('#demo');
  demo.textContent = [!profile.live && 'Demo debate', profile.sample && 'sample places'].filter(Boolean).join(' with ');
  demo.hidden = false;
}

// ---- Map
function pinIcon(kind, label) {
  const el = document.createElement('div');
  el.className = `pin pin--${kind}`;
  const dot = document.createElement('span');
  dot.className = 'pin__dot';
  el.append(dot);
  if (label) {
    const text = document.createElement('span');
    text.className = 'pin__label';
    text.textContent = label;
    el.append(text);
  }
  return L.divIcon({ html: el, className: '', iconSize: null });
}
if (window.L) {
  map = L.map('map', { zoomControl: false, attributionControl: true, scrollWheelZoom: false })
    .setView([profile.home.lat, profile.home.lng], 14);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 18, attribution: '&copy; OpenStreetMap contributors',
  }).addTo(map);
  layer = L.layerGroup().addTo(map);
  L.marker([profile.home.lat, profile.home.lng], { icon: pinIcon('home', 'Home'), keyboard: false }).addTo(map);
} else {
  $('.map-card').hidden = true; // map library did not load; the debate still works
}
function showPins(pins) {
  if (!map) return;
  layer.clearLayers();
  markers.clear();
  for (const p of pins) {
    const m = L.marker([p.lat, p.lng], { icon: pinIcon(p.side, `${p.minutes} min`), title: `${p.name}: ${p.minutes} min by ${MODE_WORD[p.mode]}` });
    m.addTo(layer);
    markers.set(p.id, m);
  }
  const pts = [[profile.home.lat, profile.home.lng], ...pins.map(p => [p.lat, p.lng])];
  if (pts.length > 1) map.fitBounds(pts, { padding: [28, 28], maxZoom: 15 });
}

// ---- Bench
const max = $('#max');
const maxOut = $('#max-out');
max.addEventListener('input', () => { maxOut.textContent = `${max.value} min`; });

$('#bench').addEventListener('submit', async e => {
  e.preventDefault();
  const modes = [...document.querySelectorAll('#modes .chip[aria-pressed="true"]')].map(c => c.dataset.mode);
  if (!modes.length) { $('#session').textContent = 'Pick at least one way to get around.'; return; }
  await startDebate({ mood: $('#mood').value.trim(), modes, maxMinutes: Number(max.value) });
});

// ---- Debate stream (POST + SSE frames)
let current = null;
function addTurn(speaker, name, role, text = '') {
  const li = $('#turn-tpl').content.firstElementChild.cloneNode(true);
  li.dataset.speaker = speaker;
  li.querySelector('.avatar').textContent = INITIALS[speaker] ?? '?';
  li.querySelector('.turn__name').textContent = name;
  li.querySelector('.turn__role').textContent = role;
  li.querySelector('.turn__text').textContent = text;
  $('#feed').append(li);
  return li;
}

let waiting = null;
function wait(text) {
  waiting?.remove();
  waiting = addTurn('clerk', 'The Clerk', 'One moment', text);
  waiting.classList.add('turn--waiting');
}
function stopWaiting() { waiting?.remove(); waiting = null; }

const handlers = {
  id: d => { debateId = d.id; },
  case: d => {
    stopWaiting();
    const parts = [`In session, ${d.now}`];
    if (d.weather) parts.push(d.weather.summary);
    $('#session').textContent = parts.join(' · ');
    showPins(d.pins);
  },
  empty: d => { addTurn('clerk', 'The Clerk', 'Writes up the ruling', d.message); },
  turn: d => {
    if (d.speaker === 'clerk') {
      $('#session').textContent = 'The Clerk is writing the ruling';
      wait('Weighing the arguments and your objections.');
      return;
    }
    stopWaiting();
    current = addTurn(d.speaker, d.name, d.role);
    current.classList.add('turn--live');
    if (!reduced) current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  },
  delta: d => { if (current) current.querySelector('.turn__text').textContent += d.text; },
  'turn-end': () => { current?.classList.remove('turn--live'); current = null; },
  verdict: v => { stopWaiting(); showVerdict(v); },
  error: d => { stopWaiting(); const p = document.createElement('p'); p.className = 'error'; p.textContent = d.message; $('#feed').append(p); },
};

function setRunning(running) {
  $('#bench').querySelectorAll('textarea, input, button').forEach(el => { el.disabled = running; });
  $('#start').textContent = running ? 'Court is in session' : 'Call the court to order';
  $('#objection').hidden = !running;
}

async function startDebate(input) {
  controller?.abort();
  controller = new AbortController();
  $('#feed').replaceChildren();
  $('#verdict').hidden = true;
  $('#court-empty').hidden = true;
  setRunning(true);
  wait('Gathering the evidence: places, opening hours and tonight\'s weather.');
  try {
    const res = await fetch('/api/debate', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input), signal: controller.signal,
    });
    if (!res.ok || !res.body) throw new Error(`court answered ${res.status}`);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += value;
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const frame = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const event = /^event: (.*)$/m.exec(frame)?.[1];
        const data = /^data: (.*)$/m.exec(frame)?.[1];
        if (event && data) handlers[event]?.(JSON.parse(data));
      }
    }
  } catch (err) {
    if (err.name !== 'AbortError') handlers.error({ message: 'Lost the connection to the court. Try again.' });
  } finally {
    debateId = null;
    stopWaiting();
    setRunning(false);
  }
}

// ---- Objections
$('#objection').addEventListener('submit', async e => {
  e.preventDefault();
  const input = $('#objection-text');
  const text = input.value.trim();
  if (!text || !debateId) return;
  input.value = '';
  addTurn('judge', 'Your Honor', 'Objection', text);
  await fetch('/api/objection', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: debateId, text }) });
});

// ---- Verdict
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function fact(label, value) {
  const d = el('div', 'fact');
  d.append(el('dt', null, label), el('dd', null, value));
  return d;
}

function showVerdict(v) {
  const box = $('#verdict');
  box.replaceChildren();
  const head = el('div', 'verdict__head');
  const gavel = el('img', 'verdict__gavel');
  gavel.src = 'gavel.svg'; gavel.alt = '';
  const title = el('h2', 'verdict__ruling', v.ruling);
  title.id = 'verdict-title';
  head.append(gavel, title);
  const side = el('span', `side side--${v.side}`, v.side === 'eat_out' ? 'Eat out' : 'Cook in');
  const place = el('p', 'verdict__place', v.side === 'eat_out' ? v.place.name : `Shop at ${v.place.name}`);
  const dish = el('p', 'verdict__dish', v.dish);
  const items = el('ul', 'verdict__items');
  for (const it of v.items) items.append(el('li', null, it));

  const facts = el('dl', 'facts');
  const how = v.trip.mode === 'transit' && v.trip.summary ? `Muni/BART, ${v.trip.summary}` : MODE_WORD[v.trip.mode];
  facts.append(
    fact('Getting there', `${v.trip.minutes} min, ${how}`),
    fact('Leave by', v.trip.leaveBy),
    fact(v.side === 'cook_in' ? 'Dinner ready' : 'Arrive', v.side === 'cook_in' ? v.readyAt : v.trip.arriveAt),
    fact('All in', `about $${v.totalCost.toFixed(0)}`),
  );

  const points = el('ul', 'points');
  for (const p of v.decidingPoints) points.append(el('li', null, p));

  const actions = el('div', 'actions');
  if (/^https:\/\//.test(v.trip.mapsUrl)) {
    const go = el('a', 'btn btn--primary btn--xl', 'Open in Google Maps');
    go.href = v.trip.mapsUrl; go.target = '_blank'; go.rel = 'noopener';
    actions.append(go);
  }
  const again = el('button', 'btn btn--secondary btn--xl', 'Hear another case');
  again.type = 'button';
  again.addEventListener('click', () => { window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); $('#mood').focus(); });
  actions.append(again);

  const notes = [];
  if (v.trip.estimate) notes.push('Travel time is an estimate.');
  notes.push(`Round trip ${v.trip.roundTripCost ? `$${v.trip.roundTripCost.toFixed(2)}` : 'free'}; food about $${v.foodCost.toFixed(0)}. Confidence: ${v.confidence}.`);

  box.append(head, side, place, dish, items, facts, points, actions, el('p', 'note', notes.join(' ')));
  box.hidden = false;
  box.classList.remove('verdict--enter');
  void box.offsetWidth;
  box.classList.add('verdict--enter');
  $('#session').textContent = 'Court is adjourned';
  markers.get(v.place.id)?.getElement()?.querySelector('.pin')?.classList.add('pin--winner');
  if (!reduced) { confetti(box); box.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
}

function confetti(box) {
  const colors = ['#B8402B', '#3F6B2E', '#B08A3E', '#2F5D8A'];
  for (let i = 0; i < 36; i++) {
    const c = el('span', 'confetti');
    c.style.left = `${Math.random() * 100}%`;
    c.style.background = colors[i % colors.length];
    c.style.setProperty('--dx', `${(Math.random() - .5) * 160}px`);
    c.style.setProperty('--rot', `${Math.random() * 720 - 360}deg`);
    c.style.animationDelay = `${Math.random() * 200}ms`;
    box.append(c);
    setTimeout(() => c.remove(), 2000);
  }
}
