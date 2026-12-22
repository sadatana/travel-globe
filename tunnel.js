// 写真トンネルのオープニング: 1枚の写真いっぱいの景色 → 写真が宇宙に浮かぶ → 旅の写真の間を飛び抜ける → 写真が集まって球になる → 本物の地球儀に変わる。
// <head> のスクリプトが出すかどうかを決める(tunnel-on)。押す・キー・スクロールでいつでも終わる(index.html の introEnd が opening:skip を出す)。
// 近くを通る写真は plan() が選ぶ(元は opening/chapters.json。追加した場所は自動で入る)、最初の1枚は opening/first-*.jpg、まわりの小さな写真は photos/thumb/atlas.jpg(tools/thumbs.py が作る)。
const root = document.documentElement;
const ov = document.getElementById('tunnel');
const $ = s => ov.querySelector(s);
let ended = false, stopLoop = () => {};

// 演出を終えて地球儀へ渡す。最後のコマは本物の地球儀と同じ位置・大きさなので、そのまま消すだけでつながる
function finish(quick) {
  if (ended) return; ended = true;
  stopLoop();
  root.classList.remove('tunnel-on');
  ov.classList.add('out');
  document.dispatchEvent(new Event(quick ? 'opening:globe' : 'opening:done'));
  setTimeout(() => ov.remove(), 500);
}
document.addEventListener('opening:skip', () => finish(true));
if (root.classList.contains('tunnel-on')) run().catch(err => { console.warn('tunnel opening:', err); if (!ended) { finish(false) } });

// 大きく通り抜ける写真を選ぶ。chapters.json の known に無いもの(あとから追加した場所・試合・お店)が自動で先に入る。
// 顔が大きく写った写真(photos/thumb/atlas.json の ok に無いもの)は選ばない。
function plan(cfg, meta, places, matches, foods, en) {
  const known = new Set(cfg.known), ok = new Set(meta.ok), clear = new Set(meta.clear), cfgOf = id => cfg.chapters.find(c => c.id === id);
  const file = f => f.src.split('/').pop(), isNew = x => !known.has(x.id), newest = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
  const own = p => { const a = p.photos.map(file).filter(n => ok.has(n)); return [...a.filter(n => clear.has(n)), ...a.filter(n => !clear.has(n))] };
  const pick = c => (c ? c.photos : []).filter(n => ok.has(n));

  // 旅: 最初の1枚の箱根のあと、新しく追加した場所 → 前からの場所。全部で8か所まで、あふれたら前からの場所の古い順に外す
  const usable = places.filter(p => p.name !== '名前未設定' && own(p).length), start = usable.filter(p => p.id === 'hakone');
  const added = usable.filter(isNew).sort(newest).slice(0, 8 - start.length);
  const old = usable.filter(p => !isNew(p) && p.id !== 'hakone').sort(newest).slice(0, 8 - start.length - added.length);
  const order = cfg.chapters.map(c => c.id), per = start.length + added.length + old.length > 6 ? 2 : 3;
  const trip = p => {
    const c = cfgOf(p.id), names = pick(c);
    return { id: p.id, glow: c && c.glow, photos: (names.length ? names : own(p)).slice(0, per), name: en && p.name_en || p.name, sub: p.date.replace('-', '.') };
  };
  const trips = [...start.map(trip), ...added.map(trip), ...old.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)).map(trip)];

  // サッカーと食べ物: 新しく追加した試合・お店の1枚目を先に、残りは選んである写真
  const mix = (id, arr, name, sub) => {
    const names = [...arr.filter(isNew).sort(newest).map(p => own(p)[0]).filter(Boolean), ...pick(cfgOf(id))];
    return arr.length && names.length ? [{ id, glow: cfgOf(id).glow, photos: names.slice(0, 3), name, sub }] : [];
  };
  const others = [
    ...mix('soccer', matches, en ? 'Football' : 'サッカー観戦', en ? `${matches.length} matches` : `${matches.length}試合`),
    ...mix('food', foods, en ? 'Food' : '食べ物', en ? `${foods.length} places` : `${foods.length}軒`),
  ];
  return trips.length > 1 ? [...trips.slice(0, -1), ...others, trips[trips.length - 1]] : [...trips, ...others];
}

