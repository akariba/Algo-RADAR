// Orthographic globe with an inverse spherical lookup, relief texture and
// elevated shipping routes. Canvas also works on devices without WebGL.
const planetTexture = new Image();
planetTexture.src = 'earth.webp';
let earthPixels;
function mountEarth(host, opt) {
  const cn = host.querySelector('canvas'),
    ctx = cn.getContext('2d');
  const plate = document.createElement('canvas'),
    painter = plate.getContext('2d');
  const PI = Math.PI,
    RAD = PI / 180,
    cos = Math.cos,
    sin = Math.sin;
  let lng = -60,
    lat = 20,
    zoom = 1,
    active = opt.id,
    flat = false,
    split = false,
    routes = true,
    events = opt.events;
  let width,
    height,
    r,
    cx,
    cy,
    ratio,
    dead = false,
    action = 0,
    press,
    settle,
    anchors = [],
    frame = 0;
  const wrap = (l) => ((((l + 540) % 360) + 360) % 360) - 180;
  const marker = host.querySelector('.anchor');
  const project = (x, y, alt = 1) => {
    if (flat) return [cx + (x * r) / 180, cy - (y * r) / 180, 1];
    const k = (x - lng) * RAD,
      b = lat * RAD,
      a = y * RAD,
      z = cos(a) * cos(k);
    return [
      cx + alt * r * cos(a) * sin(k),
      cy - alt * r * (cos(b) * sin(a) - sin(b) * z),
      sin(a) * sin(b) + z * cos(b),
    ];
  };
  function shade(quick) {
    const s = Math.max(
      50,
      Math.round(r * 2 * (quick ? Math.min(0.6, 320 / (2 * r)) : Math.min(ratio, 1550 / (2 * r)))),
    );
    if (plate.width !== s) plate.width = plate.height = s;
    const pixels = painter.createImageData(s, s),
      out = pixels.data;
    const p = sin(lat * RAD),
      q = cos(lat * RAD),
      l = lng * RAD,
      scale = 4096 / (2 * PI);
    for (let j = 0; j < s; j++) {
      let y = 1 - (2 * (j + 0.5)) / s,
        b = 1 - y * y;
      if (b <= 0) continue;
      let edge = Math.sqrt(b);
      for (let i = Math.max(0, Math.floor(((1 - edge) * s) / 2)); i < (s * (1 + edge)) / 2; i++) {
        let x = (2 * (i + 0.5)) / s - 1,
          z = Math.sqrt(b - x * x);
        if (!(z >= 0)) continue;
        let u = ((Math.atan2(x, z * q - y * p) + l + PI) * scale + 4096) & 4095;
        let v = Math.min(2047, (1024 - Math.asin(y * q + z * p) * scale) | 0);
        let a = 4 * (u + 4096 * v),
          d = 4 * (j * s + i);
        let diffuse = Math.max(-0.25, -0.44 * x + 0.57 * y + 0.7 * z);
        let bright = 0.58 + 0.57 * diffuse,
          rim = (1 - z) ** 3.1,
          light = Math.max(0, 1.3 - x + y);
        let atm = light * (rim * 38 + 3);
        out[d] = earthPixels[a] * bright + atm;
        out[d + 1] = earthPixels[a + 1] * bright + atm * 1.14 + 3;
        out[d + 2] = earthPixels[a + 2] * bright + atm * 1.2 + 6;
        out[d + 3] = 255;
      }
    }
    painter.putImageData(pixels, 0, 0);
  }
  function path(pts, stroke, weight, dash = []) {
    ctx.beginPath();
    let prev;
    for (const p of pts) {
      if (p[2] < 0) {
        prev = null;
        continue;
      }
      if (prev) ctx.lineTo(p[0], p[1]);
      else ctx.moveTo(p[0], p[1]);
      prev = p;
    }
    ctx.lineWidth = weight;
    ctx.strokeStyle = stroke;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  function grid() {
    for (let i = -180; i < 180; i += 15)
      path(
        Array.from({ length: 91 }, (_, j) => project(i, j * 2 - 90)),
        '#d7efff38',
        0.63,
      );
    for (let i = -75; i <= 75; i += 15)
      path(
        Array.from({ length: 181 }, (_, j) => project(j * 2 - 180, i)),
        i === 0 ? '#d7efff70' : '#d7efff38',
        i === 0 ? 0.85 : 0.6,
        i === 0 ? [4, 4] : [],
      );
  }
  const circle = (x, y, R, c, b, width = 1) => {
    ctx.beginPath();
    ctx.arc(x, y, R, 0, PI * 2);
    if (c) {
      ctx.fillStyle = c;
      ctx.fill();
    }
    if (b) {
      ctx.strokeStyle = b;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  };
  function trade() {
    // Project a lifted arc between points on the same geographic sphere.
    const routes = [
      [
        [-79.6, 9.1],
        [-122, 37.7],
      ],
      [
        [-79.6, 9.1],
        [-71.6, -33.5],
      ],
      [
        [-79.6, 9.1],
        [-74, 40.71],
      ],
      [
        [-79.6, 9.1],
        [-46.63, -23.55],
      ],
      [
        [-74, 40.71],
        [4.47, 51.92],
      ],
      [
        [4.47, 51.92],
        [18.4, -33.9],
      ],
      [
        [18.4, -33.9],
        [103.85, 1.29],
      ],
      [
        [103.85, 1.29],
        [56.4, 26.5],
      ],
      [
        [139.69, 35.6],
        [103.85, 1.29],
      ],
    ];
    for (let [[x, y], [u, v]] of routes) {
      let pts = Array.from({ length: 64 }, (_, i) => {
        let t = i / 63,
          d = sin(PI * t);
        return project(
          x + t * (u - x) + d * (v - y) * 0.15,
          y + t * (v - y) + d * Math.abs(x - u) * 0.13,
          1 + 0.145 * d,
        );
      });
      path(pts, '#1c374877', 2.45);
      path(pts, '#f8bc47', 1.45);
      let [px, py, w] = pts[24];
      if (w > 0) circle(px, py, 2.1, '#ffecb6');
    }
  }
  function paint(quick = false, reuse = false) {
    if (!earthPixels || !width || dead) return;
    const opened = split && !flat;
    const mobile = width < 570;
    cx = width / 2;
    cy = height / 2;
    r = flat
      ? Math.min(width * 0.485, height * 0.91)
      : Math.min(
          width * (opened ? (mobile ? 0.48 : 0.354) : 0.468),
          height * (opened && mobile ? 0.342 : 0.462),
        ) * zoom;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (flat) {
      ctx.drawImage(planetTexture, cx - r, cy - r / 2, 2 * r, r);
    } else {
      if (!reuse) shade(quick);
      ctx.save();
      ctx.translate(cx, cy + r * 0.944);
      ctx.scale(r, r * 0.078);
      let shadeG = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      shadeG.addColorStop(0, '#1d334486');
      shadeG.addColorStop(0.52, '#1e3c5138');
      shadeG.addColorStop(1, '#35475400');
      ctx.fillStyle = shadeG;
      ctx.fillRect(-1, -1, 2, 2);
      ctx.restore();
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, PI * 2);
      ctx.clip();
      ctx.drawImage(plate, cx - r, cy - r, r * 2, r * 2);
      ctx.restore();
    }
    grid();
    if (routes && !opened) trade();
    marker.hidden = true;
    anchors = [];
    if (opened) {
      const space = mobile ? Math.min(49, height * 0.14) : Math.min(88, width * 0.126);
      const half = document.createElement('canvas');
      half.width = cn.width;
      half.height = cn.height;
      half.getContext('2d').drawImage(cn, 0, 0);
      ctx.clearRect(0, 0, width, height);
      for (let i of [-1, 1]) {
        ctx.save();
        const xx = mobile ? 0 : space * i,
          yy = mobile ? space * i : 0;
        ctx.translate(xx, yy);
        ctx.beginPath();
        ctx.rect(
          mobile ? 0 : cx,
          mobile ? cy : 0,
          mobile ? width : cx * i,
          mobile ? cy * i : height,
        );
        ctx.clip();
        ctx.drawImage(half, 0, 0, width, height);
        let g = ctx.createLinearGradient(
          cx,
          cy,
          cx + (mobile ? 0 : 26 * i),
          cy + (mobile ? 26 * i : 0),
        );
        g.addColorStop(0, '#0e263dd0');
        g.addColorStop(1, '#0e263d00');
        ctx.fillStyle = g;
        ctx.fillRect(
          cx - (mobile ? r : 26),
          cy - (mobile ? 26 : r),
          mobile ? r * 2 : 52,
          mobile ? 52 : 2 * r,
        );
        ctx.restore();
      }
      return;
    }
    for (const event of [...events].sort((a, b) => (a.id === active) - (b.id === active))) {
      let [x, y, z] = project(event.lon, event.lat),
        main = event.id === active;
      if (z < 0.045 || x < 4 || x > width - 4 || y < 7 || y > height - 6) continue;
      if (!main && anchors.some((p) => Math.hypot(p.x - x, p.y - y) < 13)) continue;
      anchors.push({ x, y, id: event.id });
      if (!main) {
        circle(x, y, 7, '#1732464d');
        circle(x, y, 4.4, '#fbfdfc', '#254256', 1.25);
        circle(x, y, 2.2, '#34566a');
      } else {
        circle(x, y, 19, '#ffbc3255', '#ffc04d99', 1);
        circle(x, y, 10, '#ffc03865', '#ffd36b', 1.6);
        circle(x, y, 5.5, '#ffb121', 'white', 2);
        let left = x > width * 0.57;
        let tx = Math.min(width - 72, Math.max(72, x + (left ? -1 : 1) * (mobile ? 64 : 93))),
          ty = y > 76 ? y - 49 : y + 51;
        path(
          [
            [x, y, 1],
            [x + (left ? -1 : 1) * 27, ty, 1],
            [tx, ty, 1],
          ],
          '#ffca55',
          1.7,
        );
        marker.style.left = tx + 'px';
        marker.style.top = ty + 'px';
        marker.hidden = false;
        marker.textContent = event.place;
      }
    }
  }
  function schedule() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        paint(true);
      });
    clearTimeout(settle);
    settle = setTimeout(() => paint(), 115);
  }
  function fit() {
    width = host.clientWidth;
    height = host.clientHeight;
    ratio = Math.min(2, window.devicePixelRatio || 1.25);
    if (!width || !height) return;
    cn.width = Math.round(width * ratio);
    cn.height = Math.round(height * ratio);
    paint();
  }
  const ob = new ResizeObserver(fit);
  ob.observe(host);
  function select(id, open) {
    active = id;
    split = !!open;
    const s = stories[id];
    let x = lng,
      y = lat,
      dx = wrap(s.lon - lng),
      dy = s.lat - lat;
    zoom = 1;
    let t0 = performance.now();
    cancelAnimationFrame(action);
    const shift = (t) => {
      let q =
        window.matchMedia('(prefers-reduced-motion: reduce)').matches || split || flat
          ? 1
          : Math.min(1, (t - t0) / 440);
      let u = q * q * (3 - 2 * q);
      lng = wrap(x + dx * u);
      lat = y + dy * u;
      paint(q < 1);
      if (q < 1) action = requestAnimationFrame(shift);
    };
    action = requestAnimationFrame(shift);
  }
  function nearest(e) {
    const b = cn.getBoundingClientRect();
    return [...anchors]
      .reverse()
      .find((p) => Math.hypot(e.clientX - b.left - p.x, e.clientY - b.top - p.y) < 15);
  }
  cn.onpointerdown = (e) => {
    cancelAnimationFrame(action);
    press = { x: e.clientX, y: e.clientY, a: lng, b: lat };
    cn.setPointerCapture(e.pointerId);
  };
  cn.onpointermove = (e) => {
    if (!press) {
      cn.style.cursor = nearest(e) ? 'pointer' : flat ? 'default' : 'grab';
      return;
    }
    if (flat || split) return;
    let dx = e.clientX - press.x,
      dy = e.clientY - press.y;
    lng = wrap(press.a - (dx * 62) / r);
    lat = Math.max(-85, Math.min(85, press.b + (dy * 62) / r));
    schedule();
  };
  cn.onpointerup = (e) => {
    let small = press && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5;
    press = null;
    if (!small) {
      paint();
      return;
    }
    let p = nearest(e);
    if (p) opt.pick(p.id);
  };
  cn.onpointercancel = () => {
    press = null;
    paint();
  };
  function changeZoom(n) {
    if (!split && !flat) {
      zoom = Math.max(0.65, Math.min(2.8, zoom * n));
      schedule();
    }
  }
  cn.onwheel = (e) => {
    if (!flat && !split && width > 580) {
      e.preventDefault();
      changeZoom(e.deltaY < 0 ? 1.12 : 1 / 1.12);
    }
  };
  cn.onkeydown = (e) => {
    if (split || flat) return;
    switch (e.key) {
      case 'ArrowLeft':
        lng = wrap(lng - 12);
        break;
      case 'ArrowRight':
        lng = wrap(lng + 12);
        break;
      case 'ArrowUp':
        lat = Math.min(85, lat + 12);
        break;
      case 'ArrowDown':
        lat = Math.max(-85, lat - 12);
        break;
      case '+':
      case '=':
        changeZoom(1.2);
        break;
      case '-':
        changeZoom(1 / 1.2);
        break;
      default:
        return;
    }
    e.preventDefault();
    paint();
  };
  planetTexture
    .decode()
    .then(() => {
      if (dead) return;
      if (!earthPixels) {
        const c = document.createElement('canvas');
        c.width = 4096;
        c.height = 2048;
        const g = c.getContext('2d');
        g.drawImage(planetTexture, 0, 0);
        earthPixels = g.getImageData(0, 0, 4096, 2048).data;
      }
      fit();
    })
    .catch(() => {
      if (!dead) toast('Map texture unavailable. The event list is still available.');
    });
  return {
    select,
    zoom: changeZoom,
    reset() {
      cancelAnimationFrame(action);
      lng = -60;
      lat = 20;
      zoom = 1;
      split = false;
      paint();
    },
    flat(value) {
      flat = value;
      split = false;
      paint();
    },
    routes(value) {
      routes = value;
      paint(false, true);
    },
    show(next, id) {
      events = next;
      active = id;
      paint(false, true);
    },
    destroy() {
      dead = true;
      ob.disconnect();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(action);
      clearTimeout(settle);
    },
  };
}
