function calendar() {
  let ring,
    list = false;
  $('#stage').innerHTML = `<section class="page">
 <div class="pagehead"><h1>Calendar</h1><div class="seg"><button class="on" data-act="orbit">${icon('orbit', 17)}Orbit</button><button data-act="list">${icon('list', 17)}List</button></div></div>
 <div class="duo calendar"><div><div class="between"><div class="flow">${btn('prev', 'chevron-left', 'Previous month')}<h3 id="month"></h3>${btn('next', 'chevron-right', 'Next month')}</div><button class="outline" data-act="today">Story date</button></div>
 <div id="ring"></div><div class="key"><i></i>Scheduled release <i></i> Selected day</div>
 <div id="cList"></div></div><aside class="rightcol" id="day"></aside></div></section>`;
  function date() {
    return new Date(Date.UTC(S.year, S.month, S.day));
  }
  function days() {
    return new Date(Date.UTC(S.year, S.month + 1, 0)).getUTCDate();
  }
  function matching() {
    return S.month === 5 && S.year === 2026 ? releases : [];
  }
  function showDay() {
    const rows = matching().filter((r) => r.day === S.day);
    $('#day').innerHTML =
      `<div class="eyebrow">Daily agenda · UTC</div><h2>${date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}</h2>${
        rows
          .map((r) => {
            const id = releases.indexOf(r);
            return `<article class="release"><div class="between"><time>${r.time} UTC</time>${btn('remind:' + id, cache.reminders.includes(id) ? 'bookmark-check' : 'bookmark', cache.reminders.includes(id) ? 'Remove from saved' : 'Save event')}</div>
   <h3>${r.title}</h3><p>${r.source}</p><button class="textlink" data-act="event:${r.story}">${icon('map-pin', 15)} ${stories[r.story].place}</button></article>`;
          })
          .join('') ||
        '<p>No sample releases on this day.</p><button class="outline" data-act="nextEvent">Next release in sample</button>'
      }`;
    $$('#cList button').forEach((b) =>
      b.classList.toggle('sel', b.dataset.act === 'pick:' + S.day),
    );
  }
  function draw() {
    ring?.destroy();
    const data = matching();
    $('#month').textContent = date().toLocaleDateString('en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    });
    const counts = {};
    for (const r of data) counts[r.day] = (counts[r.day] || 0) + 1;
    $('#ring').hidden = $('.key').hidden = list;
    $('#cList').hidden = !list;
    $('[data-act="orbit"]').classList.toggle('on', !list);
    $('[data-act="list"]').classList.toggle('on', list);
    if (list)
      $('#cList').innerHTML =
        data
          .map(
            (r) =>
              `<button class="result" data-act="pick:${r.day}"><b>Jun ${pad(r.day)}</b> ${r.time} <span>${r.title}</span></button>`,
          )
          .join('') || '<p>Sample releases cover June 2026. Choose Story date to return.</p>';
    else
      ring = mountRing($('#ring'), {
        day: S.day,
        days: days(),
        month: date().toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }),
        year: S.year,
        counts,
        onChange: (d) => {
          S.day = d;
          showDay();
        },
      });
    showDay();
  }
  command = (a, v) => {
    if (a === 'remind') {
      toast(toggle('reminders', +v) ? 'Saved in My workspace' : 'Removed from saved events');
      showDay();
      return;
    }
    if (a === 'pick') {
      S.day = +v;
      showDay();
      if (innerWidth < 820) $('#day').scrollIntoView();
      return;
    }
    if (a === 'prev' || a === 'next') {
      let d = new Date(Date.UTC(S.year, S.month + (a === 'next' ? 1 : -1), 1));
      S.year = d.getUTCFullYear();
      S.month = d.getUTCMonth();
      S.day = Math.min(days(), S.day);
    }
    if (a === 'today' || a === 'nextEvent') {
      S.day =
        a === 'today' ? current().day : (matching().find((r) => r.day > S.day) || releases[0]).day;
      S.month = 5;
      S.year = 2026;
    }
    if (a === 'list' || a === 'orbit') list = a === 'list';
    draw();
  };
  unmount = () => ring?.destroy();
  draw();
}
const money = (n) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(n);
function lab() {
  if (S.story !== 0) {
    setStory(0);
    mountControls();
  }
  let flat = innerWidth < 700;
  $('#stage').innerHTML = `<section class="page">
 <div class="pagehead"><h1>Quant Lab</h1><div class="flow"><button class="outline" data-act="method">${icon('info')} Method</button><button class="primary" data-act="savemodel">${icon('bookmark')} Save to Team</button></div></div>
 <div class="duo"><div>
 <div class="between"><h2>Freight cost sensitivity</h2><div class="seg"><button data-act="3d">${icon('box', 16)}3D</button><button data-act="2d">${icon('layout-grid', 16)}Flat</button></div></div>
 <div id="surface"></div>
 <div class="under">Illustrative model · 51 cuts × 12 durations · Drag the point to test a different scenario.</div>
 </div><aside class="rightcol lab">
 <div class="eyebrow">Scenario inputs</div>
 <div class="between"><label for="cut">Transit cut</label><b id="cutout"></b></div>
 <input id="cut" type="range" min="0" max="50" value="${S.cut}">
 <div class="between"><label for="weeks">Duration</label><b id="weeksout"></b></div>
 <input id="weeks" type="range" min="1" max="12" value="${S.weeks}">
 <div class="between"><label for="amount">Freight budget ($)</label><input id="amount" type="number" min="0" max="10000000000" value="${S.amount}"></div>
 <div class="between"><label for="fraction">Exposed share</label><b id="fractionout"></b></div>
 <input id="fraction" type="range" min="0" max="100" value="${S.fraction}">
 <div id="outcome"></div><button class="textlink" data-act="reset">${icon('rotate-ccw', 16)} Reset inputs</button></aside></div></section>`;
  let chart;
  function redraw() {
    $('[data-act="3d"]').classList.toggle('on', !flat);
    $('[data-act="2d"]').classList.toggle('on', flat);
    for (let k of ['cut', 'weeks', 'fraction']) {
      $('#' + k + 'out').textContent =
        S[k] + (k === 'weeks' ? (S[k] === 1 ? ' week' : ' weeks') : '%');
      $('#' + k).value = S[k];
    }
    const rate = stressValue(S.cut, S.weeks),
      extra = (S.amount * S.fraction * rate) / 10000;
    $('#outcome').innerHTML =
      `<div class="eyebrow">Additional freight cost</div><h2>${money(extra)}</h2><div>${pct(rate)} on ${money((S.amount * S.fraction) / 100)} of exposed spend</div>`;
    chart?.update(S.cut, S.weeks, flat);
  }
  chart = mountSurface($('#surface'), {
    cut: S.cut,
    weeks: S.weeks,
    flat,
    onChange: (cut, weeks) => {
      S.cut = cut;
      S.weeks = weeks;
      redraw();
    },
  });
  for (let k of ['cut', 'weeks', 'amount', 'fraction'])
    $('#' + k).oninput = (e) => {
      S[k] = Math.max(0, Math.min(+e.target.value, +e.target.max));
      if (k === 'amount' && +e.target.value !== S[k]) e.target.value = S[k];
      redraw();
    };
  command = (a) => {
    if (a === 'reset') {
      Object.assign(S, { cut: 20, weeks: 6, amount: 2000000, fraction: 40 });
      $('#amount').value = S.amount;
    }
    if (a === '3d' || a === '2d') flat = a === '2d';
    if (a === 'method')
      popup(
        'Stress assumptions',
        '<p>Freight increase (%) = transit cut (%) × (0.30 + 0.075 × weeks). The surface shows a synthetic cost response from 0% to 60%.</p><p>Additional cost = budget × exposed share × freight increase. The budget covers the whole scenario period, so duration is applied only once.</p><p>These are hypothetical sensitivities with zero historical observations. They assume no contract offsets or change in demand.</p>',
      );
    if (a === 'savemodel') {
      cache.model = { cut: S.cut, weeks: S.weeks, amount: S.amount, fraction: S.fraction };
      saveNote(
        'Canal stress · ' + S.cut + '% cut',
        S.weeks +
          ' weeks · ' +
          money(S.amount) +
          ' budget · ' +
          S.fraction +
          '% exposed · ' +
          money((S.amount * S.fraction * stressValue(S.cut, S.weeks)) / 10000) +
          ' additional cost.',
      );
      nav(5);
    }
    redraw();
  };
  unmount = () => chart.destroy();
  redraw();
}
function commons() {
  const s = current(),
    all = [
      {
        by: 'Maya Chen',
        initials: 'MC',
        title: s.id === 0 ? 'Can freight costs lead grain prices?' : s.title,
        body: 'The two lines use a common starting value. Compare the size and timing of their moves before assuming a connection.',
        a: s.a,
        b: s.b,
        days: 42,
        lag: 0,
        key: 'base' + s.id,
      },
      {
        by: 'Omar Karim',
        initials: 'OK',
        title: 'What changes with a seven-day lag?',
        body: 'I shifted the comparison series one week to the right. Timing matters when the markets react on different dates.',
        a: s.a,
        b: s.b,
        days: 42,
        lag: 7,
        key: 'lag' + s.id,
      },
      {
        by: 'Lina Moreau',
        initials: 'LM',
        title: 'A wider view of the same move',
        body: 'I extended the window to ten weeks. The extra observations change the starting point for both lines.',
        a: s.a,
        b: s.b,
        days: 70,
        lag: 0,
        key: 'wide' + s.id,
      },
      ...cache.posts.filter((q) => q.story === s.id),
    ];
  let i = 0,
    ro,
    pin = null;
  function render() {
    ro?.disconnect();
    const p = all[i];
    let replies = cache.comments.filter((c) => c.key === p.key);
    $('#stage').innerHTML =
      `<section class="page"><div class="pagehead"><h1>Commons</h1><button class="primary" data-act="remix">${icon('git-fork')} Remix chart</button></div>
  <div class="duo social"><div class="pile">
  <article class="paper">
   <div class="between"><div class="flow"><span class="avatarSmall">${p.initials}</span><div><b>${p.by}</b><small>${i === 0 ? 'Original study' : i < 3 ? 'Remix of Maya Chen' : esc(p.credit)}</small></div></div>
   <div class="flow">${btn('older', 'chevron-left', 'Previous study')}<small>${i + 1} / ${all.length}</small>${btn('newer', 'chevron-right', 'Next study')}</div></div>
   <h2>${esc(p.title)}</h2><p>${esc(p.body)}</p>${legend(p.a, p.b, p.days, p.lag)}
   <div class="plot socialplot"></div>
   <div class="between foot"><small>${p.days} days · ${p.lag}d lag · Indexed to 100</small><button class="textlink" data-act="inspect">${icon('chart-line', 16)} Open in Markets</button></div>
  </article></div>
  <aside class="rightcol"><div class="eyebrow">Compare studies</div>
  <div class="versions">${all.map((post, j) => `<button class="result ${j === i ? 'sel' : ''}" data-act="version:${j}">${icon('git-fork', 17)}<span>${post.by} <small>${post.days}d · ${post.lag}d lag</small></span>${j === i ? icon('check', 15) : ''}</button>`).join('')}</div>
   <h3>Discussion</h3>
   <p class="reply"><b>Daniel Park</b>Could currency changes explain part of the gap? I would also compare the series in local currency.</p>
   ${replies.map((c) => `<p class="reply"><b>You · ${esc(c.label)}</b>${esc(c.text)}</p>`).join('')}
   <button class="outline" data-act="comment">${icon('message-circle', 17)} <span id="commentlabel">Add comment</span></button>
   <p><small>Select a point on the chart to attach a comment. All edits stay local.</small></p>
  </aside></div></section>`;
    const g = $('.socialplot');
    ro = new ResizeObserver(() =>
      chart(g, {
        ...p,
        pin: (x) => {
          pin = dateLabel(x - p.days - Math.max(0, -p.lag));
          $('#commentlabel').textContent = 'Comment on ' + pin;
        },
      }),
    );
    ro.observe(g);
    let start;
    $('.paper').ontouchstart = (e) => (start = e.touches[0].clientX);
    $('.paper').ontouchend = (e) => {
      let dx = e.changedTouches[0].clientX - start;
      if (Math.abs(dx) > 65) command(dx < 0 ? 'newer' : 'older');
    };
  }
  let fromMarket = false;
  command = (a, v) => {
    const p = all[i];
    if (a === 'older' || a === 'newer' || a === 'version') {
      i = a === 'version' ? +v : (i + (a === 'newer' ? 1 : -1) + all.length) % all.length;
      pin = null;
      render();
    }
    if (a === 'inspect') {
      Object.assign(S, { a: p.a, b: p.b, lag: p.lag, days: p.days });
      nav(1);
    }
    if (a === 'comment')
      popup(
        'Comment on ' + (pin || 'this study'),
        '<textarea id="reply" placeholder="What did you notice?" aria-label="Comment"></textarea><button class="primary" data-act="add">Add locally</button>',
      );
    if (a === 'add') {
      let t = $('#reply').value.trim();
      if (!t) return $('#reply').focus();
      cache.comments.push({ text: t, label: pin || 'Study', key: p.key });
      save();
      closePop();
      pin = null;
      render();
    }
    if (a === 'remix') {
      const base = fromMarket ? S : p;
      popup(
        'Remix this study',
        `<p>${quotes[base.a][0]} and ${quotes[base.b][0]} · ${base.days} days</p><label>Comparison lag <output id="days">${base.lag}</output> days<input type="range" id="newlag" min="-14" max="14" value="${base.lag}"></label><p><label>Your interpretation</label></p><textarea id="reply" aria-label="Your interpretation" placeholder="Explain what changes with this assumption"></textarea><button class="primary" data-act="publish">Add to local Commons</button>`,
      );
      $('#newlag').oninput = (e) => ($('#days').textContent = e.target.value);
    }
    if (a === 'publish') {
      let base = fromMarket ? S : p,
        lag = +$('#newlag').value;
      const post = {
        by: 'You',
        initials: 'AK',
        title: quotes[base.a][0] + ' vs ' + quotes[base.b][0],
        body: $('#reply').value.trim() || 'Testing a ' + lag + ' day shift in the second series.',
        a: base.a,
        b: base.b,
        days: base.days,
        lag,
        key: 'u' + Date.now(),
        story: s.id,
        credit: fromMarket ? 'From Markets' : 'Remix of ' + p.by,
      };
      cache.posts.push(post);
      all.push(post);
      save();
      i = all.length - 1;
      pin = null;
      closePop();
      render();
    }
  };
  $('#modal').onclose = () => (fromMarket = false);
  unmount = () => {
    ro?.disconnect();
    $('#modal').onclose = null;
  };
  render();
  if (S.remix) {
    S.remix = false;
    fromMarket = true;
    command('remix');
  }
}
function team() {
  let now = true,
    ro;
  const s = current(),
    m = cache.model || { cut: 20, weeks: 6, amount: 2000000, fraction: 40 };
  const reviewKey = () => s.id + '-' + now + '-' + cache.briefs.length;
  function render() {
    const key = reviewKey(),
      approved = cache.approval[key],
      items = cache.briefs.filter((it) => it.story === s.id);
    const cut = now ? m.cut : 10,
      rate = stressValue(cut, m.weeks),
      cost = money((m.amount * m.fraction * rate) / 10000);
    $('#stage').innerHTML = `<section class="page">
   <div class="pagehead"><h1>Team space</h1><div class="flow">${icon('lock-keyhole', 15)}<small>Private · This browser</small><button class="primary" data-act="note">${icon('pen-line', 16)} Add note</button></div></div>
   <div class="briefgrid"><article class="brief">
   <div class="between"><span class="eyebrow">Research brief &nbsp; / &nbsp; ${s.place}</span><div class="seg"><button class="${!now ? 'on' : ''}" data-act="past">Last read</button><button class="${now ? 'on' : ''}" data-act="present">Now</button></div></div>
   <h2>${s.id === 0 ? 'How a transit cap changes freight costs' : s.title}</h2>
   <p>${s.id === 0 ? 'For a ' + cut + '% reduction in canal traffic over ' + m.weeks + ' weeks, the model adds <strong>' + cost + '</strong> to the freight budget. The assumption applies to ' + m.fraction + '% of ' + money(m.amount) + ' in planned spend.' : s.summary}</p>
   ${legend(s.a, s.b, now ? 42 : 30, 0)}<div class="plot compact"></div>
   <small>${now ? 42 : 30} days · Indexed to 100 · Illustrative prices</small>
   <h3>Research notes</h3>
   ${items.map((item) => `<div class="note"><strong>${esc(item.label)}</strong><p>${esc(item.details)}</p></div>`).join('') || '<p>Use Add note or save a comparison from Markets.</p>'}
   </article><aside class="rightcol"><div class="eyebrow">Revision history</div><h3>${now ? 'Current view' : 'Previous view'}</h3>
   <div class="revision"><b>${s.id === 0 ? 'Transit assumption' : 'Chart window'}</b><p>${s.id === 0 ? cut + '% reduction · ' + pct(rate) + ' freight cost' : (now ? 42 : 30) + ' days of comparisons'}</p><button data-act="go:${s.id === 0 ? 4 : 1}" class="textlink">${s.id === 0 ? 'Review inputs in Lab' : 'Review in Markets'}</button></div>
   <div class="revision"><b>${s.release}</b><p>${s.source} · Jun ${s.day}</p><button data-act="release" class="textlink">View calendar</button></div>
   <div class="review"><h3>Review</h3>
   <label>Assigned to<select id="assignee">${['Unassigned', 'Me', 'Maya Chen', 'Omar Karim'].map((n) => `<option ${cache.assigned[s.id] === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
   <button class="${approved ? 'outline' : 'primary'}" data-act="approve">${icon(approved ? 'check-check' : 'file-check-2')} ${approved ? 'Approved · Undo' : 'Approve this version'}</button>
   <small>Local review only. No one will be notified.</small></div></aside></div></section>`;
    $('#assignee').onchange = (e) => {
      cache.assigned[s.id] = e.target.value;
      save();
      toast('Assignment saved locally');
    };
    ro?.disconnect();
    const g = $('.compact');
    ro = new ResizeObserver(() => chart(g, { a: s.a, b: s.b, days: now ? 42 : 30, lag: 0 }));
    ro.observe(g);
  }
  command = (a) => {
    if (a === 'present' || a === 'past') {
      now = a === 'present';
      render();
    }
    if (a === 'release') {
      S.month = 5;
      S.year = 2026;
      S.day = s.day;
      nav(2);
    }
    if (a === 'approve') {
      cache.approval[reviewKey()] = !cache.approval[reviewKey()];
      save();
      render();
    }
    if (a === 'note')
      popup(
        'Add research note',
        '<p>Notes are stored only in this browser.</p><textarea id="note" aria-label="Research note" placeholder="What should the team check next?"></textarea><button class="primary" data-act="write">Save note</button>',
      );
    if (a === 'write') {
      let text = $('#note').value.trim();
      if (!text) return $('#note').focus();
      saveNote('Your note', text);
      closePop();
      render();
    }
  };
  unmount = () => ro?.disconnect();
  render();
}
