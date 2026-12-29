const API = 'http://localhost:4000';
const page = location.pathname.split('/')[2];
const $ = (s, i = 0) => document.querySelectorAll(s)[i];
const store = (k, v) => v === undefined ? JSON.parse(sessionStorage.getItem(k)) : sessionStorage.setItem(k, JSON.stringify(v));
const go = n => location.href = `/s/${n}/index.html`;
const home = () => { sessionStorage.clear(); go('01'); };
const clock = ms => new Date(Math.max(0, ms)).toISOString().slice(14, 19);
const player = store('player') || {}, game = store('game'), end = store('end');
const first = (player.fullName || '').split(' ')[0];

const pair = new URLSearchParams(location.search).get('pair');
if (pair) localStorage.setItem('screen', pair);

// The design is phone sized: scale it up to fill the event screen
const wide = game?.orientation === 'HORIZONTAL' && ['03', '04'].includes(page);
const zoom = Math.min(innerWidth / (wide ? 980 : 420), innerHeight / (wide ? 640 : page === '01' ? 1180 : 960));
document.body.style.zoom = zoom;
document.head.insertAdjacentHTML('beforeend', `<style>body{min-height:0}body>div:first-of-type{min-height:${page === '01' ? 0 : innerHeight / zoom}px!important}${wide ? '.max-w-md{max-width:60rem!important}.grid.grid-cols-3.gap-gutter-sm:not(.text-center){grid-template-columns:repeat(6,1fr)}' : ''}</style>`);

