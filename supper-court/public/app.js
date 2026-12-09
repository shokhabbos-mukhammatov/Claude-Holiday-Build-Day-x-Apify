// Supper Court front end. Every server value is set with textContent; only https links are used.
const $ = s => document.querySelector(s);
const MODE_WORD = { walk: 'Walk', transit: 'Muni/BART', drive: 'Rideshare' };
const COLOR = { mo: '#7FB8FF', tony: '#FF6B5E', nonna: '#8BD17C', penny: '#E8B23A', clerk: '#C9D1CF' };
// Who each speaker argues with: the arcs on the counter.
const TARGETS = { tony: ['nonna'], nonna: ['tony'], penny: ['tony', 'nonna'], mo: [] };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

let debateId = null;
let controller = null;
let map, layer;
const markers = new Map();

// ---- Gift intro (once per tab): the lid flies off and the check rises out of the box
const gift = $('#gift');
if (sessionStorage.getItem('opened')) gift.remove();
$('#open-gift')?.addEventListener('click', () => {
  gift.setAttribute('data-opening', '');
  setTimeout(() => { gift.setAttribute('data-open', ''); sessionStorage.setItem('opened', '1'); $('#mood').focus(); }, reduced ? 0 : 1600);
  setTimeout(() => gift.remove(), reduced ? 0 : 2100);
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
// A check number for flavor: the last four digits of minutes since the epoch.
const serial = () => `No ${String(Math.floor(Date.now() / 60000) % 10000).padStart(4, '0')}`;
document.querySelectorAll('[data-serial]').forEach(el => { el.textContent = serial(); });
document.querySelectorAll('#modes .chip').forEach(chip => {
  chip.setAttribute('aria-pressed', String(profile.modes.includes(chip.dataset.mode)));
  chip.addEventListener('click', () => chip.setAttribute('aria-pressed', String(chip.getAttribute('aria-pressed') !== 'true')));
});
if (!profile.live || profile.sample) {
  const demo = $('#demo');
  demo.textContent = [!profile.live && 'Demo debate', profile.sample && 'sample places'].filter(Boolean).join(' with ');
  demo.hidden = false;
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

// ---- Map: Mapbox when the server has a public token, else OPNVKarte (keyless, draws the Muni and BART lines).
const MAPBOX_STYLE = 'mapbox/navigation-night-v1'; // swap for your own Mapbox Studio style id
function pinIcon(kind, label) {
  const pin = el('div', `pin pin--${kind}`);
  pin.append(el('span', 'pin__tag', label));
  return L.divIcon({ html: pin, className: '', iconSize: null });
}
if (window.L) {
  map = L.map('map', { zoomControl: true, attributionControl: true, scrollWheelZoom: false })
    .setView([profile.home.lat, profile.home.lng], 14);
  if (profile.mapboxToken) {
    L.tileLayer(`https://api.mapbox.com/styles/v1/${MAPBOX_STYLE}/tiles/512/{z}/{x}/{y}@2x?access_token=${encodeURIComponent(profile.mapboxToken)}`, {
      tileSize: 512, zoomOffset: -1, maxZoom: 19,
      attribution: '&copy; <a href="https://www.mapbox.com/about/maps/">Mapbox</a> &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> <a href="https://www.mapbox.com/map-feedback/">Improve this map</a>',
    }).addTo(map);
    $('.map').classList.add('map--mapbox');
  } else {
    L.tileLayer('https://tileserver.memomaps.de/tilegen/{z}/{x}/{y}.png', {
      maxZoom: 18, attribution: 'Map <a href="https://memomaps.de/">memomaps.de</a> CC-BY-SA, data &copy; OpenStreetMap contributors',
    }).addTo(map);
  }
  layer = L.layerGroup().addTo(map);
  L.marker([profile.home.lat, profile.home.lng], { icon: pinIcon('home', 'Home'), title: 'Home', keyboard: false, zIndexOffset: 500 }).addTo(map);
} else {
  $('.map-card').hidden = true; // map library did not load; the debate still works
}
function showPins(pins) {
  if (!map) return;
  layer.clearLayers();
  markers.clear();
  for (const p of pins) {
    const m = L.marker([p.lat, p.lng], { icon: pinIcon(p.side, `${p.minutes} min`), title: p.name });
    const pop = el('div');
    pop.append(
      el('p', 'pop__name', p.name),
      el('p', `pop__side pop__side--${p.side}`, p.side === 'tony' ? "Tony's pick: eat out" : "Nonna's store: cook in"),
      el('p', 'pop__trip', `${p.minutes} min by ${MODE_WORD[p.mode]}`),
    );
    m.bindPopup(pop, { closeButton: false, offset: [0, -30] }).addTo(layer);
    markers.set(p.id, m);
  }
  const pts = [[profile.home.lat, profile.home.lng], ...pins.map(p => [p.lat, p.lng])];
  if (pts.length > 1) map.fitBounds(pts, { padding: [40, 40], maxZoom: 15 });
}

// The left column is taller than the screen: let it scroll until the map is in view, then stick there.
function stickLeft() {
  const col = $('.col--left');
  col.style.top = `${Math.min(100, innerHeight - col.offsetHeight - 90)}px`;
}
stickLeft();
addEventListener('resize', stickLeft);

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

// ---- The counter scene: who has the floor, what they are saying, and who they are arguing with
const scene = $('#scene');
const bubble = $('#bubble');
const castOf = s => scene.querySelector(`.cast li[data-speaker="${s}"]`);
function centerX(node) {
  const a = node.getBoundingClientRect(), b = scene.getBoundingClientRect();
  return a.left + a.width / 2 - b.left;
}
function drawLinks(speaker) {
  const svg = $('#links');
  svg.replaceChildren();
  scene.querySelectorAll('.cast li').forEach(li => { li.classList.remove('is-addressed'); li.style.removeProperty('--lean'); });
  const from = castOf(speaker);
  if (!from) return;
  const y = from.querySelector('.portrait').getBoundingClientRect().top - scene.getBoundingClientRect().top + 6;
  const x1 = centerX(from);
  for (const t of TARGETS[speaker] ?? []) {
    const to = castOf(t);
    const x2 = centerX(to);
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', `M${x1} ${y} Q${(x1 + x2) / 2} ${y - 34} ${x2} ${y}`);
    path.setAttribute('stroke', COLOR[speaker]);
    svg.append(path);
    to.classList.add('is-addressed');
    to.style.setProperty('--lean', `${x2 > x1 ? -4 : 4}deg`); // the target leans back from the speaker
  }
}
let floor = { speaker: null, name: '' };
let objectionUntil = 0; // an objection holds the bubble for a few seconds before counsel gets it back
function speakerBubble() {
  bubble.classList.remove('bubble--objection');
  bubble.querySelector('.bubble__who').textContent = floor.name;
  bubble.querySelector('.bubble__text').textContent = '';
  bubble.style.setProperty('--c', floor.speaker === 'clerk' ? 'var(--print)' : `var(--${floor.speaker})`);
  const who = castOf(floor.speaker);
  if (who) bubble.style.setProperty('--x', `${centerX(who)}px`);
  bubble.classList.add('is-on');
}
function setFloor(speaker, name) {
  floor = { speaker, name };
  scene.classList.add('scene--live');
  scene.querySelectorAll('.cast li').forEach(li => li.classList.toggle('is-speaking', li.dataset.speaker === speaker));
  if (Date.now() >= objectionUntil) speakerBubble();
  drawLinks(speaker);
}
// The bubble shows the tail end of what is being said, cut at a word.
function sayInBubble(text) {
  if (Date.now() < objectionUntil) return;
  if (bubble.classList.contains('bubble--objection')) speakerBubble();
  const tail = text.length > 140 ? `...${text.slice(-140).replace(/^\S*\s/, '')}` : text;
  bubble.querySelector('.bubble__text').textContent = tail;
}
function clearFloor() {
  scene.classList.remove('scene--live');
  scene.querySelectorAll('.cast li').forEach(li => li.classList.remove('is-speaking', 'is-addressed'));
  bubble.classList.remove('is-on');
  $('#links').replaceChildren();
}
function bang() {
  scene.classList.remove('scene--bang');
  void scene.offsetWidth;
  scene.classList.add('scene--bang');
}

// ---- Debate stream (POST + SSE frames)
let current = null;
function addTurn(speaker, name, role, text = '') {
  const li = $('#turn-tpl').content.firstElementChild.cloneNode(true);
  li.dataset.speaker = speaker;
  li.querySelector('.portrait').src = speaker === 'judge' ? 'gavel.svg' : `cast/${speaker}.jpg`;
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
      setFloor('clerk', 'The Clerk');
      sayInBubble('Weighing the arguments and your objections.');
      wait('Weighing the arguments and your objections.');
      return;
    }
    stopWaiting();
    current = addTurn(d.speaker, d.name, d.role);
    current.classList.add('turn--live');
    setFloor(d.speaker, d.name);
    if (!reduced) current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  },
  delta: d => {
    if (!current) return;
    const t = current.querySelector('.turn__text');
    t.textContent += d.text;
    sayInBubble(t.textContent);
  },
  'turn-end': () => { current?.classList.remove('turn--live'); current = null; },
  verdict: v => { stopWaiting(); clearFloor(); bang(); showVerdict(v); },
  error: d => { stopWaiting(); clearFloor(); $('#feed').append(el('p', 'error', d.message)); },
};

function setRunning(running) {
  $('#bench').querySelectorAll('textarea, input, button').forEach(n => { n.disabled = running; });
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
  bang();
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

// ---- Objections: the gavel bangs and the Judge's words take the bubble
$('#objection').addEventListener('submit', async e => {
  e.preventDefault();
  const input = $('#objection-text');
  const text = input.value.trim();
  if (!text || !debateId) return;
  input.value = '';
  addTurn('judge', 'Your Honor', 'Objection', text);
  bang();
  objectionUntil = Date.now() + 3000;
  bubble.classList.add('bubble--objection', 'is-on');
  bubble.querySelector('.bubble__who').textContent = 'Objection!';
  bubble.querySelector('.bubble__text').textContent = text;
  bubble.style.setProperty('--x', `${centerX(castOf('clerk'))}px`);
  await fetch('/api/objection', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: debateId, text }) });
});

