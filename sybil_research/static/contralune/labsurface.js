/* Contralune • a projected response surface. The two margins are sections
   through the selected input coordinates, drawn against the rear edges. */
(() => {
  'use strict';
  let seq = 0;
  const cap = (x, a, b) => Math.max(a, Math.min(x, b));
  const f = (x) => Math.round((x + 1e-10) * 100) / 100;
  const pct = (x) => '+' + f(x).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '%';
  const lerp = (a, b, t) => a.map((x, i) => x + t * (b[i] - x));
  const ink = '#17232C',
    ocean = '#234B63',
    teal = '#146B6A',
    amber = '#E2A31B',
    pale = '#F6FBFA',
    slate = '#405E6A';
  function shade(z) {
    const colors = [
      [184, 220, 210],
      [107, 190, 180],
      [46, 149, 154],
      [32, 102, 127],
      [24, 56, 85],
    ];
    const t = cap(z * 4, 0, 4),
      i = Math.min(3, Math.floor(t));
    return (
      'rgb(' +
      lerp(colors[i], colors[i + 1], t - i)
        .map(Math.round)
        .join(',') +
      ')'
    );
  }
  const path = (ps, color, width = 1, fill = 'none', extra = '') =>
    '<path d="M' +
    ps.map(([x, y]) => f(x) + ' ' + f(y)).join('L') +
    (fill === 'none' ? '' : 'Z') +
    '" stroke="' +
    color +
    '" stroke-width="' +
    width +
    '" fill="' +
    fill +
    '" ' +
    extra +
    '/>';
  const dot = ([x, y], r, c, s = 'none', b = 1) =>
    '<circle cx="' +
    f(x) +
    '" cy="' +
    f(y) +
    '" r="' +
    r +
    '" fill="' +
    c +
    '" stroke="' +
    s +
    '" stroke-width="' +
    b +
    '"/>';
  const text = ([x, y], s, size = 13, a = 'middle', c = slate, weight = 500, extra = '') =>
    '<text x="' +
    f(x) +
    '" y="' +
    f(y) +
    '" text-anchor="' +
    a +
    '" fill="' +
    c +
    '" font-weight="' +
    weight +
    '" font-size="' +
    size +
    '" ' +
    extra +
    '>' +
    s +
    '</text>';
  const shift = ([x, y], dx, dy) => [x + dx, y + dy];
  window.mountSurface = function mountSurface(el, options = {}) {
    const id = 'ctrSurf' + ++seq,
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    let cut = 20,
      weeks = 6,
      flat = false,
      w = 0,
      h = 0,
      base = '',
      pos,
      fromXY,
      alive = true,
      active = null;
    const value = (x, y) => window.stressValue(50 * x, 1 + 11 * y);
    const peak = value(1, 1);
    svg.setAttribute('role', 'application');
    svg.setAttribute('tabindex', '0');
    svg.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown');
    svg.style.cssText =
      'display:block;width:100%;height:100%;min-width:0;cursor:crosshair;touch-action:none;user-select:none;-webkit-user-select:none;font-family:Commissioner,system-ui,sans-serif;font-variant-numeric:tabular-nums;overflow:visible';
    el.replaceChildren(svg);
    const compact = () => w < 490 || h < 350;
    let X, Y, W, H, Z, U, V, F, G;
    function geometry() {
      const sm = compact();
      X = sm ? 39 : 55;
      Y = sm ? 19 : 31;
      W = w - X - (sm ? 23 : 41);
      H = h - Y - (sm ? 47 : 64);
      U = 0.65 * W;
      V = W - U;
      F = 0.24 * H;
      G = 0.31 * H;
      Z = H - F - G;
    }
    const world = (x, y, z) => [X + x * U + y * V, Y + H - F + x * F - y * G - z * Z];
    const top = (x, y) => world(x, y, value(x, y) / peak);
    const left = (y) => world(0, y, 0);
    const rear = (x) => top(x, 1);
    function three() {
      geometry();
      const sm = compact(),
        ts = sm ? 12 : 13,
        title = sm ? 12 : 14;
      let d = '';
      pos = top;
      // At fixed projected X the surface descends monotonically with weeks.
      // Invert with a short bracketed solve, including clamping to the outline.
      fromXY = (px, py) => {
        const u = cap(px - X, 0, W);
        let lo = Math.max(0, (u - U) / V),
          hi = Math.min(1, u / V);
        for (let i = 0; i < 16; i++) {
          let y = (lo + hi) / 2,
            x = (u - V * y) / U;
          if (top(x, y)[1] > py) lo = y;
          else hi = y;
        }
        let y = (lo + hi) / 2;
        return [(u - V * y) / U, y];
      };
      d += path(
        [world(0, 0, 0), world(0, 1, 0), world(1, 1, 0), world(1, 0, 0)],
        ocean,
        1,
        ocean,
        'opacity=".075"',
      );
      d += path(
        [world(0, 0, 0), world(0, 1, 0), world(0, 1, 1), world(0, 0, 1)],
        'none',
        0,
        '#FBFEFE',
        'opacity=".43"',
      );
      d += path(
        [rear(0), rear(1), shift(rear(1), 0, -F), shift(rear(0), 0, -F)],
        'none',
        0,
        '#FBFEFE',
        'opacity=".43"',
      );
      for (let z = 0; z <= 3; z++) {
        let a = z / 3;
        d += path([world(0, 0, a), world(0, 1, a)], ocean, 0.8, 'none', 'opacity=".23"');
        d += path(
          [shift(rear(0), 0, -F * a), shift(rear(1), 0, -F * a)],
          ocean,
          0.8,
          'none',
          'opacity=".23"',
        );
        d += text(shift(world(0, 0, a), -8, 4), 20 * z + '%', ts, 'end');
      }
      for (let j = 0; j <= 11; j++) {
        let y = j / 11;
        d += path([world(0, y, 0), world(0, y, 1)], ocean, 0.8, 'none', 'opacity=".14"');
        d += path([top(1, y), world(1, y, 0)], ocean, 0.9, 'none', 'opacity=".17"');
      }
      for (let j = 0; j <= 10; j++) {
        let x = j / 10;
        d += path([rear(x), shift(rear(x), 0, -F)], ocean, 0.8, 'none', 'opacity=".14"');
        d += path([top(x, 0), world(x, 0, 0)], ocean, 0.9, 'none', 'opacity=".17"');
      }
      d += path(
        [top(0, 0), top(1, 0), top(1, 1), world(1, 1, 0), world(1, 0, 0)],
        'none',
        0,
        ocean,
        'opacity=".075"',
      );
      d += path(
        [world(0, 0, 0), world(1, 0, 0), world(1, 1, 0)],
        ocean,
        1,
        'none',
        'opacity=".55"',
      );
      // Project adjacent strips with linear gradients along the cost axis.
      let defs = '',
        cells = '';
      const n = 33;
      for (let i = 0; i < n; i++) {
        let y0 = i / n,
          y1 = (i + 1) / n,
          y = (i + 0.5) / n,
          a = top(0, y),
          b = top(1, y),
          gid = id + 's' + i;
        defs +=
          '<linearGradient gradientUnits="userSpaceOnUse" id="' +
          gid +
          '" x1="' +
          f(a[0]) +
          '" y1="' +
          f(a[1]) +
          '" x2="' +
          f(b[0]) +
          '" y2="' +
          f(b[1]) +
          '">';
        for (let j = 0; j <= 8; j++)
          defs +=
            '<stop offset="' + j / 8 + '" stop-color="' + shade(value(j / 8, y) / peak) + '"/>';
        defs += '</linearGradient>';
        let url = 'url(#' + gid + ')';
        cells += path([top(0, y0), top(0, y1), top(1, y1), top(1, y0)], url, 0.95, url);
      }
      d += '<defs>' + defs + '</defs>' + cells;
      for (let i = 0; i <= 25; i++)
        d += path(
          [top(i / 25, 0), top(i / 25, 1)],
          pale,
          i % 5 ? 0.7 : 1,
          'none',
          'opacity="' + (i % 5 ? 0.42 : 0.72) + '"',
        );
      for (let i = 0; i <= 11; i++)
        d += path([top(0, i / 11), top(1, i / 11)], pale, 0.95, 'none', 'opacity=".63"');
      d += path(
        [top(0, 0), top(0, 1), top(1, 1), top(1, 0), top(0, 0)],
        ocean,
        1.1,
        'none',
        'opacity=".58"',
      );
      d += text([X - 26, Y + 4], sm ? 'Cost' : 'Freight cost', title, 'start', ink, 600);
      for (let k of sm || U < 340
        ? [0, 10, 20, 30, 40, 50]
        : [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50]) {
        const p = world(k / 50, 0, 0);
        d += path([p, shift(p, 0, 5)], slate, 0.85);
        d += text(shift(p, 0, sm ? 17 : 21), k + '%', ts);
      }
      for (let k of sm ? [3, 6, 9, 12] : [2, 4, 6, 8, 10, 12]) {
        const p = world(1, (k - 1) / 11, 0);
        d += path([p, shift(p, 4, 3)], slate, 0.85);
        d += text(shift(p, 7, 10), k, ts, 'start');
      }
      const axis = (p, t, dx, dy) =>
        text(
          [0, 0],
          t,
          title,
          'middle',
          ink,
          600,
          'transform="translate(' +
            p.join(' ') +
            ') rotate(' +
            (Math.atan2(dy, dx) * 180) / Math.PI +
            ')"',
        );
      d += axis(shift(world(0.5, 0, 0), 0, sm ? 36 : 46), 'Transit cut', U, F);
      d += axis(shift(world(1, 0.5, 0), sm ? 26 : 33, sm ? 25 : 32), 'Weeks', V, -G);
      return d;
    }
    function flatBase() {
      geometry();
      const sm = compact(),
        ts = sm ? 12 : 13,
        title = sm ? 12 : 14;
      X = sm ? 36 : 51;
      Y = sm ? 27 : 33;
      W = w - X - (sm ? 12 : 25);
      H = h - Y - (sm ? 56 : 64);
      const dx = W / 11,
        dy = H / 12;
      pos = (x, y) => [X + dx * (0.5 + 10 * x), Y + H - dy * (0.5 + 11 * y)];
      fromXY = (px, py) => [
        cap((px - X - dx / 2) / (10 * dx), 0, 1),
        cap((Y + H - dy / 2 - py) / (11 * dy), 0, 1),
      ];
      let d = text([X, Y - 10], 'Weeks', title, 'start', ink, 600);
      for (let j = 0; j < 12; j++) {
        d += text([X - 9, pos(0, j / 11)[1] + 4], j + 1, ts, 'end');
        for (let i = 0; i <= 10; i++) {
          let p = pos(i / 10, j / 11),
            q = value(i / 10, j / 11);
          d +=
            '<rect x="' +
            (p[0] - dx / 2 + 1) +
            '" y="' +
            (p[1] - dy / 2 + 1) +
            '" width="' +
            (dx - 2) +
            '" height="' +
            (dy - 2) +
            '" rx="1.5" fill="' +
            shade(q / peak) +
            '"/>';
          if (dx > 48 && dy > 21)
            d += text(
              shift(p, 0, 4),
              f(q).toFixed(1) + '%',
              ts,
              'middle',
              q > 30 ? pale : ink,
              500,
            );
          else if (dx > 22 && dy > 15)
            d += text(shift(p, 0, 4), Math.round(f(q)), 12, 'middle', q > 30 ? pale : ink, 500);
        }
      }
      for (let i = 0; i <= 10; i += dx < 37 ? 2 : 1)
        d += text([pos(i / 10, 0)[0], Y + H + 19], i * 5 + '%', ts);
      d += text([X + W / 2, Y + H + 42], 'Transit cut', title, 'middle', ink, 600);
      return d;
    }
    function pin() {
      const sm = compact(),
        x = cut / 50,
        y = (weeks - 1) / 11,
        z = value(x, y) / peak,
        p = pos(x, y);
      let d = '';
      const guide = (a, b) => path([a, b], ink, 1.3, 'none', 'stroke-dasharray="4 4" opacity=".8"');
      if (flat) {
        const dx = W / 11,
          dy = H / 12;
        const between = cut % 5 !== 0;
        d += text(
          [X + W, Y - 10],
          (between ? cut + '% cut · ' : '') + 'Freight cost ' + pct(value(x, y)),
          sm ? 13 : 15,
          'end',
          ink,
          650,
        );
        if (between) {
          let lo = pos(Math.floor(cut / 5) / 10, y)[0] - dx / 2;
          d +=
            '<rect x="' +
            lo +
            '" y="' +
            (p[1] - dy / 2) +
            '" width="' +
            2 * dx +
            '" height="' +
            dy +
            '" rx="2" fill="none" stroke="' +
            ink +
            '" stroke-width="2"/>';
          return d + dot(shift(p, 0, -dy / 2), 4, amber, ink, 1.5);
        }
        d +=
          '<rect x="' +
          (p[0] - dx / 2) +
          '" y="' +
          (p[1] - dy / 2) +
          '" rx="2" width="' +
          dx +
          '" height="' +
          dy +
          '" fill="' +
          amber +
          '" stroke="' +
          ink +
          '" stroke-width="2"/>';
        d += text(
          shift(p, 0, 4),
          dx > 48 && dy > 21 ? f(value(x, y)).toFixed(1) + '%' : Math.round(f(value(x, y))),
          sm ? 12 : 13,
          'middle',
          ink,
          700,
        );
        return d;
      } else {
        let a = world(0, 0, value(x, 0) / peak),
          b = world(0, 1, value(x, 1) / peak),
          l = world(0, y, z);
        let u = rear(0),
          v = shift(rear(1), 0, (-F * value(1, y)) / peak),
          r = shift(rear(x), 0, -F * z);
        for (let [start, end, point, anchor] of [
          [a, b, l, left(y)],
          [u, v, r, rear(x)],
        ]) {
          d += path([start, end], teal, 2.1);
          d += path([anchor, point], teal, 1, 'none', 'stroke-dasharray="2 3"');
          d += dot(point, 4, teal, pale, 1.6);
        }
        for (const line of [
          [top(x, 0), top(x, 1)],
          [top(0, y), top(1, y)],
        ]) {
          d += path(line, ink, 3.8, 'none', 'opacity=".58"') + path(line, amber, 2.1);
        }
        d += guide(top(x, 0), world(x, 0, 0)) + guide(top(1, y), world(1, y, 0));
      }
      const width = sm ? 82 : 96,
        height = sm ? 28 : 32;
      let bx = cap(p[0] - width / 2, 2, w - width - 2),
        by = p[1] - height - (sm ? 18 : 23);
      if (p[0] < X + width * 0.6) {
        bx = p[0] + 13;
      }
      if (by < 3) by = p[1] + (sm ? 20 : 30);
      d += path([p, [cap(p[0], bx + 8, bx + width - 8), by + height / 2]], ink, 1.5);
      d += dot(p, sm ? 8 : 9, amber, ink, 2.2) + dot(p, 2.7, ink);
      d +=
        '<rect x="' +
        bx +
        '" y="' +
        by +
        '" width="' +
        width +
        '" height="' +
        height +
        '" fill="' +
        ink +
        '" rx="5"/>';
      d += text(
        [bx + width / 2, by + height / 2 + 5],
        pct(value(x, y)),
        sm ? 14 : 16,
        'middle',
        '#fff',
        650,
      );
      return d;
    }
    function render(force = false) {
      if (!alive) return;
      const width = el.clientWidth || 640,
        height = el.clientHeight || Math.round(width * 0.68);
      if (force || width !== w || height !== h || !base) {
        w = width;
        h = height;
        svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
        base = flat ? flatBase() : three();
        svg.innerHTML = base + '<g></g>';
      }
      svg.lastElementChild.innerHTML = pin();
      svg.setAttribute(
        'aria-label',
        (flat ? 'Heatmap' : 'Stress surface') +
          '. Transit cut ' +
          cut +
          '%, ' +
          weeks +
          ' week' +
          (weeks === 1 ? '' : 's') +
          ', freight cost ' +
          pct(window.stressValue(cut, weeks)) +
          '. Left and right change the cut. Up and down change weeks.',
      );
    }
    function update(c, t, mode) {
      if (Number.isFinite(c)) cut = cap(c, 0, 50);
      if (Number.isFinite(t)) weeks = cap(Math.round(t), 1, 12);
      const previous = flat;
      if (mode !== undefined) flat = !!mode;
      render(previous !== flat);
    }
    function choose(c, t) {
      c = cap(Math.round(c), 0, 50);
      t = cap(Math.round(t), 1, 12);
      if (c === cut && t === weeks) return;
      update(c, t);
      options.onChange?.(cut, weeks);
    }
    function move(e) {
      if (active !== e.pointerId) return;
      let bounds = svg.getBoundingClientRect(),
        px = ((e.clientX - bounds.left) * w) / bounds.width,
        py = ((e.clientY - bounds.top) * h) / bounds.height;
      let [x, y] = fromXY(px, py);
      choose(flat ? Math.round(x * 10) * 5 : x * 50, 1 + 11 * y);
    }
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || active !== null) return;
      active = e.pointerId;
      svg.setPointerCapture(active);
      svg.style.cursor = 'grabbing';
      move(e);
    });
    svg.addEventListener('pointermove', move);
    function end(e) {
      if (e.pointerId === active) {
        active = null;
        svg.style.cursor = 'crosshair';
      }
    }
    for (const evt of ['pointerup', 'pointercancel', 'lostpointercapture'])
      svg.addEventListener(evt, end);
    svg.addEventListener('keydown', (e) => {
      const dx = e.shiftKey || flat ? 5 : 1;
      let nav = {
        ArrowRight: [flat ? Math.floor(cut / 5) * 5 + 5 : cut + dx, weeks],
        ArrowLeft: [flat ? Math.ceil(cut / 5) * 5 - 5 : cut - dx, weeks],
        ArrowUp: [cut, weeks + 1],
        ArrowDown: [cut, weeks - 1],
        Home: [0, weeks],
        End: [50, weeks],
      };
      if (!Object.hasOwn(nav, e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      choose(...nav[e.key]);
    });
    update(options.cut, options.weeks, options.flat);
    const ro = new ResizeObserver(() => render());
    ro.observe(el);
    return {
      update,
      destroy() {
        alive = false;
        ro.disconnect();
        svg.remove();
      },
    };
  };
})();
