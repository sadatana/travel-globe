// 国を拡大したとき、キャンピングカーがその旅で巡った順に地図の上を走る演出(tours.json にある国だけ)。
// 使い方: const tour=countryTour({...}); tour.start(旅) で始まり、tour.end() で片づく。写真パネルを開いている間は hold()、閉じたら release()。
// 地図は旅ごとの衛星写真(sky.patch)、車と飛行機は 48 方向ぶんの絵を並べた画像(img/camper.webp, img/plane.webp)。
function countryTour({ world, sky, fig, root, reduce, text, onOpen, onLayout }) {
  const q = s => root.querySelector(s);
  const cv = q('.troute'), cx = cv.getContext('2d'), car = q('.tcar'), sprite = q('.tcar i');
  const card = q('.tcard'), shots = q('.tshots'), bar = q('.tbar'), dots = q('.tdots');
  const DIRS = 48, COLS = 8, STAY = 4.4;
  const smooth = p => p * p * (3 - 2 * p), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  let T = null, legs = [], phase = 'off', at = 0, leg = 0, time = 0, playing = false, held = false, free = false, raf = 0, last = 0;
  let pos = null, dir = 0, by = 'camper', cam = null, trail = 0, shotN = -1, token = 0;

  const km = (a, b) => Math.hypot((a[0] - b[0]) * Math.cos((a[1] + b[1]) * Math.PI / 360), a[1] - b[1]) * 111.2;
  // 飛行機は少し弧を描いて飛ぶ
  const arc = ([a, b]) => Array.from({ length: 41 }, (_, i) => {
    const p = i / 40, k = Math.sin(p * Math.PI) * .13;
    return [a[0] + (b[0] - a[0]) * p + (b[1] - a[1]) * k, a[1] + (b[1] - a[1]) * p - (b[0] - a[0]) * k];
  });
  function prepare(t) {
    legs = [];
    t.stops.forEach((s, i) => (s.route || []).forEach(r => {
      const path = r.by === 'plane' ? arc(r.path) : r.path, len = [0];
      for (let j = 1; j < path.length; j++) len.push(len[j - 1] + km(path[j - 1], path[j]));
      const total = len[len.length - 1], xs = path.map(p => p[0]), ys = path.map(p => p[1]);
      const span = Math.max(Math.max(...ys) - Math.min(...ys), (Math.max(...xs) - Math.min(...xs)) * .75);
      legs.push({ to: i, by: r.by, path, len, total, span, secs: r.by === 'plane' ? 3.8 : clamp(total / 75, 2.6, 5.6) });
    }));
  }
  function along(l, d) {
    let j = 1; while (j < l.len.length - 1 && l.len[j] < d) j++;
    const a = l.path[j - 1], b = l.path[j], k = clamp((d - l.len[j - 1]) / Math.max(1e-6, l.len[j] - l.len[j - 1]), 0, 1);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  }
  const place = i => T.stops[i].place;
  const home = i => { const l = legs.filter(x => x.to === i).pop(); return l ? l.path[l.path.length - 1] : [place(i).lng, place(i).lat] };
  const tall = () => clamp(fig.clientHeight / Math.max(1, fig.clientWidth), 1, 1.35);
  const xy = (p, h = 0) => world.getScreenCoords(p[1], p[0], h);

  // ---- 進み具合: stay(場所で停車) → move(次へ移動) → … → done(一周し終えて全体を見せる) ----
  function arrive(i) {
    at = i; phase = 'stay'; time = 0; by = 'camper'; pos = home(i); trail = legs.filter(l => l.to <= i).length;
    leg = trail; shotN = -1;
    // 飛行機で着いた場所(と出発点)では、車をつぎの行き先へ向けて停める
    const n = legs[leg], was = legs[leg - 1];
    if ((!was || was.by === 'plane') && n) { const a = n.path[0], b = along(n, Math.min(n.total, 60)); dir = Math.atan2(a[1] - b[1], (b[0] - a[0]) * .75) }
    if (reduce) cam = null; paint();
  }
  function depart() {
    if (at >= T.stops.length - 1) { phase = 'done'; playing = false; time = 0; paint(); return }
    if (reduce) { arrive(at + 1); return }
    phase = 'move'; time = 0; trail = leg; by = legs[leg].by; paint();
  }
  function step(dt) {
    if (phase === 'done' || !playing || held) return;
    time += dt;
    if (phase === 'stay') {
      const n = shots.children.length, k = Math.min(n - 1, Math.floor(time / (STAY / n)));
      if (k !== shotN) show(k);
      if (time >= STAY && !reduce) depart();
    } else if (phase === 'move') {
      const l = legs[leg], p = Math.min(1, time / l.secs);
      pos = along(l, smooth(p) * l.total);
      if (p >= 1) {
        leg++; trail = leg;
        if (legs[leg] && legs[leg].to === l.to) { time = 0; by = legs[leg].by; label() } else arrive(l.to);
      }
    }
  }
  const show = k => { shotN = k;[...shots.children].forEach((im, j) => im.classList.toggle('on', j === k)); q('.tsub').textContent = shots.children[k] ? shots.children[k].alt : '' };

  // ---- カメラ: 車を追いかけ、移動の長さに合わせて引いたり寄ったりする ----
  function follow(dt) {
    if (free || held) return;
    let to;
    if (phase === 'done') to = { ...T.view };
    else {
      const l = legs[leg], alt = phase === 'move' ? (l.by === 'plane' ? .3 : clamp(l.span * .062, .1, .2)) : .088;
      to = { lat: pos[1], lng: pos[0], altitude: alt * tall() };
    }
    if (!cam || reduce) cam = reduce ? to : { ...world.pointOfView() };
    const f = 1 - Math.exp(-dt * (phase === 'move' ? 3.2 : 2.6)), z = 1 - Math.exp(-dt * 1.7);
    cam.lat += (to.lat - cam.lat) * f; cam.lng += (to.lng - cam.lng) * f; cam.altitude += (to.altitude - cam.altitude) * z;
    world.pointOfView(cam);
  }

  // ---- 道のりと車を描く ----
  function draw(now) {
    const w = fig.clientWidth, h = fig.clientHeight, r = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r) }
    cx.setTransform(r, 0, 0, r, 0, 0); cx.clearRect(0, 0, w, h); cx.lineJoin = cx.lineCap = 'round';
    // 地球の裏側に回っているときは描かない
    const v = world.pointOfView(), c = T.view, rad = Math.PI / 180;
    const seen = Math.sin(v.lat * rad) * Math.sin(c.lat * rad) + Math.cos(v.lat * rad) * Math.cos(c.lat * rad) * Math.cos((v.lng - c.lng) * rad) > .5;
    car.style.opacity = seen ? 1 : 0; if (!seen) return;
    const line = (pts, plane, done) => {
      cx.beginPath(); pts.forEach((p, i) => { const s = xy(p); i ? cx.lineTo(s.x, s.y) : cx.moveTo(s.x, s.y) });
      if (!done) { cx.setLineDash(plane ? [2, 9] : [6, 7]); cx.strokeStyle = 'rgba(255,255,255,.5)'; cx.lineWidth = 1.8; cx.stroke(); return }
      cx.setLineDash(plane ? [2, 9] : []); cx.strokeStyle = 'rgba(10,15,31,.55)'; cx.lineWidth = 7; if (!plane) cx.stroke();
      cx.strokeStyle = plane ? '#ffd9cd' : '#ff7a59'; cx.lineWidth = plane ? 3 : 3.6; cx.stroke();
    };
    legs.forEach((l, i) => { if (i >= trail) line(l.path, l.by === 'plane', false) });
    legs.forEach((l, i) => { if (i < trail) line(l.path, l.by === 'plane', true) });
    let lift = 0;
    if (phase === 'move') {
      const l = legs[leg], p = Math.min(1, time / l.secs), d = smooth(p) * l.total;
      line([...l.path.filter((_, j) => l.len[j] < d), pos], l.by === 'plane', true);
      if (l.by === 'plane') lift = Math.sin(p * Math.PI);
      // 進む向き: 少し先と少し後ろを結ぶ。小さな曲がりで車がぶれないよう、なめらかに向きを変える
      const g = Math.max(4, l.total * .035), a = xy(along(l, Math.max(0, d - g))), b = xy(along(l, Math.min(l.total, d + g)));
      const to = Math.atan2(b.y - a.y, b.x - a.x), k = time < .05 ? 1 : .16;
      dir += Math.atan2(Math.sin(to - dir), Math.cos(to - dir)) * k;
    }
    const s = xy(pos), n = ((Math.round(dir / (Math.PI * 2) * DIRS) % DIRS) + DIRS) % DIRS;
    const run = phase === 'move' && playing && !held && by === 'camper' ? Math.sin(now / 55) * .7 : 0;
    car.style.transform = `translate(${s.x.toFixed(1)}px,${(s.y - lift * 26 + run).toFixed(1)}px) scale(${(1 + lift * .3).toFixed(3)})`;
    car.style.setProperty('--sh', `${(3 + lift * 26).toFixed(0)}px`);
    car.classList.toggle('fly', by === 'plane');
    sprite.style.backgroundPosition = `${(n % COLS) / (COLS - 1) * 100}% ${Math.floor(n / COLS) / (DIRS / COLS - 1) * 100}%`;
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    step(dt); follow(dt); draw(now);
  }

  // ---- 文字とボタン ----
  function label() {
    const go = phase === 'move', i = go ? at + 1 : at, p = place(i), t = text.t, l = legs[leg];
    root.dataset.phase = phase;
    q('.tnum').textContent = phase === 'done' ? '' : go ? t(l.by === 'plane' ? 'tourFly' : 'tourNext') : T.stops[i].end ? t('tourGoal') : `${i + 1} / ${T.count}`;
    q('.tname').textContent = phase === 'done' ? t('tourDone')(T.count) : text.name(p);
    q('.tall').textContent = t('tourPhotos')((p.photos || []).length);
    const b = q('.tplay'), k = phase === 'done' ? 'tourAgain' : playing ? 'tourPause' : 'tourPlay';
    b.dataset.k = k; b.setAttribute('aria-label', t(k)); b.hidden = reduce && phase !== 'done';
    q('.tprev').disabled = at === 0 && phase !== 'move'; q('.tnext').disabled = phase === 'done';
    [...dots.children].forEach((d, j) => { d.classList.toggle('past', j <= at); d.setAttribute('aria-label', text.name(place(j))); j === at && !go && phase !== 'done' ? d.setAttribute('aria-current', 'step') : d.removeAttribute('aria-current') });
    // 飛行機で高く離れている間は名前が重なるので、行き先の名前だけ残す
    fig.classList.toggle('flying', go && l.by === 'plane');
    T.stops.forEach(s => { const e = s.place.group._el; if (e) { e.classList.toggle('here', phase === 'stay' && s.place === p); e.classList.toggle('next', go && s.place === p) } });
  }
  function paint() {
    const i = phase === 'move' ? at + 1 : at, p = place(i), key = i + text.t('tourPlay');
    if (shots.dataset.key !== key) {
      shots.dataset.key = key;
      shots.innerHTML = (T.stops[i].photos || [1]).map(n => p.photos[n - 1]).filter(Boolean).map(f => `<img src="${text.esc(text.src(f))}" alt="${text.esc(text.cap(f) || text.name(p))}" decoding="async">`).join('');
      shotN = -1;
    }
    if (shotN < 0) show(0);
    label();
  }
  const go = i => { free = false; if (i < 0 || i >= T.stops.length) return; arrive(i) };
  q('.tplay').onclick = () => { if (phase === 'done') { cam = null; go(0); playing = !reduce } else playing = !playing; if (playing) { free = false; cam = null } label() };
  q('.tprev').onclick = () => { cam = null; go(phase === 'stay' && time < 1.2 || reduce ? at - 1 : at) };
  q('.tnext').onclick = () => { cam = null; if (phase === 'move') go(at + 1); else if (at === T.stops.length - 1) { free = false; depart() } else { playing = !reduce; free = false; depart() } };
  q('.tx').onclick = () => { const v = T.view; end(); world.pointOfView(v, reduce ? 0 : 1200); onLayout() };
  dots.onclick = e => { const b = e.target.closest('button'); if (b) { cam = null; go([...dots.children].indexOf(b)) } };
  q('.tall').onclick = shots.onclick = () => onOpen(place(phase === 'move' ? at + 1 : at));
  // 地図を自分で動かしたら、いったん止まって自由に見られるようにする(再生を押すと続きから)
  world.controls().addEventListener('start', () => { if (phase !== 'off' && !held) { free = true; playing = false; label() } });

  const image = src => new Promise(ok => { const im = new Image(); im.onload = im.onerror = () => ok(im); im.src = src });
  // t: 旅のデータ, view: 国全体が見えるカメラの位置
  function start(t, view, wait = 1500) {
    end(); const me = ++token;
    T = { ...t, view, count: new Set(t.stops.map(s => s.id)).size };
    prepare(T);
    const ready = Promise.all([image('img/camper.webp'), image('img/plane.webp'), image(text.src(T.stops[0].place.photos[T.stops[0].photos[0] - 1]))]);
    Promise.all([Promise.race([ready, new Promise(r => setTimeout(r, 6000))]), new Promise(r => setTimeout(r, wait))]).then(() => {
      if (me !== token) return;
      dots.innerHTML = T.stops.map(() => '<button type="button"></button>').join('');
      root.hidden = false; cam = null; free = held = false; playing = !reduce; dir = .6; shots.dataset.key = '';
      arrive(0); last = performance.now(); raf = requestAnimationFrame(frame); onLayout();
      requestAnimationFrame(() => root.classList.add('show'));
    });
  }
  function end() {
    token++; cancelAnimationFrame(raf);
    if (T) for (const s of T.stops) if (s.place.group._el) s.place.group._el.classList.remove('here', 'next');
    fig.classList.remove('flying');
    phase = 'off'; T = null; root.hidden = true; root.classList.remove('show');
  }
  return {
    start, end,
    get on() { return phase !== 'off' },
    hold() { if (phase !== 'off') { held = true; root.classList.add('held') } },
    release() { if (held) { held = false; cam = null; root.classList.remove('held') } },
    relabel() { if (phase !== 'off') paint() },
  };
}