// ---- Verdict
const money = n => (n ? `$${n.toFixed(2)}` : 'free');
function row(item, amount, sub, hand) {
  const tr = el('tr');
  const td = el('td', hand ? 'hand' : null, item);
  if (sub) td.append(el('span', 'ticket__sub', sub));
  tr.append(td, el('td', null, amount));
  return tr;
}
// The total adds up like a register once the check lands.
function countUp(node, total) {
  if (reduced) return;
  const start = performance.now() + 600, dur = 900;
  const tick = now => {
    const k = Math.min(1, Math.max(0, (now - start) / dur));
    node.textContent = `about $${Math.round(total * (1 - (1 - k) ** 3))}`;
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function showVerdict(v) {
  const box = $('#verdict');
  box.replaceChildren();
  const top = el('p', 'slip__head');
  top.append(el('span', null, 'Guest check'), el('span', 'serial', serial()));
  const head = el('div', 'verdict__head');
  const gavel = el('img', 'verdict__gavel');
  gavel.src = 'gavel.svg'; gavel.alt = '';
  const title = el('h2', 'verdict__ruling', v.ruling);
  title.id = 'verdict-title';
  head.append(gavel, title);
  const side = el('p', `stamp stamp--${v.side}`, v.side === 'eat_out' ? 'Eat out' : 'Cook in');
  const place = el('p', 'verdict__place', v.side === 'eat_out' ? v.place.name : `Shop at ${v.place.name}`);
  const dish = el('p', 'verdict__dish hand', v.dish);

  // The ticket: what to order or buy, the trip, the food estimate, and the total.
  const how = v.trip.mode === 'transit' && v.trip.summary ? `Muni/BART, ${v.trip.summary}` : MODE_WORD[v.trip.mode];
  const ticket = el('table', 'ticket');
  const thead = el('thead');
  const hr = el('tr');
  hr.append(el('th', null, v.side === 'cook_in' ? 'To buy' : 'To order'), el('th', null, 'Amount'));
  thead.append(hr);
  const body = el('tbody');
  for (const it of v.items) body.append(row(it, '', null, true));
  body.append(
    row(v.side === 'cook_in' ? 'Groceries, about' : 'Food, about', `$${v.foodCost.toFixed(0)}`),
    row('Round trip', money(v.trip.roundTripCost), `${v.trip.minutes} min each way, ${how}${v.trip.estimate ? ' (estimate)' : ''}`),
  );
  const foot = el('tfoot');
  const total = el('tr');
  const sum = el('td', null, `about $${v.totalCost.toFixed(0)}`);
  total.append(el('th', null, 'Total'), sum);
  foot.append(total);
  ticket.append(thead, body, foot);

  const times = el('dl', 'times');
  for (const [label, value] of [['Leave by', v.trip.leaveBy], v.side === 'cook_in' ? ['Dinner ready', v.readyAt] : ['Arrive', v.trip.arriveAt]]) {
    const d = el('div');
    d.append(el('dt', null, label), el('dd', null, value));
    times.append(d);
  }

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

  box.append(top, head, side, place, dish, ticket, times, points, actions, el('p', 'note', `The court's confidence: ${v.confidence}.`));
  box.hidden = false;
  box.classList.remove('verdict--enter');
  void box.offsetWidth;
  box.classList.add('verdict--enter');
  countUp(sum, v.totalCost);
  $('#session').textContent = 'Court is adjourned';
  const winner = markers.get(v.place.id);
  winner?.getElement()?.querySelector('.pin')?.classList.add('pin--winner');
  winner?.openPopup();
  if (!reduced) box.scrollIntoView({ block: 'start', behavior: 'smooth' });
}
