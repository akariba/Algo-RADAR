/* Contralune calendar. The x axis runs right, the viewing edge faces +y.
   All circular geometry is projected from the same tilted plane. */
(() => {
  'use strict';
  let serial = 0;
  const tau = Math.PI * 2;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const n = (x) => Math.round(x * 100) / 100;
  const safe = (s) =>
    String(s).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
    );
  window.mountRing = function mountRing(el, options) {
    const total = clamp(Math.round(+options.days || 30), 1, 31);
    const step = tau / total,
      id = 'cl-orbit-' + ++serial;
    const clampDay = (i) => clamp(Math.round(+i || 1), 1, total);
    const cyc = (i) => 1 + ((((i - 1) % total) + total) % total);
    const count = (day) => Math.max(0, Math.round(+options.counts?.[day] || 0));
    const label = options.month + ' ' + options.year;
    const status = (day) => (count(day) === 1 ? '1 release' : count(day) + ' releases');
    let selected = clampDay(options.day),
      dial = selected;
    let width, height, radius, cx, cy, tilt, compact, wheel, hub;
    let drag = null,
      over = 0,
      anim = 0,
      pending = 0,
      destroyed = false;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    function attr(k, v) {
      svg.setAttribute(k, v);
    }
    attr('width', '100%');
    attr('height', '100%');
    attr('role', 'slider');
    attr('aria-label', 'Release date, ' + label);
    attr('aria-valuemin', 1);
    attr('aria-valuemax', total);
    attr('tabindex', '0');
    attr('aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown Home End');
    attr(
      'style',
      "display:block;cursor:grab;overflow:visible;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;touch-action:none;outline-offset:3px;font-family:'Commissioner',sans-serif;font-variant-numeric:tabular-nums",
    );
    el.appendChild(svg);
    const url = (key) => 'url(#' + id + '-' + key + ')';
    const point = (r, a, z = 0) =>
      n(cx + r * radius * Math.sin(a)) + ' ' + n(cy - r * radius * tilt * Math.cos(a) - z * radius);
    const arc = (r, a, b, z) =>
      'A' +
      n(radius * r) +
      ' ' +
      n(radius * r * tilt) +
      ' 0 ' +
      +(Math.abs(b - a) > Math.PI) +
      ' ' +
      +(b > a) +
      ' ' +
      point(r, b, z);
    const path = (d, fill, attrs = '') => '<path d="' + d + '" fill="' + fill + '" ' + attrs + '/>';
    const line = (d, color, sw, alpha = 1) =>
      path(
        d,
        'none',
        'stroke="' + color + '" stroke-width="' + n(sw) + '" opacity="' + alpha + '"',
      );
    const wedge = (ri, ro, a, b, z) =>
      'M' + point(ro, a, z) + arc(ro, a, b, z) + 'L' + point(ri, b, z) + arc(ri, b, a, z) + 'Z';
    const wall = (r, a, b, base, z) =>
      'M' + point(r, a, z) + arc(r, a, b, z) + 'L' + point(r, b, base) + arc(r, b, a, base) + 'Z';
    const side = (ri, ro, a, base, z) =>
      'M' +
      point(ri, a, z) +
      'L' +
      point(ro, a, z) +
      'L' +
      point(ro, a, base) +
      'L' +
      point(ri, a, base) +
      'Z';
    const ellipse = (r, z, attrs) =>
      '<ellipse cx="' +
      cx +
      '" cy="' +
      n(cy - z * radius) +
      '" rx="' +
      n(radius * r) +
      '" ry="' +
      n(radius * r * tilt) +
      '" ' +
      attrs +
      '/>';
    const fillStops = (colors) =>
      colors
        .map((c, i) => '<stop offset="' + i / (colors.length - 1) + '" stop-color="' + c + '"/>')
        .join('');
    const grad = (name, colors, share = true) =>
      '<linearGradient id="' +
      id +
      '-' +
      name +
      '" ' +
      (share
        ? 'gradientUnits="userSpaceOnUse" x1="' +
          n(cx - radius) +
          '" x2="' +
          n(cx + radius) +
          '" y1="' +
          n(cy - 0.36 * radius) +
          '" y2="' +
          n(cy + 0.36 * radius) +
          '"'
        : 'x1="0%" y1="0%" x2="46%" y2="100%"') +
      '>' +
      fillStops(colors) +
      '</linearGradient>';
    function size() {
      if (destroyed) return;
      const w = Math.round(el.clientWidth),
        h = Math.round(el.clientHeight || w * 0.73);
      if (!w || !h || (width === w && height === h)) return;
      width = w;
      height = h;
      cx = width / 2;
      radius = Math.min(0.469 * width, 0.84 * height);
      tilt = clamp(height / (2 * radius) - 0.126, 0.47, 0.77);
      compact = radius < 212;
      cy = height / 2 - 0.012 * radius;
      attr('viewBox', '0 0 ' + width + ' ' + height);
      let body =
        '<defs>' +
        grad('china', ['#e8efef', '#fdfefd', '#f1f5f4', '#f8faf8', '#d9e3e3']) +
        grad('edge', ['#8ca3a9', '#dce5e5', '#a4b8be', '#799399', '#bdc9ca', '#6a8290']) +
        grad('steel', ['#152833', '#466574', '#234353', '#0c202a', '#475d68', '#10232e']) +
        grad('inside', ['#436174', '#142b39', '#4f707f', '#173343']) +
        grad('gold', ['#ffdc76', '#efb027', '#d8910d'], false) +
        grad('marked', ['#479392', '#197877', '#135557'], false) +
        '<filter id="' +
        id +
        '-ambient" x="-35%" y="-35%" width="180%" height="200%"><feGaussianBlur stdDeviation="' +
        n(radius * 0.046) +
        '"/></filter>' +
        '<filter id="' +
        id +
        '-contact" x="-20%" y="-20%" width="145%" height="155%"><feGaussianBlur stdDeviation="' +
        n(radius * 0.013) +
        '"/></filter>' +
        '</defs>';
      // Contact shadows fall on the same ellipse as the base.
      body += ellipse(
        0.824,
        -0.133,
        'fill="none" stroke="#1b3746" stroke-width="' +
          n(radius * 0.28) +
          '" opacity=".19" filter="' +
          url('ambient') +
          '"',
      );
      body += ellipse(
        0.86,
        -0.106,
        'fill="none" stroke="#162d3a" stroke-width="' +
          n(radius * 0.199) +
          '" opacity=".22" filter="' +
          url('contact') +
          '"',
      );
      body += path(wall(0.984, Math.PI * 0.5, Math.PI * 1.5, -0.102, -0.043), url('steel'));
      body += path(wall(0.617, -Math.PI * 0.5, Math.PI * 0.5, -0.1, -0.027), url('inside'));
      body += line(
        'M' +
          point(0.984, Math.PI * 0.5, -0.084) +
          arc(0.984, Math.PI * 0.5, Math.PI * 1.5, -0.084),
        '#c4d2d3',
        1,
        0.5,
      );
      body += path(wedge(0.617, 0.984, 0, tau - 0.0001, -0.044), '#637c84');
      body += line(
        'M' +
          point(0.617, -Math.PI * 0.5, -0.083) +
          arc(0.617, -Math.PI * 0.5, Math.PI * 0.5, -0.083),
        '#afc5c7',
        0.9,
        0.45,
      );
      svg.innerHTML =
        body +
        '<g data-wheel=""></g><g data-hub="" pointer-events="none" text-anchor="middle" fill="#17232C"></g>';
      wheel = svg.querySelector('[data-wheel]');
      hub = svg.querySelector('[data-hub]');
      paint();
    }
    function tile(day, t, current) {
      const on = day === current,
        focused = over === day && !drag && !on;
      const gap = 0.0025,
        a = t - step * 0.5 + gap,
        b = t + step * 0.5 - gap;
      const z = on ? 0.031 : focused ? 0.017 : 0;
      const ri = 0.612,
        ro = 1;
      const events = count(day);
      let s =
        '<g data-ring-day="' +
        day +
        '"><title>' +
        day +
        ' ' +
        safe(label) +
        ' · ' +
        status(day) +
        '</title>';
      // Recessed ceramic segments, with two radial sides only visible where facing the lens.
      if (Math.sin(a) < 0) s += path(side(ri, ro, a, -0.05, z), on ? '#ae660b' : '#9eb1b6');
      if (Math.sin(b) > 0) s += path(side(ri, ro, b, -0.05, z), on ? '#b57b12' : '#94a9ae');
      if (Math.cos(t) < 0) s += path(wall(ro, a, b, -0.052, z), on ? '#bb7711' : url('edge'));
      else s += path(wall(ri, a, b, -0.046, z), on ? '#9b6811' : '#9baeb1');
      s += path(
        wedge(ri, ro, a, b, z),
        on ? url('gold') : focused ? '#ffffff' : url('china'),
        'stroke="' + (on ? '#ffc644' : '#ffffff') + '" stroke-opacity=".7" stroke-width=".58"',
      );
      s += line(
        'M' + point(ri + 0.003, a, z) + arc(ri + 0.003, a, b, z),
        on ? '#ffdf78' : 'white',
        1.2,
        0.96,
      );
      s += line(
        'M' + point(ro - 0.004, a, z) + arc(ro - 0.004, a, b, z),
        on ? '#ffe593' : '#ffffff',
        1.35,
        0.95,
      );
      s += line(
        'M' + point(0.894, a, z) + arc(0.894, a, b, z),
        on ? '#a56e15' : '#c3d0d1',
        0.84,
        0.85,
      );
      for (let j = -2; j <= 2; j++) {
        const angle = t + (step * j) / 5;
        s += line(
          'M' + point(j ? 0.633 : 0.662, angle, z) + 'L' + point(0.615, angle, z),
          on ? '#694819' : '#466170',
          j ? 0.65 : 1.28,
          j ? 0.55 : 0.95,
        );
      }
      if (events) {
        const l = t - 0.255 * step,
          r = t + 0.255 * step,
          start = 0.926,
          end = 0.99;
        const clearance = clamp(
          0.171 * tilt - (clamp(radius * 0.059, 12, 23) * 0.5 + 3) / radius,
          0.02,
          0.071,
        );
        const level = z + Math.min(1, 0.175 + events * 0.265) * clearance;
        s += path(wedge(start, end, l - 0.008, r + 0.01, z), '#152f41', 'opacity=".23"');
        s += path(side(start, end, Math.sin(t) > 0 ? r : l, z, level), on ? '#855613' : '#174046');
        const near = Math.cos(t) < 0;
        s += path(wall(near ? end : start, l, r, z, level), on ? '#976711' : '#185054');
        s += path(
          wedge(start, end, l, r, level),
          on ? url('gold') : url('marked'),
          'stroke="' + (on ? '#ffebae' : '#79b3b0') + '" stroke-width=".68"',
        );
        // One to three carved ticks on the raised release indicator.
        if (!compact && events <= 3) {
          for (let j = 1; j <= events; j++) {
            const angle = l + ((r - l) * j) / (events + 1);
            s += line(
              'M' + point(0.943, angle, level) + 'L' + point(0.969, angle, level),
              on ? '#674100' : '#e6f4f1',
              0.99,
              0.91,
            );
          }
        }
      } else {
        s += line(
          'M' + point(0.928, t, z) + 'L' + point(0.965, t, z),
          on ? '#664513' : '#9aaeaf',
          1.2,
        );
      }
      const fs = clamp(radius * 0.059, 12, 23) + (on ? 1 : 0);
      s +=
        '<text x="' +
        n(cx + radius * 0.755 * Math.sin(t)) +
        '" y="' +
        n(cy - radius * tilt * 0.772 * Math.cos(t) - z * radius + fs * 0.35) +
        '" text-anchor="middle" font-size="' +
        fs +
        '" font-weight="' +
        (on ? 700 : events ? 600 : 500) +
        '" fill="' +
        (on ? '#132932' : events ? '#142d37' : '#425766') +
        '">' +
        day +
        '</text></g>';
      return s;
    }
    function paint() {
      if (destroyed || !wheel) return;
      const current = cyc(Math.round(dial));
      let list = [];
      for (let d = 1; d <= total; d++) {
        const a = Math.PI + (d - dial) * step;
        list.push({ near: -Math.cos(a), svg: tile(d, a, current) });
      }
      wheel.innerHTML = list
        .sort((a, b) => a.near - b.near)
        .map((t) => t.svg)
        .join('');
      const big = clamp(radius * Math.min(0.251, 0.44 * tilt), 34, 95),
        sm = clamp(radius * 0.047, 12, 18),
        gap = big * 0.4 + sm * 0.99;
      const ty = cy + radius * 0.028;
      hub.innerHTML =
        '<text x="' +
        cx +
        '" y="' +
        n(ty - gap + sm * 0.28) +
        '" font-size="' +
        sm +
        '" letter-spacing="1.75" font-weight="600" fill="#445f69">' +
        safe(label.toUpperCase()) +
        '</text>' +
        '<text x="' +
        cx +
        '" y="' +
        n(ty + big * 0.345) +
        '" letter-spacing="-1.7" font-size="' +
        n(big) +
        '" font-weight="500">' +
        current +
        '</text>' +
        '<text x="' +
        cx +
        '" y="' +
        n(ty + gap + sm * 0.35) +
        '" font-size="' +
        n(sm * 1.08) +
        '" font-weight="500" fill="#195859">' +
        status(current) +
        '</text>';
      attr('aria-valuenow', current);
      attr('aria-valuetext', current + ' ' + label + ', ' + status(current));
    }
    function snap(day, fire = false) {
      if (destroyed) return;
      const next = clampDay(day),
        changed = next !== selected;
      selected = next;
      cancelAnimationFrame(anim);
      const old = dial,
        to = selected + total * Math.round((old - selected) / total);
      const dist = to - old;
      if (motion.matches || Math.abs(dist) < 0.003) {
        dial = selected;
        paint();
      } else {
        const begin = performance.now(),
          duration = 190 + Math.min(290, Math.abs(dist) * 38);
        const frame = (now) => {
          const p = clamp((now - begin) / duration, 0, 1);
          dial = p === 1 ? selected : old + dist * (1 - (1 - p) ** 3);
          paint();
          if (p < 1) anim = requestAnimationFrame(frame);
        };
        anim = requestAnimationFrame(frame);
      }
      if (fire && changed) options.onChange?.(next);
    }
    function local(e) {
      const bounds = svg.getBoundingClientRect();
      const x = ((e.clientX - bounds.left) * width) / bounds.width - cx;
      const y = (((e.clientY - bounds.top) * height) / bounds.height - cy) / tilt;
      return { x, y, a: Math.atan2(x, -y), r: Math.hypot(x, y) / radius };
    }
    const hit = (e) => +(e.target.closest?.('[data-ring-day]')?.getAttribute('data-ring-day') || 0);
    function refresh() {
      if (!pending)
        pending = requestAnimationFrame(() => {
          pending = 0;
          paint();
        });
    }
    function down(e) {
      if (drag || !e.isPrimary || e.button !== 0) return;
      const p = local(e);
      drag = {
        id: e.pointerId,
        x: p.x,
        y: p.y,
        day: hit(e),
        a: p.a,
        center: p.r < 0.48,
        active: false,
      };
      svg.setPointerCapture(e.pointerId);
      svg.style.cursor = 'grabbing';
      over = 0;
    }
    function move(e) {
      if (!drag) {
        const hovered = hit(e);
        if (hovered !== over && e.pointerType === 'mouse') {
          over = hovered;
          refresh();
        }
        return;
      }
      if (e.pointerId !== drag.id) return;
      const p = local(e);
      if (!drag.active && Math.hypot(p.x - drag.x, p.y - drag.y) < 5) return;
      drag.active = true;
      cancelAnimationFrame(anim);
      if (drag.center) dial += (p.x - drag.x) / (radius * 0.8 * step);
      else if (p.r > 0.18)
        dial -= Math.atan2(Math.sin(p.a - drag.a), Math.cos(p.a - drag.a)) / step;
      drag.a = p.a;
      drag.x = p.x;
      drag.y = p.y;
      refresh();
    }
    function end(e) {
      if (!drag || drag.id !== e.pointerId) return;
      const touch = drag;
      drag = null;
      svg.style.cursor = 'grab';
      if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
      if (e.type === 'pointerup') {
        snap(touch.active ? cyc(Math.round(dial)) : touch.day || selected, true);
      } else snap(selected);
    }
    function key(e) {
      const keys = {
        ArrowLeft: cyc(selected - 1),
        ArrowDown: cyc(selected - 1),
        ArrowRight: cyc(selected + 1),
        ArrowUp: cyc(selected + 1),
        Home: 1,
        End: total,
      };
      if (!Object.hasOwn(keys, e.key)) return;
      e.preventDefault();
      over = 0;
      snap(keys[e.key], true);
    }
    function leave() {
      if (!drag && over) {
        over = 0;
        refresh();
      }
    }
    const handlers = {
      pointerdown: down,
      pointermove: move,
      pointerup: end,
      pointercancel: end,
      lostpointercapture: end,
      pointerleave: leave,
      keydown: key,
    };
    Object.entries(handlers).forEach(([ev, fn]) => svg.addEventListener(ev, fn));
    const ro = new ResizeObserver(size);
    ro.observe(el);
    size();
    return {
      update(day) {
        if (!drag && clampDay(day) !== selected) snap(day);
        else if (!anim) refresh();
      },
      destroy() {
        destroyed = true;
        cancelAnimationFrame(anim);
        cancelAnimationFrame(pending);
        ro.disconnect();
        svg.remove();
      },
    };
  };
})();
