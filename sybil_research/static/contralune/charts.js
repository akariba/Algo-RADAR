// Deterministic fixtures. Each daily change and six-week return matches its quote.
function sample(i) {
  let x = 311 * (i + 3),
    next = () => (x = (x * 16807) % 2147483647) / 2147483647 - 0.5;
  const q = quotes[i],
    last = 100 + q[3],
    data = [100];
  for (let k = 1; k <= 90; k++) data.push(data[k - 1] + next() * 2.2);
  const start = data[48],
    end = data[89];
  return data.map((v, k) =>
    k === 90
      ? last
      : 100 + (v - start) + ((k - 48) / 41) * (last / (1 + q[2] / 100) - 100 - (end - start)),
  );
}
const series = quotes.map((q, i) => sample(i));
function spark(n) {
  const d = series[n].slice(-28),
    low = Math.min(...d),
    high = Math.max(...d);
  return `<svg aria-hidden="true" viewBox="0 0 62 25" preserveAspectRatio="none"><polyline fill="none" stroke="${quotes[n][2] >= 0 ? '#146b6a' : '#9b2d4f'}" stroke-linejoin="round" stroke-width="1.5" points="${d.map((x, i) => [(i * 62) / 27, 22 - (19 * (x - low)) / (high - low)].join(',')).join(' ')}"/></svg>`;
}
function pairData(a, b, days, lag) {
  const last = 90 - Math.max(0, -lag);
  return [
    [a, 0],
    [b, lag],
  ].map(([i, k]) => {
    const arr = series[i].slice(last - days - k, last - k + 1);
    return arr.map((v) => (100 * v) / arr[0]);
  });
}
const dateLabel = (i) =>
  new Date(Date.UTC(2026, 5, 12 + i)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
function chart(host, opt) {
  const { a, b, days, lag } = opt;
  const [A, B] = pairData(a, b, days, lag),
    min = Math.floor(Math.min(...A, ...B) / 4) * 4 - 2,
    max = Math.ceil(Math.max(...A, ...B) / 4) * 4 + 2;
  const W = Math.max(270, host.clientWidth),
    H = host.clientHeight || 290;
  const X = (i) => 9 + ((W - 62) * i) / days,
    Y = (y) => 16 + ((H - 53) * (max - y)) / (max - min);
  const line = (d) => d.map((y, i) => X(i) + ',' + Y(y)).join(' ');
  const grid = Array.from({ length: 6 }, (_, i) => min + (i * (max - min)) / 5)
    .map(
      (v) =>
        `<path d="M9 ${Y(v)}H${W - 53}" stroke="#b7c8ce" stroke-dasharray="3 4"/><text x="${W - 45}" y="${Y(v) + 4}">${v.toFixed(1)}</text>`,
    )
    .join('');
  const nt = W > 600 ? 6 : 3;
  const ticks = Array.from(
    { length: nt + 1 },
    (_, i) =>
      `<text x="${X((days * i) / nt)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === nt ? 'end' : 'middle'}">${dateLabel(Math.round(days * (i / nt - 1)) - Math.max(0, -lag))}</text>`,
  ).join('');
  host.innerHTML = `<svg width="100%" height="100%" viewBox="0 0 ${W} ${H}" role="img" aria-label="${quotes[a][0]} and ${quotes[b][0]}, rebased to 100. ${days} days."><g class="axis">${grid}${ticks}</g>
 <polygon fill="#49809122" points="${line(A)} ${line(B).split(' ').reverse().join(' ')}"/>
 ${[A, B].map((d, i) => `<polyline points="${line(d)}" stroke="${i ? '#ad7510' : '#1c536b'}" fill="none" stroke-width="${i ? 2.45 : 2.9}" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${X(days)}" cy="${Y(d[days])}" r="4.5" fill="${i ? '#bf8314' : '#1c536b'}" stroke="#fff" stroke-width="1.6"/>`).join('')}
 <g class="cross"></g></svg><div class="hover" hidden></div>`;
  const cross = host.querySelector('.cross'),
    box = host.querySelector('.hover');
  const point = (e) =>
    Math.max(
      0,
      Math.min(
        days,
        Math.round(((e.clientX - host.getBoundingClientRect().left - 9) * days) / (W - 62)),
      ),
    );
  let down;
  host.onpointerdown = (e) => {
    down = point(e);
    if (opt.shift) host.setPointerCapture(e.pointerId);
  };
  host.onpointermove = (e) => {
    let i = point(e);
    box.hidden = false;
    box.style.left = Math.max(0, Math.min(W - 180, X(i) + 12)) + 'px';
    box.innerHTML = `<b>${dateLabel(i - days - Math.max(0, -lag))}</b><br>${quotes[a][0]} &nbsp; ${A[i].toFixed(2)}<br>${quotes[b][0]} &nbsp; ${B[i].toFixed(2)}`;
    cross.innerHTML = `<path d="M${X(i)} 7V${H - 34}" stroke="#345467" stroke-dasharray="4 3"/>${[A, B].map((d) => `<circle cx="${X(i)}" cy="${Y(d[i])}" r="4" fill="#17232c" stroke="white"/>`).join('')}`;
  };
  host.onpointerup = (e) => {
    let i = point(e);
    if (down != null && i !== down && opt.shift)
      opt.shift(Math.max(-14, Math.min(14, lag + i - down)));
    else if (opt.pin) opt.pin(i);
    down = null;
  };
  host.onpointerleave = () => {
    box.hidden = true;
    cross.innerHTML = '';
  };
}
function legend(a, b, days, lag) {
  const data = pairData(a, b, days, lag);
  return `<div class="chartkey">${[a, b].map((j, i) => `<span><i></i>${quotes[j][0]} <b>${pct(data[i][days] - 100)}</b></span>`).join('')}</div>`;
}
function saveNote(label, details) {
  cache.briefs.unshift({ label, details, story: S.story });
  save();
  toast('Saved to Team on this device');
}
function markets() {
  const opts = (j) =>
    quotes
      .map((q, i) => `<option value="${i}" ${j === i ? 'selected' : ''}>${q[0]}</option>`)
      .join('');
  $('#stage').innerHTML = `<section class="page">
 <div class="pagehead"><h1>Markets</h1><div class="flow"><button class="outline" data-act="store">${icon('bookmark')} Save to Team</button><button class="primary" data-act="post">${icon('git-fork')} Remix</button></div></div>
 <div class="marketlayout"><div><div class="between selection"><div class="flow"><select aria-label="First market" id="a">${opts(S.a)}</select><span>vs</span><select id="b" aria-label="Comparison market">${opts(S.b)}</select></div>
 <div class="seg">${[7, 30, 42, 70].map((n, i) => `<button data-act="period:${n}">${['1W', '1M', '6W', '10W'][i]}</button>`).join('')}</div></div>
 <div id="legend"></div>
 <div class="plot big"></div><div class="under">Rebased to 100 · Change over selected window · Illustrative prices</div>
 <div class="lag"><div class="between"><b>Comparison lag</b><button class="textlink" data-act="zero">Reset</button></div>
 <input id="lag" type="range" min="-14" max="14" value="${S.lag}" aria-label="Comparison lag in days">
 <div class="between"><small>−14 days</small><span id="lagtext"></span><small>+14 days</small></div></div></div>
 <aside class="rightcol"><div class="eyebrow">Market screener</div>
 <div class="phrase">Show <select id="sector" aria-label="Asset group"><option>All markets</option>${[...new Set(quotes.map((q) => q[4]))].map((n) => `<option>${n}</option>`).join('')}</select> with a six-week move over <select aria-label="Minimum absolute move" id="threshold"><option value="0">0%</option><option value="2">2%</option><option value="5" selected>5%</option><option value="10">10%</option></select></div>
 <div class="between"><small>Instrument</small><small>6W change</small></div><div id="screen"></div></aside></div></section>`;
  function draw() {
    $('#legend').innerHTML = legend(S.a, S.b, S.days, S.lag);
    $('#lagtext').innerText =
      S.lag === 0
        ? 'Same dates'
        : quotes[S.b][0] + ' shifted ' + (S.lag > 0 ? '+' : '') + S.lag + ' days';
    $('#lag').value = S.lag;
    $$('[data-act^="period"]').forEach((x) =>
      x.classList.toggle('on', x.dataset.act === 'period:' + S.days),
    );
    chart($('.big'), {
      ...S,
      shift: (n) => {
        S.lag = n;
        draw();
      },
    });
  }
  function filter() {
    $('#screen').innerHTML =
      quotes
        .map((q, i) => [q, i])
        .filter(
          ([q]) =>
            Math.abs(q[3]) > +$('#threshold').value &&
            ($('#sector').value === 'All markets' || $('#sector').value === q[4]),
        )
        .sort(([p], [q]) => q[3] - p[3])
        .map(
          ([q, i]) =>
            `<button class="instrument ${i === S.a ? 'sel' : ''}" data-act="switch:${i}"><span><b>${q[0]}</b><small>${q[1]} ${q[5]}</small></span>${spark(i)}${change(q[3])}</button>`,
        )
        .join('') || '<p>No matching markets. Try a smaller move.</p>';
  }
  function choose(k, i) {
    let other = k === 'a' ? 'b' : 'a';
    if (S[other] === i) S[other] = S[k];
    S[k] = i;
    $('#a').value = S.a;
    $('#b').value = S.b;
    draw();
    filter();
  }
  for (let k of ['a', 'b']) $('#' + k).onchange = (e) => choose(k, +e.target.value);
  $('#sector').onchange = $('#threshold').onchange = filter;
  $('#lag').oninput = (e) => {
    S.lag = +e.target.value;
    draw();
  };
  command = (a, v) => {
    if (a === 'period') S.days = +v;
    if (a === 'zero') S.lag = 0;
    if (a === 'switch') choose('a', +v);
    if (a === 'post') {
      S.remix = true;
      nav(3);
    }
    if (a === 'store')
      saveNote(
        quotes[S.a][0] + ' vs ' + quotes[S.b][0],
        $('#legend').innerText.replaceAll('\n', ' ') +
          ' · ' +
          S.days +
          ' days · Comparison lag ' +
          S.lag +
          ' days.',
      );
    draw();
  };
  const ro = new ResizeObserver(draw);
  ro.observe($('.big'));
  unmount = () => ro.disconnect();
  draw();
  filter();
}
