function world() {
  const el = $('#stage');
  let flat = false,
    routes = true,
    full = false,
    expanded = false,
    filter = 'All topics',
    listAll = false,
    timer;
  const selected = () => stories.filter((s) => filter === 'All topics' || s.category === filter);
  const visible = () => selected().filter((s) => s.minutes <= S.hour * 60);
  el.innerHTML = `<div id="world">
  <aside class="bulletin">
   <div class="section-title"><h1>World</h1><button data-act="filter" class="outline" id="filter">${icon('sliders-horizontal', 16)} All topics</button></div>
   <div class="dateline">Friday, 12 June 2026 <i></i> <span id="clock"></span></div>
   <div class="tabs"><button class="on" data-act="all">Top stories</button><button data-act="following">Following</button></div>
   <div class="news"></div>
  </aside>
  <div class="space">
   <div class="scene">
    <div class="earth"><canvas tabindex="0" aria-label="World event map. Drag to turn, use arrow keys to rotate, plus and minus to zoom. Stories are also listed."></canvas><button hidden class="anchor" data-act="open"></button>
    <div class="chain"></div></div>
    <div class="floatMap"><div class="seg"><button class="on" data-act="sphere">${icon('globe', 16)}3D globe</button><button data-act="flat">${icon('map', 16)}Flat map</button></div>
     ${btn('full', 'maximize', 'Expand map')}</div>
    <div class="maptools">
     ${btn('routes', 'layers', 'Show or hide shipping routes', 'ib lit')}
     <div class="pair">${btn('zin', 'plus', 'Zoom in')}${btn('zout', 'minus', 'Zoom out')}</div>
     ${btn('reset', 'focus', 'Reset globe')}
    </div>
    <div class="legend"><span><i></i>Event</span><span class="routekey"><b></b>Trade route</span></div>
   </div>
   <div class="playback"><button class="play" data-act="play" aria-label="Play day">${icon('play', 16)}</button><div class="timebar">
    <input id="scrub" aria-label="Replay hour UTC" min="0" max="24" type="range" value="${S.hour}"><div>${[0, 4, 8, 12, 16, 20, 24].map((t) => `<span>${pad(t)}:00</span>`).join('')}</div>
    </div><span class="nowtime"></span></div>
  </div>
 </div>`;
  let following = false;
  const feed = () => visible().filter((s) => !following || cache.stars.includes(s.id));
  const globe = mountEarth($('.earth'), {
    events: visible(),
    id: S.story,
    pick: (id) => openStory(id),
  });
  function controlDate() {
    $('.nowtime').innerText = $('#clock').innerText = pad(S.hour) + ':00 UTC';
    $('#scrub').value = S.hour;
    $('#scrub').style.setProperty('--pos', (100 * S.hour) / 24 + '%');
  }
  function setMode() {
    const cx = $('#world');
    cx.classList.toggle('is-open', expanded);
    cx.classList.toggle('is-flat', flat);
    cx.classList.toggle('is-full', full);
    $('[data-act="sphere"]').classList.toggle('on', !flat);
    $('[data-act="flat"]').classList.toggle('on', flat);
    $('[data-act="routes"]').classList.toggle('lit', routes);
    $('.routekey').hidden = !routes || expanded;
    $('.legend').hidden = expanded;
    $('[data-act="full"]').innerHTML = icon(full ? 'minimize' : 'maximize');
    $('[data-act="full"]').setAttribute('aria-label', full ? 'Exit expanded map' : 'Expand map');
    if (expanded) {
      const s = current();
      $('.chain').innerHTML =
        `<button class="ib" data-act="back" aria-label="Close event">${icon('x', 16)}</button>${s.steps.map((v, i) => `<button data-act="step:${i}">${v}</button>`).join('')}`;
    } else $('.chain').innerHTML = '';
  }
  function drawNews() {
    controlDate();
    const s = current(),
      f = feed();
    globe.show(f, s.id);
    if (expanded) {
      $('.news').innerHTML = `<div class="detail">
   <div class="detailbar"><button class="textlink" data-act="back">${icon('list', 16)} All stories</button>
    <button class="textlink" data-act="follow">${icon(cache.stars.includes(s.id) ? 'bookmark-check' : 'bookmark', 17)} ${cache.stars.includes(s.id) ? 'Following' : 'Follow'}</button></div>
   <span class="eyebrow">${s.category} &nbsp; / &nbsp; ${s.place}</span>
   <h2>${s.title}</h2><p>${s.summary}</p>
   <div class="detailquotes">${[s.a, s.b].map((j) => `<button data-act="quote:${j}"><span>${quotes[j][0]}</span>${spark(j)}${change(quotes[j][2])}</button>`).join('')}</div>
   <button class="primary" data-act="go:1">${icon('chart-line')} Compare markets</button>
   <button class="outline" data-act="go:2">${icon('calendar-days')} Release calendar</button>
   <button class="textlink" data-act="go:3">${icon('users-round')} Discuss in Commons</button>
   </div>`;
    } else {
      const first = listAll ? f : f.slice(0, 5);
      $('.news').innerHTML =
        first
          .map(
            (
              s,
            ) => `<button class="story ${s.id === S.story ? 'current' : ''}" data-act="pick:${s.id}">
   <span class="spot">${icon(s.icon, 20)}</span><span class="storytext"><span class="kicker"><span>${s.category}</span> <time>${s.time}</time></span>
   <strong>${s.title}</strong></span></button>`,
          )
          .join('') +
        (f.length > 5
          ? `<button class="showall" data-act="more">${listAll ? 'Show top stories' : 'All ' + f.length + ' stories'} ${icon(listAll ? 'chevron-up' : 'chevron-down', 16)}</button>`
          : '') +
        (!f.length
          ? `<p>${following ? 'No followed stories at this hour. Open a story and select Follow.' : 'No events for this selection yet.'}</p><button class="outline" data-act="clear">Show all stories</button>`
          : '');
    }
  }
  function update() {
    $('.tabs button').classList.toggle('on', !following);
    $('.tabs button:last-child').classList.toggle('on', following);
    $('#filter').innerHTML = icon('sliders-horizontal', 16) + filter;
    setMode();
    drawNews();
  }
  function openStory(id) {
    stop();
    if (!stories[id]) return;
    setStory(id);
    expanded = true;
    full = false;
    $('.news').scrollTop = 0;
    update();
    globe.select(id, true);
    if (window.innerWidth <= 820) $('#world').scrollIntoView({ block: 'start' });
  }
  function back() {
    expanded = false;
    globe.select(S.story, false);
    update();
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    $('.play').innerHTML = icon('play', 16);
    $('.play').setAttribute('aria-label', 'Play day');
  }
  function gotoHour(i) {
    if (expanded) back();
    S.hour = i;
    const f = feed();
    if (f.length && !f.some((t) => t.id === S.story)) setStory(f[0].id);
    drawNews();
  }
  $('#scrub').oninput = (e) => {
    stop();
    gotoHour(+e.target.value);
  };
  command = (a, v) => {
    switch (a) {
      case 'back':
        back();
        break;
      case 'escape':
        if (full) {
          full = false;
          setMode();
        } else if (expanded) back();
        break;
      case 'more':
        listAll = !listAll;
        drawNews();
        if (!listAll) $('.news').scrollTop = 0;
        break;
      case 'pick':
        openStory(+v);
        break;
      case 'open':
        openStory(S.story);
        break;
      case 'follow':
        toast(toggle('stars', S.story) ? 'Story added to Following' : 'Story removed');
        drawNews();
        break;
      case 'following':
      case 'all':
        following = a === 'following';
        expanded = false;
        globe.select(S.story, false);
        listAll = false;
        update();
        break;
      case 'filter':
        popup(
          'Explore by topic',
          `<div class="topics">${['All topics', ...new Set(stories.map((s) => s.category))].map((t, j) => `<button class="result" data-act="topic:${j}">${t === filter ? icon('check') : icon('circle-dot')}${t}</button>`).join('')}</div>`,
        );
        break;
      case 'topic':
      case 'clear':
        closePop();
        following = false;
        filter = ['All topics', ...new Set(stories.map((s) => s.category))][+v] || 'All topics';
        if (a === 'clear') S.hour = 15;
        expanded = false;
        if (visible().length) setStory(visible()[0].id);
        update();
        globe.select(S.story, false);
        break;
      case 'zin':
      case 'zout':
        globe.zoom(a === 'zin' ? 1.25 : 0.8);
        break;
      case 'reset':
        flat = false;
        expanded = false;
        globe.flat(false);
        globe.reset();
        update();
        break;
      case 'full':
        if (expanded) back();
        full = !full;
        setMode();
        break;
      case 'routes':
        routes = !routes;
        globe.routes(routes);
        setMode();
        break;
      case 'sphere':
      case 'flat':
        flat = a === 'flat';
        globe.flat(flat);
        if (expanded) globe.select(S.story, true);
        setMode();
        break;
      case 'step':
        if (v === '0') {
          popup(
            current().place,
            `<p>${current().summary}</p><button class="primary" data-act="go:2">Open calendar</button>`,
          );
        } else if (v === '1') nav(S.story === 0 ? 4 : 2);
        else act('quote:' + (v === '2' ? current().a : current().b));
        break;
      case 'play':
        if (timer) {
          stop();
          break;
        }
        if (S.hour >= 15) gotoHour(0);
        $('.play').innerHTML = icon('pause', 16);
        $('.play').setAttribute('aria-label', 'Pause');
        timer = setInterval(() => {
          gotoHour(S.hour + 1);
          if (S.hour === 24) stop();
        }, 700);
        break;
    }
  };
  unmount = () => {
    clearInterval(timer);
    globe.destroy();
  };
  update();
  if (S.open) {
    S.open = false;
    S.hour = Math.max(S.hour, Math.ceil(current().minutes / 60));
    openStory(S.story);
  }
}