async function run() {
  const en = root.lang === 'en', mobile = matchMedia('(max-width: 700px)').matches;
  $('.fl-site').textContent = en ? 'Travel Globe' : '旅の地球儀';
  $('.fl-msg').textContent = en ? 'Gathering photos…' : '写真を集めています…';
  scrollTo(0, 0);

  // ---- 読み込み。最初の1枚・小さい写真・近くを通る写真の前半がそろったら始め、残りは飛んでいる間に読む ----
  const giveUp = setTimeout(() => { console.warn('tunnel opening: timeout'); finish(false) }, 15000);
  const t0 = performance.now(), bar = $('.tl-bar i'), pct = $('.fl-pct');
  let got = 0, need = 1;
  const step = p => p.then(v => { got++; const k = Math.min(1, got / need); bar.style.transform = `scaleX(${k})`; pct.textContent = Math.round(k * 100) + '%'; return v });
  const json = u => fetch(u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json() });
  // 写真を読み、大きすぎるものは縮めてから使う(スマホのメモリを節約)
  const photo = async (src, edge) => {
    const r = await fetch(src); if (!r.ok) throw new Error(src + ' ' + r.status);
    const bmp = await createImageBitmap(await r.blob());
    const k = edge / Math.max(bmp.width, bmp.height);
    if (k >= 1) return bmp;
    const small = await createImageBitmap(bmp, { resizeWidth: Math.round(bmp.width * k), resizeHeight: Math.round(bmp.height * k), resizeQuality: 'high' });
    bmp.close(); return small;
  };
  const wide = innerWidth * Math.min(2, devicePixelRatio || 1) > 1300;
  const [THREE, chapters, meta, places, matches, foods] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js'),
    json('opening/chapters.json'), json('photos/thumb/atlas.json'), json('places.json'), json('matches.json'), json('foods.json'),
  ]);
  if (ended) return;

  const list = plan(chapters, meta, places, matches, foods, en);
  const heroes = list.flatMap((c, ch) => c.photos.map(name => ({ name, ch })));
  const EDGE = mobile ? 900 : 1280, FIRST = 7;
  heroes.forEach((h, i) => { h.load = (i < FIRST ? photo('photos/' + h.name, EDGE) : null) });
  need = 2 + Math.min(FIRST, heroes.length);
  const [firstBmp, atlasBmp] = await Promise.all([
    step(photo(wide ? 'opening/first-2400.jpg' : 'opening/first-1080.jpg', 4096)),
    step(photo('photos/thumb/atlas.jpg', 4096)),
    ...heroes.slice(0, FIRST).map(h => step(h.load.catch(() => null))),
  ]);
  if (ended) return;
  heroes.forEach((h, i) => { if (i >= FIRST) h.load = photo('photos/' + h.name, EDGE) });

  // 光の色が決まっていない章は、その章の1枚目の写真の色から作る
  const one = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); one.canvas.width = one.canvas.height = 1;
  for (const c of list) if (!c.glow) {
    const i = Math.max(0, meta.names.indexOf(c.photos[0])), k = atlasBmp.width / (meta.cols * meta.cell) * meta.cell;
    one.drawImage(atlasBmp, i % meta.cols * k, Math.floor(i / meta.cols) * k, k, k, 0, 0, 1, 1);
    c.rgb = [...one.getImageData(0, 0, 1, 1).data].slice(0, 3).map(v => v / 255);
  }

  // ---- 場面。単位は地球の半径 = 100。カメラは +z から原点(地球)へ向かって飛び、最後は本物の地球儀のカメラと同じ 330 の位置で止まる ----
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), lerp = (a, b, x) => a + (b - a) * x;
  const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x) };
  const inOut = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2, out3 = x => 1 - Math.pow(1 - x, 3);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  const R = 100, STOP = 330, V = 280, GAP = 82, SLOW = 2.2;
  const zG = STOP + V * SLOW / 3;                             // ここから減速して写真が集まり始める
  const Z0 = zG + 60 + 175 + (heroes.length - 1) * GAP;       // 出発点
  const GO = 2.1, RAMP = 1;                                    // 飛び始め・加速にかける秒数
  const TG = GO + RAMP / 2 + (Z0 - zG) / V, TR = TG + 2.35, SHRINK = .5, WAVE = .6, FLY = .8, END = TR + WAVE + FLY;
  const camZ = t => {
    if (t < GO) return Z0;
    if (t < GO + RAMP) return Z0 - V * (t - GO) ** 2 / (2 * RAMP);
    if (t < TG) return Z0 - V * (t - GO - RAMP / 2);
    return STOP + (zG - STOP) * (1 - out3(clamp((t - TG) / SLOW)));
  };

  THREE.ColorManagement.enabled = false;                       // 写真の色をそのまま出す
  const cv = $('canvas'), DPR = Math.min(devicePixelRatio || 1, mobile ? 1.75 : 2);
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(DPR); renderer.setClearColor(0, 0);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, 1, 3000);
  const ANI = renderer.capabilities.getMaxAnisotropy();
  const texture = bmp => { const x = new THREE.Texture(bmp); x.flipY = false; x.colorSpace = THREE.NoColorSpace; x.anisotropy = Math.min(8, ANI); x.needsUpdate = true; return x };
  const U = { fog: { value: new THREE.Color('#0a0f1f') }, glow: { value: new THREE.Color() }, bg: { value: 1 }, c: { value: new THREE.Vector2() }, dest: { value: 0 }, res: { value: new THREE.Vector2(1, 1) }, vel: { value: 0 }, star: { value: 1 }, px: { value: DPR }, near: { value: new THREE.Vector2(8, 24) } };

  for (const c of list) {
    c.color = new THREE.Color(c.glow || '#000');
    if (c.rgb) { const h = c.color.setRGB(...c.rgb).getHSL({}); c.color.setHSL(h.h, Math.min(.65, Math.max(.35, h.s * 1.6)), .37) }
  }
  U.glow.value.copy(list[0].color);

  // 背景: 夜空色。飛んでいる章の色が奥からほんのり光る。最後に透けて、下の本物の地球儀が見える
  const bgm = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthTest: false, depthWrite: false,
    vertexShader: 'void main(){gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: `uniform vec3 fog,glow;uniform vec2 c,res;uniform float bg,dest;
      void main(){vec2 p=(gl_FragCoord.xy-c)/res.y;float r=length(p);
       vec3 k=fog+glow*(.34*exp(-r*r*5.)+.1*exp(-r*1.6));
       k+=vec3(.75,.86,1.)*dest*(.9*exp(-r*46.)+.22*exp(-r*11.));
       k+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/160.;
       gl_FragColor=vec4(k,bg);}`,
  }));
  bgm.frustumCulled = false; bgm.renderOrder = -10; scene.add(bgm);

  // 星: 速いほど長い線になる
  const NS = mobile ? 500 : 1000, sp = new Float32Array(NS * 6), se = new Float32Array(NS * 2);
  for (let i = 0; i < NS; i++) {
    const a = rnd() * 6.283, r = 90 + rnd() * 900, z = -500 + rnd() * (Z0 + 400);
    for (let k = 0; k < 2; k++) { sp.set([Math.cos(a) * r, Math.sin(a) * r, z], i * 6 + k * 3); se[i * 2 + k] = k }
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); sg.setAttribute('e', new THREE.BufferAttribute(se, 1));
  const stars = new THREE.LineSegments(sg, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float e;uniform float vel;varying float a;void main(){vec4 p=viewMatrix*vec4(position,1.);p.z-=e*(1.6+vel*26.);a=(1.-e*.8)*smoothstep(1500.,300.,-p.z);gl_Position=projectionMatrix*p;}',
    fragmentShader: 'uniform float star;varying float a;void main(){gl_FragColor=vec4(vec3(.8,.88,1.),a*.6*star);}',
  }));
  stars.frustumCulled = false; scene.add(stars);

  // 近くを通る写真: 細い白ふちのプリント
  const plane = new THREE.PlaneGeometry(1, 1), B = .75;      // 白ふちの幅
  const print = (tex, w, h) => {
    const m = new THREE.Mesh(plane, new THREE.ShaderMaterial({
      uniforms: { ...U, map: { value: tex }, size: { value: new THREE.Vector2(w, h) }, show: { value: 1 } }, transparent: true, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 v;varying float d;varying vec3 n;void main(){v=uv;vec4 p=modelViewMatrix*vec4(position,1.);d=-p.z;n=normalize(mat3(modelViewMatrix)*vec3(0.,0.,1.));gl_Position=projectionMatrix*p;}',
      fragmentShader: `uniform sampler2D map;uniform vec2 size;uniform vec3 fog,glow;uniform float show;uniform vec2 near;varying vec2 v;varying float d;varying vec3 n;
        void main(){vec2 q=v*(size+${(B * 2).toFixed(2)})-${B.toFixed(2)};vec2 uv=q/size;
         float w=fwidth(q.x)+fwidth(q.y);vec2 e=smoothstep(vec2(-w),vec2(w),q)*smoothstep(vec2(-w),vec2(w),size-q);
         vec3 c=texture2D(map,vec2(clamp(uv.x,0.,1.),1.-clamp(uv.y,0.,1.)),smoothstep(260.,620.,d)*2.).rgb;
         if(!gl_FrontFacing)c=vec3(.86);
         c=mix(vec3(.95,.945,.93),c,e.x*e.y);
         c*=.8+.2*smoothstep(.55,.95,abs(n.z));
         c=mix(c,fog+glow*.3,smoothstep(240.,900.,d));
         gl_FragColor=vec4(c,smoothstep(near.x,near.y,d)*show);}`,
    }));
    m.scale.set(w + B * 2, h + B * 2, 1); m.frustumCulled = false; scene.add(m); return m;
  };
  const size = (bmp, area) => { const k = Math.sqrt(area / (bmp.width * bmp.height)); return [bmp.width * k, bmp.height * k] };
  const [fw, fh] = size(firstBmp, 2900);
  const first = print(texture(firstBmp), fw, fh);
  heroes.forEach((h, i) => {
    h.z = Z0 - 175 - i * GAP; h.t0 = 1e9;
    h.a = [-12, 170, 24, 206, -34, 150, 10, 188][i % 8] * Math.PI / 180; h.r = .92 + rnd() * .2;
    h.roll = (rnd() - .5) * .16; h.ph = rnd() * 6;
    h.load.then(bmp => {
      if (ended || !bmp) return;
      const [w, h2] = size(bmp, 2500), x = texture(bmp); renderer.initTexture(x);
      h.mesh = print(x, w, h2); h.mesh.visible = false; h.late = started;
    }).catch(() => {});
  });

  // 小さな写真: 遠くを取り巻き、最後に集まって球になる。球の上では緯度ごとに並ぶ
  const n = meta.names.length, gcd = (a, b) => b ? gcd(b, a % b) : a;
  let hop = Math.max(1, Math.round(n * .4)); while (gcd(hop, n) > 1) hop++;   // n と互いに素な間隔で取ると、どの写真も必ず1回は出る
  const tiles = [], ROWS = 13;
  for (let r = 0; r < ROWS; r++) {
    const lat = (-90 + (r + .5) * 180 / ROWS) * Math.PI / 180, k = Math.max(3, Math.round(2 * Math.PI * Math.cos(lat) / (Math.PI / ROWS)));
    for (let j = 0; j < k; j++) tiles.push({ lat, lng: (j + (r % 2) / 2) / k * Math.PI * 2 });
  }
  const NT = tiles.length, TILE = 2 * R * Math.sin(Math.PI / ROWS / 2) * 1.0;
  const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0), M = new THREE.Matrix4();
  const coord = (lat, lng) => { const p = (90 - lat) * Math.PI / 180, q = (90 - lng) * Math.PI / 180; return new THREE.Vector3(Math.sin(p) * Math.cos(q), Math.cos(p), Math.sin(p) * Math.sin(q)) };
  // 地球儀の向き(北緯30度・東経135度が正面)をこの場面の向きに直す回転
  const fz = coord(30, 135), fx = Y.clone().cross(fz).normalize(), fy = fz.clone().cross(fx);
  const qB = new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(fx, fy, fz)).invert();
  const at = new Map();
  for (const [arr, col] of [[places, '#ff7a59'], [matches, '#3fd28b'], [foods, '#ffc23d']])
    for (const p of arr) for (const f of p.photos) at.set(f.src.split('/').pop(), { v: coord(p.lat, p.lng).applyQuaternion(qB), col: new THREE.Color(col) });
  const home = { v: coord(35.5, 139.6).applyQuaternion(qB), col: new THREE.Color('#ff7a59') };
  const cell = new Float32Array(NT * 2), lit = new Float32Array(NT), scol = new Float32Array(NT * 3), spos = new Float32Array(NT * 3), ssz = new Float32Array(NT);
  const inst = new THREE.PlaneGeometry(1, 1);
  tiles.forEach((T, i) => {
    const id = (i * hop) % n;                                   // 同じ場所の写真が固まらないように散らす
    cell[i * 2] = id % meta.cols; cell[i * 2 + 1] = Math.floor(id / meta.cols);
    const nor = new THREE.Vector3(Math.cos(T.lat) * Math.sin(T.lng), Math.sin(T.lat), Math.cos(T.lat) * Math.cos(T.lng));
    const east = Y.clone().cross(nor).normalize();
    T.n = nor; T.q = new THREE.Quaternion().setFromRotationMatrix(M.makeBasis(east, nor.clone().cross(east), nor));
    T.to = at.get(meta.names[id]) || home; T.to.col.toArray(scol, i * 3);
    T.a = i * 2.39996 + rnd() * .5; T.r = 105 + rnd() * 190; T.z = Z0 - 60 - (i + rnd()) / NT * (Z0 - 420); T.s = 22 + rnd() * 20;
    T.tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler((rnd() - .5) * .5 + Math.sin(T.a) * .45, -Math.cos(T.a) * .55 + (rnd() - .5) * .4, (rnd() - .5) * .3));
    T.d = rnd() * .75; T.back = rnd();
  });
  inst.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 2)); inst.setAttribute('lit', new THREE.InstancedBufferAttribute(lit, 1));
  const small = new THREE.InstancedMesh(inst, new THREE.ShaderMaterial({
    uniforms: { ...U, map: { value: texture(atlasBmp) }, grid: { value: new THREE.Vector2(meta.cols, meta.rows) } }, transparent: true, side: THREE.DoubleSide,
    vertexShader: 'attribute vec2 cell;attribute float lit;varying vec2 v,k;varying float d,l;void main(){v=uv;k=cell;l=lit;vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);d=-p.z;gl_Position=projectionMatrix*p;}',
    fragmentShader: `uniform sampler2D map;uniform vec2 grid;uniform vec3 fog,glow;varying vec2 v,k;varying float d,l;
      void main(){vec2 q=clamp(v,.015,.985);vec3 c=texture2D(map,(k+vec2(q.x,1.-q.y))/grid).rgb;
       if(!gl_FrontFacing)c*=.35;
       c=mix(c,fog+glow*.3,smoothstep(380.,1250.,d)*.96);c=mix(c,vec3(1.,.97,.92),l);gl_FragColor=vec4(c,1.);}`,
  }), NT);
  small.frustumCulled = false; small.renderOrder = -4; small.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(small);
  // 裏側の写真や光を隠す、見えない球
  const mask = new THREE.Mesh(new THREE.SphereGeometry(R * .97, 48, 32), new THREE.MeshBasicMaterial({ colorWrite: false }));
  mask.renderOrder = -5; scene.add(mask);
  // 写真が縮んでできた光。撮った場所まで飛んでいく
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(spos, 3)); pg.setAttribute('col', new THREE.BufferAttribute(scol, 3)); pg.setAttribute('sz', new THREE.BufferAttribute(ssz, 1));
  const sparks = new THREE.Points(pg, new THREE.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec3 col;attribute float sz;uniform float px;varying vec3 c;void main(){c=col;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);gl_PointSize=sz*px;}',
    fragmentShader: 'varying vec3 c;void main(){float r=length(gl_PointCoord-.5)*2.;float g=exp(-r*r*5.)*(1.-smoothstep(.8,1.,r));gl_FragColor=vec4(mix(c,vec3(1.),smoothstep(.45,0.,r)*.8)*g,g);}',
  }));
  sparks.frustumCulled = false; sparks.visible = false; scene.add(sparks);

  // ---- 画面の大きさ。最後は本物の地球儀(globe.gl、画角50度)と同じ見え方になるように、中心と焦点距離を合わせていく ----
  let W = 1, H = 1, F0 = 1, F1 = 1, C0 = [0, 0], C1 = [0, 0];
  const resize = () => {
    W = innerWidth; H = innerHeight; renderer.setSize(W, H, false); U.res.value.set(W * DPR, H * DPR);
    F0 = H / 2 / Math.tan((W < H ? 72 : 62) * Math.PI / 360); C0 = [W / 2, H / 2];
    U.near.value.set(...(W < H ? [20, 46] : [8, 24]));                          // 近づきすぎた写真は、ぼやける前に透けて消える
    const b = document.getElementById('globe').getBoundingClientRect();
    F1 = b.height / 2 / Math.tan(25 * Math.PI / 180); C1 = [b.left + b.width / 2, b.top + b.height / 2];
  };
  resize(); addEventListener('resize', resize);
  const lens = k => {
    const f = lerp(F0, F1, k), cx = lerp(C0[0], C1[0], k), cy = lerp(C0[1], C1[1], k), N = cam.near;
    cam.projectionMatrix.makePerspective(-cx / f * N, (W - cx) / f * N, cy / f * N, (cy - H) / f * N, N, cam.far);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    U.c.value.set(cx * DPR, (H - cy) * DPR);
  };

  // ---- 見出し ----
  let shown = -1;
  const cap = $('.tcap');
  const caption = i => {
    if (i === shown) return; shown = i;
    cap.querySelectorAll('span').forEach(x => { x.className = 'off'; setTimeout(() => x.remove(), 350) });
    if (i < 0) return;
    const s = document.createElement('span'), a = document.createElement('b'), b = document.createElement('small');
    a.textContent = list[i].name; b.textContent = list[i].sub; s.append(a, b); cap.append(s);
  };

  // ---- t 秒の場面を作って描く ----
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const TS = TG - 1.05;
  let tPrev = 0;
  function draw(t, hold) {
    const mixK = 1 - Math.exp(-(t - tPrev) * 4); tPrev = t;
    const z = camZ(t), land = W >= H, calm = 1 - ss(TG - .4, TG + 1.4, t), fly = ss(GO, GO + 1.4, t);
    // カメラ: ゆるやかに揺れながら、少し傾いて曲がっていく
    const w = (Z0 - z) / 330, A = fly * calm;
    const x = Math.sin(w * 1.5) * 11 * A, y = Math.sin(w * 1.1 + .6) * 7 * A;
    cam.position.set(x, y, z);
    cam.rotation.set(Math.cos(w * 1.1 + .6) * .03 * A, -Math.cos(w * 1.5) * .06 * A, Math.sin(w * 1.5 + .5) * .07 * A);
    cam.updateMatrixWorld(); cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    lens(inOut(clamp((t - TG + .2) / 2)));
    U.vel.value = t < TG ? clamp((t - GO) / RAMP) : Math.pow(1 - clamp((t - TG) / SLOW), 2);
    U.dest.value = ss(GO, GO + 2, t) * (1 - ss(TG - .2, TG + .9, t));
    U.star.value = 1 - ss(TR - .3, TR + .3, t); U.bg.value = 1 - ss(TR - .1, TR + .55, t);

    // 最初の1枚: 画面いっぱい → 離れて、宇宙に浮かぶ1枚の写真になる
    if (z > Z0 - 175) {
      const near = Math.min(fw * F0 / W, fh * F0 / H) * .97, k = inOut(clamp((t - .9) / 1.7));
      const over = Math.max(0, fh * F0 / near - H) / 2 / F0 * near;             // 上下にはみ出す分だけ、富士山が真ん中に来るようずらせる
      first.position.set(lerp(0, land ? -36 : -13, k), lerp(-Math.min(over, fh * .07), land ? 2 : 6, k), Z0 - lerp(near * (1 + .035 * t), 112, k));
      first.rotation.set(0, (land ? .42 : .3) * k, .035 * k); first.visible = true;
    } else first.visible = false;

    // 近くを通る写真
    let now = -1;
    heroes.forEach((h, i) => {
      const d = z - h.z;
      if (d < 135 && t > GO) now = Math.max(now, h.ch);
      if (!h.mesh) return;
      h.mesh.visible = d > 0 && d < 1000; if (!h.mesh.visible) return;
      if (h.late) { h.t0 = t; h.late = false }                                  // 途中で読み込めた写真はふわっと出す
      h.mesh.material.uniforms.show.value = h.t0 > 1e8 ? 1 : ss(0, .4, t - h.t0);
      const a = land ? h.a : h.a + 1.0, X0 = Math.cos(a) * h.r * (land ? 47 : 25), Y0 = Math.sin(a) * h.r * (land ? 38 : 50);
      h.mesh.position.set(X0, Y0 + Math.sin(t * 1.1 + h.ph) * 1.2, h.z);
      h.mesh.rotation.set(Y0 * .006, -X0 * .0095, h.roll + Math.sin(t * .8 + h.ph) * .03);
    });
    caption(t < GO + .3 ? -1 : t > TG - .2 ? -1 : now);
    if (now >= 0) U.glow.value.lerp(list[now].color, mixK);
    if (t > TG) U.glow.value.lerp(col.set('#1b3a6b'), mixK);

    // 小さな写真 → 球 → 光になって撮った場所へ
    const spin = -(1 - out3(clamp((t - TS) / (TR - TS + .2)))) * 3.4 + hold * .5;
    const qS = q2.setFromAxisAngle(Y, spin).premultiply(qB).clone(), zS = camZ(TS);
    mask.visible = t > TG + .6; sparks.visible = t > TR;
    for (let i = 0; i < NT; i++) {
      const T = tiles[i], g = clamp((t - TS - T.d) / 1.75), e = inOut(g);
      p2.copy(T.n).applyQuaternion(qS); q1.copy(T.q).premultiply(qS);
      let s = T.s, L = 0;
      if (g < 1) {
        // 追い越した写真は、後ろから追いかけてきて前へ流れ込む
        const zs = t > TS && T.z > zS - 30 ? zS + 10 + T.back * 170 : T.z;
        const r2 = Math.hypot(p2.x, p2.y) * R, a2 = Math.atan2(p2.y, p2.x), da = ((a2 - T.a) % 6.2832 + 9.4248) % 6.2832 - 3.1416;
        const er = e * e, ang = T.a + (da + 1.1) * e - 1.1 * er * e, rad = lerp(T.r, r2, er * .6 + e * .4);
        p1.set(Math.cos(ang) * rad, Math.sin(ang) * rad, lerp(zs, p2.z * R, e));
        q1.slerpQuaternions(T.tilt, q1, e); s = lerp(T.s, TILE, e);
      } else p1.copy(p2).multiplyScalar(R * 1.004), s = TILE;
      let sz = 0;
      if (t > TR) {
        // 日本から遠い写真ほど早く縮み、波が日本へ集まっていく
        const u = p2.angleTo(T.to.v), t1 = TR + (1 - clamp(u / 1.9)) * WAVE, k = clamp((t - t1) / SHRINK), f = clamp((t - t1 - SHRINK * .6) / FLY);
        s *= 1 - k * k * (3 - 2 * k); L = k * .85; p1.multiplyScalar(1 + .05 * Math.sin(k * 3.14));
        if (k > .35) {
          const m = inOut(f); q3.setFromUnitVectors(p2, T.to.v); p2.applyQuaternion(q2.identity().slerp(q3, m)).multiplyScalar(R * (1.02 + .16 * Math.sin(m * 3.14) * clamp(u)));
          p2.toArray(spos, i * 3); sz = (mobile ? 14 : 20) * ss(.35, .8, k) * (1 - ss(.88, 1, f));
        }
      }
      ssz[i] = sz; lit[i] = L; sc.setScalar(Math.max(s, .001));
      small.setMatrixAt(i, M.compose(p1, q1, sc));
    }
    small.instanceMatrix.needsUpdate = true; inst.attributes.lit.needsUpdate = true;
    if (sparks.visible) { pg.attributes.position.needsUpdate = true; pg.attributes.sz.needsUpdate = true }
    renderer.render(scene, cam);
  }

  let started = false;
  draw(0, 0);
  await new Promise(r => setTimeout(r, Math.max(0, 700 - (performance.now() - t0))));
  clearTimeout(giveUp);
  if (ended) return;
  started = true; ov.classList.add('live');

  let raf = 0, alive = true, last = 0, t = 0, hold = 0, woke = false;
  stopLoop = () => { alive = false; cancelAnimationFrame(raf); removeEventListener('resize', resize); setTimeout(() => { renderer.dispose(); renderer.forceContextLoss() }, 600) };
  const frame = now => {
    if (!alive) return;
    const dt = Math.min(.1, (now - (last || now)) / 1000); last = now;   // 別のタブから戻ったときに飛ばない
    // 地球儀の準備がまだなら、写真の球を回しながら待つ(最長8秒)
    if (t + dt >= TR - .15 && t < TR - .1 && !root.classList.contains('globe-ready') && hold < 8) hold += dt; else t += dt;
    if (!woke && t > TR - 1) { woke = true; document.dispatchEvent(new Event('opening:globe')) }
    draw(Math.min(t, END), hold);
    if (t >= END) { finish(false); return }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}
