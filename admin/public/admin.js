const API = 'http://localhost:4000';
const page = location.pathname.split('/')[2];
const all = (s, el = document) => [...el.querySelectorAll(s)];
const label = el => el.textContent.replace(/\s+/g, ' ').trim();
const button = text => all('button').find(b => label(b).includes(text));
const key = sessionStorage.getItem('key');
const date = d => new Date(d).toLocaleDateString('en-GB');

async function api(path, body, method = body ? 'POST' : 'GET') {
  const r = await fetch(API + '/admin/' + path, { method, headers: { 'x-admin-key': sessionStorage.getItem('key'), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.message);
  return data;
}
const act = async (path, body, method) => { try { await api(path, body || {}, method); location.reload(); } catch (e) { alert(e.message); } };
const pick = done => {
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
  input.onchange = () => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(input.files[0]); };
  input.click();
};
// Climb to the repeated block (card, gift row) that contains el, then redraw it from data
function list(el, items, fill) {
  while (el && ![...el.parentElement.children].some(x => x !== el && x.className === el.className)) el = el.parentElement;
  if (!el) return;
  const box = el.parentElement, old = [...box.children].filter(x => x.className === el.className), after = old.at(-1).nextSibling;
  old.forEach(x => x.remove());
  for (const item of items) { const copy = el.cloneNode(true); fill(copy, item); box.insertBefore(copy, after); }
}
function table(rows) {
  const body = document.querySelector('tbody'), sample = body.rows[0].cloneNode(true);
  body.replaceChildren(...rows.map(cells => { const tr = sample.cloneNode(true); [...tr.cells].forEach((td, i) => { if (cells[i] instanceof Node) td.replaceChildren(cells[i]); else td.textContent = cells[i] ?? ''; }); return tr; }));
}
const small = (text, fn) => Object.assign(document.createElement('button'), { textContent: text, onclick: fn, className: 'underline text-primary' });
const csv = rows => () => {
  const text = rows.map(r => r.map(v => `"${String(v ?? '').replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`).join(',')).join('\n');
  Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff' + text])), download: 'export.csv' }).click();
};

function login() {
  document.body.innerHTML = `<div style="min-height:100vh;display:grid;place-items:center;background:#f9f8f3"><form style="background:#fff;border:1px solid #dbe5dd;border-radius:16px;padding:40px;text-align:center">
    <h1 style="font:28px 'Young Serif',serif;color:#365b45;margin-bottom:20px">Verdant Botanica</h1>
    <input type="password" placeholder="Admin key" style="display:block;width:280px;margin-bottom:12px;border-radius:8px">
    <button style="width:280px;background:#365b45;color:#fff;border-radius:8px;padding:10px">Sign in</button></form></div>`;
  document.querySelector('form').onsubmit = async e => {
    e.preventDefault(); sessionStorage.setItem('key', document.querySelector('input').value);
    try { await api('data'); location.reload(); } catch (x) { sessionStorage.clear(); alert(x.message); }
  };
}
async function screens() {
  const orientation = confirm('OK = horizontal screen (73.5 × 43.7 cm)\nCancel = vertical screen (70 × 110 cm)') ? 'HORIZONTAL' : 'VERTICAL';
  const { token } = await api('screens', { orientation });
  prompt('Open this link on that screen:', `http://localhost:3000/?pair=${token}`);
}

async function main() {
  const d = await api('data'), s = d.settings, games = d.games;
  const pages = { Overview: 10, 'Game Settings': 11, 'Card Management': 12, 'Theme Customization': 13, 'Reward Management': 14, 'Reward Page Editor': 15, Visitors: 16, 'Game History': 17 };
  all('a').forEach(a => {
    const name = Object.keys(pages).find(n => label(a).endsWith(n));
    if (name) a.href = `/s/${pages[name]}/index.html`;
    else if (label(a).endsWith('General Settings')) a.onclick = e => { e.preventDefault(); screens(); };
    else if (label(a) === 'View all') a.href = '/s/16/index.html';
    else if (label(a) === 'Full log') a.href = '/s/17/index.html';
  });
  const won = games.filter(g => g.status === 'WON').length, lost = games.filter(g => g.status === 'LOST').length;

  if (page === '10') {
    const values = { '2,480': d.users.length, '3,912': games.length, '2,145': won, '1,767': lost, '1,890': games.filter(g => g.reward).length, '310': d.products.reduce((n, p) => n + p.quantity, 0) };
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) if (n.nodeValue.trim() in values) n.nodeValue = values[n.nodeValue.trim()];
    table(d.users.slice(0, 5).map(u => [u.fullName, `${u.attemptsUsed} / ${s.attempts}`, u.attemptsUsed < s.attempts ? 'Active' : 'Done']));
  }
  if (page === '11') {
    const numbers = all('input[type=number]'), map = { pairs: 0, memorizeSeconds: 1, maxMistakes: 3, attempts: 4, delayMs: 6 };
    all('input:not([type=search]), textarea').forEach(i => i.disabled = true);
    for (const [k, i] of Object.entries(map)) { numbers[i].disabled = false; numbers[i].value = s[k]; }
    let active = s.active;
    const toggle = all('button').filter(b => !label(b))[0];
    const show = () => toggle && (toggle.style.opacity = active ? 1 : 0.35);
    if (toggle) toggle.onclick = () => { active = !active; show(); };
    show();
    button('Save Changes').onclick = () => act('settings', { active, ...Object.fromEntries(Object.entries(map).map(([k, i]) => [k, Number(numbers[i].value)])) }, 'PATCH');
    button('Discard').onclick = () => location.reload();
  }
  if (page === '12') {
    list(button('delete'), d.cards, (el, c) => {
      el.querySelector('img').src = c.image;
      const title = el.querySelector('h2, h3, h4, p'); if (title) title.textContent = c.name;
      const badge = all('span', el).find(x => /^(Active|Inactive)$/.test(label(x))); if (badge) badge.textContent = c.active ? 'Active' : 'Inactive';
      const [edit, del] = all('button', el);
      edit.title = 'Enable or disable'; edit.onclick = () => act(`cards/${c.id}/toggle`);
      del.onclick = () => confirm(`Delete ${c.name}?`) && act(`cards/${c.id}/delete`);
    });
    const name = all('input[type=text]')[0]; name.value = '';
    let image;
    const choose = () => pick(data => { image = data; button('Save Card').textContent = 'Save Card (image selected)'; });
    button('Add New Card').onclick = choose;
    button('Save Card').onclick = () => !image ? choose() : name.value.trim() ? act('cards', { name: name.value, image }) : alert('Enter a product name');
  }
  if (page === '14') {
    const [title, value, code] = all('input[type=text]'), text = document.querySelector('textarea');
    title.disabled = true; value.value = s.discountTitle || ''; code.value = s.promoCode || ''; text.value = s.discountText || '';
    all('button').filter(b => !label(b)).forEach((b, i) => {
      const mode = i ? 'DISCOUNT' : 'GIFT';
      b.style.opacity = s.mode === mode ? 1 : 0.35;
      b.onclick = () => act('settings', { mode: s.mode === mode ? 'NONE' : mode }, 'PATCH');
    });
    button('Save Discount').onclick = () => act('settings', { discountTitle: value.value, promoCode: code.value, discountText: text.value }, 'PATCH');
    button('Add Product Gift').onclick = () => pick(image => {
      const name = prompt('Gift name'), quantity = Number(prompt('Quantity', '10'));
      if (name) act('products', { name, image, quantity });
    });
    list(button('delete'), d.products, (el, p) => {
      el.querySelector('img').src = p.image;
      const lines = all('h3, h4, p', el); if (lines[0]) lines[0].textContent = p.name; if (lines[1]) lines[1].textContent = `Stock: ${p.quantity} units`;
      const [edit, del] = all('button', el);
      edit.remove(); del.onclick = () => confirm(`Delete ${p.name}?`) && act(`products/${p.id}/delete`);
    });
  }
  if (page === '16') {
    const rows = d.users.map(u => {
      const mine = games.filter(g => g.userId === u.id);
      return [u.fullName, u.phone, u.email, date(u.createdAt), `${u.attemptsUsed} / ${s.attempts}`,
        `${mine.filter(g => g.status === 'WON').length}W ${mine.filter(g => g.status === 'LOST').length}L`, u.attemptsUsed < s.attempts ? 'Active' : 'Completed', u.id];
    });
    table(rows.map(r => [...r.slice(0, 7), small('Reset', () => act(`users/${r[7]}/reset`))]));
    button('Export CSV').onclick = csv(rows.map(r => r.slice(0, 7)));
    const detail = all('h2, h3').find(h => label(h).startsWith('Visitor Detail'));
    detail?.closest('section, main > div > div')?.remove();
  }
  if (page === '17') {
    const rows = games.map(g => [g.fullName, g.phone, g.id.slice(0, 8), date(g.createdAt), g.status === 'PLAYING' ? '' : `${g.seconds}s`, g.mistakes, g.status, g.reward?.title || '—']);
    table(rows);
    button('Export CSV').onclick = csv(rows);
  }
  if (page === '13' || page === '15') {
    const main = document.querySelector('main');
    main.style.opacity = 0.6; main.style.pointerEvents = 'none';
    main.insertAdjacentHTML('afterbegin', '<p style="padding:12px;background:#fff3cd;border-radius:8px">Preview of your design: not connected yet.</p>');
  }
}
key ? main().catch(e => { alert(e.message); sessionStorage.clear(); location.reload(); }) : login();