async function api(path, body) {
  const r = await fetch(API + path, body && { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-screen': localStorage.getItem('screen') || '' }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.message);
  return data;
}
// Replace the sample text from the design
function swap(pairs) {
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) for (const [a, b] of pairs) n.nodeValue = n.nodeValue.replace(a, b);
}
swap([[/Yasmine/g, first || 'there']]);

let idle;
const touch = () => { clearTimeout(idle); if (page !== '01' || $('#fullName').value) idle = setTimeout(home, 45000); };
if (page !== '03') { addEventListener('pointerdown', touch); touch(); }

if (page === '01') {
  sessionStorage.clear();
  let field = $('#fullName');
  const keys = document.createElement('div');
  keys.style.cssText = 'position:sticky;bottom:0;background:#e4eee6;padding:6px;text-align:center';
  for (const row of ['1234567890', 'AZERTYUIOP', 'QSDFGHJKLM', 'WXCVBN@._-', ' ⌫']) {
    const line = keys.appendChild(document.createElement('div'));
    for (const c of row) {
      const b = line.appendChild(document.createElement('button'));
      b.type = 'button'; b.textContent = c === ' ' ? 'Space' : c;
      b.style.cssText = `background:#fff;border-radius:6px;margin:2px;height:34px;min-width:${c === ' ' ? 180 : 32}px`;
      b.onclick = () => { field.value = c === '⌫' ? field.value.slice(0, -1) : field.value + (field.id === 'fullName' ? c : c.toLowerCase()); touch(); };
    }
  }
  document.body.append(keys);
  document.querySelectorAll('input').forEach(i => { i.readOnly = true; i.addEventListener('pointerdown', () => field = i); });
  const submit = e => {
    e.preventDefault();
    const fullName = $('#fullName').value.trim(), phone = '+213' + $('#phoneInput').value.replace(/\D/g, '').replace(/^0/, '');
    if (fullName.length < 2 || !/^\+213[567]\d{8}$/.test(phone)) return alert('Enter your name and a valid phone number');
    store('player', { fullName, phone, email: $('input[type=email]').value });
    go('02');
  };
  $('button[type=submit]').onclick = submit;
}
if (page === '02') {
  api('/config').then(c => swap([['3 Attempts Available', `${c.attempts} Attempts`], ['6 pairs', `${c.pairs} pairs`], ['reach 5', `exceed ${c.maxMistakes}`]]));
  const button = $('.button-primary');
  button.onclick = async () => {
    button.disabled = true;
    try {
      const g = await api('/play', player);
      store('game', { ...g, ends: Date.now() + g.memorizeMs });
      go('03');
    } catch (e) {
      if (e.message === 'No attempts left') go('09'); else { alert(e.message); button.disabled = false; }
    }
  };
}
if (page === '03') {
  const board = $('.grid'), cell = board.children[0];
  board.replaceChildren(...game.images.map(src => { const c = cell.cloneNode(true); c.querySelector('img').src = src; return c; }));
  swap([['6 Botanical Pairs', `${game.images.length / 2} Botanical Pairs`]]);
  const tick = () => {
    const s = Math.ceil((game.ends - Date.now()) / 1000);
    if (s <= 0) return go('04');
    $('span.font-mono').textContent = String(s).padStart(2, '0') + 's';
    setTimeout(tick, 200);
  };
  tick();
}
if (page === '04') {
  const board = $('main .grid'), total = game.images.length / 2, bar = $('.duration-card-flip');
  const open = {}, done = new Set();
  let firstCard = null, mistakes = 0, busy = false;
  const draw = () => {
    board.replaceChildren(...game.images.map((_, i) => {
      const b = document.createElement('button');
      b.className = 'relative aspect-square rounded-lg p-1.5 shadow-sm ' + (done.has(i) ? 'bg-primary-container border border-primary' : open[i] ? 'bg-surface-container-lowest border-2 border-primary' : 'bg-primary border border-dark-botanical');
      b.innerHTML = open[i] ? '<img class="w-full h-full object-cover rounded-sm">' : '<div class="w-full h-full rounded-sm border border-soft-sage flex items-center justify-center"><span class="material-symbols-outlined text-headline-md text-light-mint">spa</span></div>';
      if (open[i]) b.firstChild.src = open[i];
      b.onclick = () => flip(i);
      return b;
    }));
    $('.font-mono', 1).textContent = `${mistakes} / ${game.maxMistakes}`;
    $('.font-mono', 2).textContent = `${done.size / 2} / ${total}`;
    bar.style.width = `${done.size / 2 / total * 100}%`;
    swap([[/\d+ remaining mistakes/, `${Math.max(0, game.maxMistakes - mistakes)} remaining mistakes`]]);
  };
  async function flip(i) {
    if (busy || open[i]) return;
    busy = true;
    try {
      const r = await api(`/play/${game.id}/moves`, { position: i });
      open[i] = r.image; mistakes = r.mistakes;
      if (r.match === null) firstCard = i;
      else if (r.match) { done.add(i); done.add(firstCard); }
      draw();
      if (r.match === false) {
        await new Promise(ok => setTimeout(ok, game.delayMs));
        delete open[i]; delete open[firstCard]; draw();
      }
      if (r.status !== 'PLAYING') { store('end', r); setTimeout(() => go(r.status === 'WON' ? '05' : '06'), 600); return; }
    } catch (e) { alert(e.message); }
    busy = false;
  }
  swap([['Time Left', 'Time']]);
  const time = () => $('.font-mono').textContent = clock(Date.now() - game.ends);
  time(); setInterval(time, 500); draw();
}
if (page === '05') {
  swap([['All 6', `All ${game.images.length / 2}`]]);
  $('.font-mono').textContent = clock(end.playMs); $('.font-mono', 1).textContent = end.mistakes;
  if (!end.reward) $('.button-primary').textContent = 'Finish';
  $('.button-primary').onclick = () => end.reward ? go(end.reward.promoCode !== undefined ? '08' : '07') : home();
}
if (page === '06') {
  $('.font-mono').textContent = end.mistakes; $('.font-mono', 1).textContent = clock(end.playMs); $('.font-mono', 2).textContent = `${game.attemptsLeft} left`;
  swap([['2 attempts', `${game.attemptsLeft} attempts`]]);
  $('.button-primary').onclick = () => game.attemptsLeft > 0 ? go('02') : go('09');
}
if (page === '07') {
  const r = end.reward, title = $('h2');
  title.textContent = r.title;
  $('img').src = r.image || $('img').src;
  title.nextElementSibling.textContent = `Your gift code: ${r.claimCode}. Show it to our team.`;
  $('.button-primary').textContent = 'Finish'; $('.button-primary').onclick = home;
}
if (page === '08') {
  const r = end.reward;
  swap([['25% OFF', r.title || 'Your discount'], [/Apply code[\s\S]*/, `Show this screen to our team. Your code: ${r.claimCode}`], ['VERDANT25', r.promoCode || r.claimCode], ['Your entire botanical skincare order', r.text || ''],
    ['Expiration Date', ''], ['January 31, 2027', ''], [/Valid on all[\s\S]*/, '']]);
  $('.button-primary').textContent = 'Finish'; $('.button-primary').onclick = home;
}
if (page === '09') {
  swap([[/All 3 of your[\s\S]*/, 'All of your game attempts for this campaign have been used.']]);
  const a = $('a.button-secondary'); a.textContent = 'Finish'; a.onclick = e => { e.preventDefault(); home(); };
}
