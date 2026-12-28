// Shared navigation, local workspace and keyboard commands.
const $ = (q) => document.querySelector(q),
  $$ = (q) => Array.from(document.querySelectorAll(q));
const icon = (key, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${symbols[key] || ''}</svg>`;
const esc = (t) =>
  String(t).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const pct = (n) => (n > 0 ? '+' : '') + Number(n.toFixed(2)) + '%';
const change = (n) => `<span class="${n >= 0 ? 'up' : 'down'}">${pct(n)}</span>`;
const btn = (action, ic, title, cls = 'ib') =>
  `<button class="${cls}" data-act="${action}" title="${title}" aria-label="${title}">${icon(ic)}</button>`;
const pad = (n) => String(n).padStart(2, '0');
const loadLocal = () => {
  try {
    return JSON.parse(localStorage.getItem('cl-studio')) || {};
  } catch {
    return {};
  }
};
let cache = Object.assign(
  {
    notes: [],
    stars: [],
    reminders: [],
    posts: [],
    comments: [],
    briefs: [],
    approval: {},
    assigned: {},
    model: null,
  },
  loadLocal(),
);
const save = () => {
  try {
    localStorage.setItem('cl-studio', JSON.stringify(cache));
  } catch {
    toast('Storage unavailable. Edits will last for this visit.');
  }
};
let toastID;
function toast(text) {
  clearTimeout(toastID);
  $('#notice').textContent = text;
  $('#notice').classList.add('show');
  toastID = setTimeout(() => $('#notice').classList.remove('show'), 3100);
}
const S = {
  story: 0,
  a: 6,
  b: 7,
  lag: 0,
  days: 42,
  day: 12,
  month: 5,
  year: 2026,
  hour: 15,
  cut: 20,
  weeks: 6,
  amount: 2000000,
  fraction: 40,
};
const current = () => stories[S.story];
function setStory(id) {
  const s = stories[id];
  Object.assign(S, { story: id, a: s.a, b: s.b, day: s.day, month: 5, year: 2026, lag: 0 });
}
function popup(title, html) {
  const m = $('#modal');
  m.innerHTML = `<div class="pophead"><h2>${title}</h2>${btn('close', 'x', 'Close')}</div>${html}`;
  if (!m.open) m.showModal();
}
const closePop = () => $('#modal').close();
let activePage,
  unmount = () => {},
  command = () => {};
function nav(index) {
  closePop();
  if (index === activePage) {
    view();
    return;
  }
  location.hash = pages[index].toLowerCase();
}
function mountControls() {
  let n = pages
    .map(
      (p, i) =>
        `<a href="#${p.toLowerCase()}" ${activePage === i ? 'aria-current="page"' : ''}>${icon(pageIcons[i], 19)}${p}</a>`,
    )
    .join('');
  $('#mast').innerHTML =
    `<a class="brand" href="#world"><img src="mark.svg" alt="" width="34">Contralune</a><nav aria-label="Main">${n}</nav>
 <div class="tools">${btn('search', 'search', 'Search pages, markets and events (/)')}
 <button class="work" data-act="workspace">${icon(activePage === 5 ? 'lock-keyhole' : 'globe', 16)}${activePage === 5 ? 'Team space' : 'Public'} ${icon('chevron-down', 14)}</button>
 <button class="avatar" aria-label="My workspace" data-act="account">AK</button></div>`;
  $('#phone').innerHTML = n;
  let ticks = [0, 1, 2, 3, 4, 5]
    .map(
      (i) =>
        `<button data-act="quote:${i}" class="quote"><b>${quotes[i][0]}</b><span>${quotes[i][1]}</span>${change(quotes[i][2])}${spark(i)}</button>`,
    )
    .join('');
  $('#strip').innerHTML =
    activePage === 0
      ? `<div class="tape">${ticks}</div><button class="sample" data-act="sample">${icon('info', 15)} Illustrative data</button>`
      : `<div class="thread"><button data-act="story">${icon(current().icon, 17)}${current().place}</button><span>${current().title}</span></div><button class="sample" data-act="sample">${icon('info', 15)} Illustrative data</button>`;
}
function view() {
  unmount();
  unmount = () => {};
  command = () => {};
  activePage = Math.max(0, pages.map((s) => s.toLowerCase()).indexOf(location.hash.slice(1)));
  document.title = pages[activePage] + ' · Contralune';
  document.body.className = 'page' + activePage;
  mountControls();
  $('#stage').innerHTML = '';
  [world, markets, calendar, commons, lab, team][activePage]();
  window.scrollTo(0, 0);
}
function search() {
  popup(
    'Search',
    `<input type="search" id="query" placeholder="Country, event, market or page" aria-label="Search"><div id="results"></div>`,
  );
  const entries = [
    ...pages.map((p, i) => [p, 'Page', 'go:' + i, pageIcons[i]]),
    ...stories.map((s) => [s.place + ' · ' + s.title, s.category, 'event:' + s.id, s.icon]),
    ...quotes.map(([p], i) => [p, 'Market', 'quote:' + i, 'chart-line']),
  ];
  const show = () => {
    const text = $('#query').value.toLowerCase().trim();
    $('#results').innerHTML =
      entries
        .filter((a) => a.slice(0, 2).join(' ').toLowerCase().includes(text))
        .map(
          ([t, type, act, i]) =>
            `<button class="result" data-act="${act}">${icon(i)}<span>${esc(t)}</span><small>${type}</small></button>`,
        )
        .join('') || '<p>No results. Try shipping or gold.</p>';
  };
  $('#query').oninput = show;
  $('#query').onkeydown = (e) => {
    if (e.key === 'Enter') $('#results button')?.click();
  };
  $('#query').focus();
  show();
}
function toggle(key, val) {
  let set = new Set(cache[key]);
  if (set.has(val)) set.delete(val);
  else set.add(val);
  cache[key] = Array.from(set);
  save();
  return set.has(val);
}
function workspace() {
  popup(
    'My workspace',
    `<p>Changes in this interactive preview stay in this browser.</p><button class="result" data-act="go:0">${icon('globe')}Public research</button><button class="result" data-act="go:5">${icon('lock-keyhole')}Team space</button>
 <h3>Following</h3>${cache.stars.map((id) => `<button class="result" data-act="event:${id}">${icon(stories[id].icon)}${stories[id].title}</button>`).join('') || '<p>Follow a story from the World page to keep it here.</p>'}
 <h3>Saved events</h3>${cache.reminders.map((id) => `<button class="result" data-act="date:${id}">${icon('calendar-days')}Jun ${releases[id].day} · ${releases[id].title}</button>`).join('') || '<p>Your saved calendar releases will appear here.</p>'}`,
  );
}
function act(key, b) {
  const [a, v] = key.split(':');
  let i = +v;
  switch (a) {
    case 'go':
      return nav(i);
    case 'search':
      return search();
    case 'close':
      return closePop();
    case 'account':
    case 'workspace':
      return workspace();
    case 'sample':
      return popup(
        'About this edition',
        '<p>Contralune is an interactive design preview. All stories, prices, time stamps, schedules, people and responses are fictional. The map uses geographic data from Natural Earth and relief from Basemap.</p><p>Charts use seeded sample prices. The stress calculation is a transparent what-if model, with no historical fit or predicted return.</p><p>Drafts and saved items stay in this browser. No posts, assignments, notifications or trades are sent.</p>',
      );
    case 'story':
    case 'event':
      if (a === 'event') setStory(i);
      S.open = true;
      return nav(0);
    case 'date':
      S.month = 5;
      S.year = 2026;
      S.day = releases[i].day;
      return nav(2);
    case 'quote':
      S.a = i;
      if (S.b === i) S.b = i === 0 ? 1 : 0;
      S.lag = 0;
      return nav(1);
    default:
      return command(a, v, b);
  }
}
document.addEventListener('click', (e) => {
  if (e.target === $('#modal') && e.target.getBoundingClientRect) {
    let r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      closePop();
  }
  const b = e.target.closest('[data-act]');
  if (b) act(b.dataset.act, b);
});
window.addEventListener('keydown', (e) => {
  if (e.key === '/' && !$('#modal').open && !e.target.matches('input,textarea,select')) {
    e.preventDefault();
    search();
  } else if (e.key === 'Escape' && !$('#modal').open) command('escape');
});
window.addEventListener('hashchange', () => {
  closePop();
  view();
});
view();
