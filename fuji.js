// 富士山オープニング: 読み込み画面 → 雲海から突き出た富士山 → ぐるぐる回りながら火口へ突入 → 光のトンネルを抜けて宇宙の地球儀へ。
// <head> のスクリプトが出すかどうかを決める(fuji-on)。押す・キー・スクロールでいつでも終わる(index.html の introEnd が fuji:skip を出す)。
// 富士山の地形: 衛星画像 Copernicus Sentinel-2(2025-01-11)、標高 AWS Terrain Tiles。どちらも img/ に同梱。
const root = document.documentElement;
const ov = document.getElementById('fuji');
if (root.classList.contains('fuji-on') && ov) run().catch(err => { console.warn('fuji opening:', err); finish(true); });

let ended = false, stopLoop = () => {};
// 富士山の演出を終えて地球儀のオープニングへ渡す。quick=true なら(失敗・スキップ時)すぐ消す
function finish(quick) {
  if (ended) return; ended = true;
  stopLoop();
  root.classList.remove('fuji-on');
  ov.classList.add('out');
  if (!quick) document.dispatchEvent(new Event('fuji:done'));
  setTimeout(() => ov.remove(), quick ? 450 : 1100);
}
document.addEventListener('fuji:skip', () => finish(true));

async function run() {
  const en = root.lang === 'en';
  const $ = s => ov.querySelector(s);
  $('.fl-site').textContent = en ? 'Travel Globe' : '旅の地球儀';
  $('.fl-msg').textContent = en ? 'Heading to Mt. Fuji…' : '富士山へ向かっています…';
  $('.fc-name').textContent = en ? 'Mt. Fuji' : '富士山';
  scrollTo(0, 0);

  // ---- 1. 読み込み画面: 富士山のシルエットが下から満ちていく ----
  const pct = $('.fl-pct'), fill = $('#flFill');
  let shown = 0, target = 0;
  const parts = { three: 0, sat: 0, dem: 0 }, W = { three: .3, sat: .5, dem: .2 };
  const upd = () => { target = Object.keys(W).reduce((a, k) => a + W[k] * parts[k], 0) };
  const tick = () => {
    shown += (target - shown) * .12; if (target - shown < .002) shown = target;
    pct.textContent = Math.round(shown * 100) + '%';
    fill.setAttribute('y', String(100 - shown * 100));
    if (!ended && shown < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const t0 = performance.now();
  const giveUp = setTimeout(() => finish(true), 15000); // 回線が遅いときは富士山をあきらめて地球儀へ

  const bytes = async (url, key, guess) => {
    const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
    const n = +r.headers.get('content-length') || guess, rd = r.body.getReader(), chunks = [];
    let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; parts[key] = Math.min(.99, got / n); upd(); }
    parts[key] = 1; upd();
    return new Blob(chunks);
  };
  const [THREE, satBlob, demBlob] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js').then(m => { parts.three = 1; upd(); return m }),
    bytes('img/fuji-sat.jpg', 'sat', 680000),
    bytes('img/fuji-dem.png', 'dem', 360000),
  ]);
  if (ended) return;
  const [satBmp, demBmp] = await Promise.all([
    createImageBitmap(satBlob),
    createImageBitmap(demBlob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }),
  ]);

  // 標高(0.1m 単位を R*256+G に入れた PNG)を読む
  const N = demBmp.width, SIZE = 20000, STEP = SIZE / (N - 1);
  const dc = document.createElement('canvas'); dc.width = dc.height = N;
  const dg = dc.getContext('2d', { willReadFrequently: true }); dg.drawImage(demBmp, 0, 0);
  const px = dg.getImageData(0, 0, N, N).data, E = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) E[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / 10;
  // 火口の中心 = 標高 3600m より高い所(お鉢の縁)の真ん中。その真下が火口の底
  let sx = 0, sz = 0, cn = 0;
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (E[r * N + c] > 3600) { sx += c; sz += r; cn++ }
  const cc = Math.round(sx / cn), cr = Math.round(sz / cn);
  const CX = cc * STEP - SIZE / 2, CZ = cr * STEP - SIZE / 2, FLOOR = E[cr * N + cc];

  // ---- three.js の場面 ----
  const cv = $('#fujiCv');
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  const mobile = matchMedia('(max-width: 700px)').matches;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2));
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(40, 1, 8, 160000);
  const SUN = new THREE.Vector3(Math.sin(.45) * Math.cos(.5), Math.sin(.5), Math.cos(.45) * Math.cos(.5)).normalize(); // 南東の朝日
  const HAZE = new THREE.Color('#c9d6e6'), U = {
    sun: { value: SUN }, haze: { value: HAZE }, time: { value: 0 }, fade: { value: 0 },
  };

  // 空: 上は群青、地平線は淡い朝もや、太陽のまわりがやわらかく光る
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(150000, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: U,
    vertexShader: 'varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}',
    fragmentShader: `uniform vec3 sun,haze;varying vec3 vD;
      void main(){vec3 d=normalize(vD);float h=max(d.y,0.);
       vec3 c=mix(haze,vec3(.107,.274,.638),smoothstep(0.,.25,h));c=mix(c,vec3(.015,.073,.319),smoothstep(.2,.9,h));
       float s=max(dot(d,sun),0.);c+=vec3(1.,.86,.6)*(pow(s,900.)*4.+pow(s,24.)*.3+pow(s,4.)*.08);
       gl_FragColor=vec4(c,1.);
       #include <colorspace_fragment>
      }`,
  })));

  // 富士山の地形
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, N - 1, N - 1); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, E[i]);
  geo.computeVertexNormals();
  const sat = new THREE.Texture(satBmp); sat.flipY = false; sat.colorSpace = THREE.SRGBColorSpace; // 上下はシェーダーで合わせる
  sat.anisotropy = renderer.capabilities.getMaxAnisotropy(); sat.needsUpdate = true;
  scene.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { ...U, map: { value: sat } },
    vertexShader: 'varying vec2 vUv;varying vec3 vN,vW;void main(){vUv=uv;vN=normal;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `uniform sampler2D map;uniform vec3 sun,haze;varying vec2 vUv;varying vec3 vN,vW;
      void main(){vec3 t=texture2D(map,vec2(vUv.x,1.-vUv.y)).rgb;
       float l=.78+.42*max(dot(normalize(vN),sun),0.)-.12*(1.-normalize(vN).y);
       vec3 c=t*l;float f=1.-exp(-distance(cameraPosition,vW)/42000.);
       gl_FragColor=vec4(mix(c,haze,f),1.);
       #include <colorspace_fragment>
      }`,
  })));

  // 雲海: 標高 1900m あたりに広がる雲。2枚重ねてふわっとした厚みを出す
  const cloudMat = (a, seed) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: U,
    vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `uniform vec3 sun,haze;uniform float time;varying vec3 vW;
      float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*n(p);p=p*2.03+vec2(${seed}.7,1.3);a*=.5;}return v;}
      void main(){vec2 p=vW.xz/5200.+vec2(time*.012,time*.004);
       float d=fbm(p),e=fbm(p+sun.xz*.05);
       float cover=smoothstep(.2,.5,d+.16);
       float lit=clamp(.82+(d-e)*3.2,.55,1.12);
       vec3 c=mix(vec3(.5,.56,.7),vec3(1.,.97,.92),smoothstep(.3,.75,d))*lit;
       float dist=distance(cameraPosition,vW);
       c=mix(c,haze,1.-exp(-dist/55000.));
       float r=length(vW.xz-vec2(${CX.toFixed(1)},${CZ.toFixed(1)}));
       gl_FragColor=vec4(c,cover*${a.toFixed(2)}*smoothstep(1400.,3200.,r+d*1500.));
       #include <colorspace_fragment>
      }`,
  });
  for (const [alt, a, s] of [[1850, 1, 3], [2050, .45, 7]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(300000, 300000), cloudMat(a, s));
    m.rotation.x = -Math.PI / 2; m.position.y = alt; scene.add(m);
  }

  // ---- カメラの道すじ ----
  const C = new THREE.Vector3(CX, FLOOR, CZ);
  const TA = 2.2, TB = 4.8, TC = 1.5, TD = 1.4;          // 全景 / 周回 / 突入 / トンネル(秒)
  const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x) };
  const io = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  const lerp = (a, b, x) => a + (b - a) * x;
  let D0 = 9000, fov0 = 40;
  const size = () => {
    const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); cam.aspect = w / h;
    // 富士山(雲から上の幅 約11km・高さ 約1.9km)が画面いっぱいになる距離。縦長の画面は横を少し切る
    fov0 = cam.aspect < 1 ? 52 : 40; cam.fov = fov0;
    const v = Math.tan(fov0 * Math.PI / 360), hz = v * cam.aspect;
    D0 = Math.max(1500 / v, Math.min(4300 / hz, 1500 / v * 2.4));
    cam.updateProjectionMatrix();
  };
  size(); addEventListener('resize', size);
  const TH0 = -.38, TURN = Math.PI * 2 * 1.15;
  const P = new THREE.Vector3(), L = new THREE.Vector3(), UP = new THREE.Vector3();
  function shot(t) {
    const tb = t - TA;
    if (t < TA + TB) {
      // 全景でゆっくり寄ってから、ぐるぐる回りながら山頂へ近づく
      const k = io(Math.max(0, tb) / TB), a = t / TA;
      const th = TH0 + .12 * Math.min(1, a) + TURN * k;
      const r = lerp(D0 * lerp(1.12, 1, sm(0, 1, a)), 700, io(sm(0, 1, tb / TB)));
      const y = lerp(lerp(2350, 2500, sm(0, 1, a)), 4500, sm(.05, 1, tb / TB));
      P.set(C.x + Math.sin(th) * r, y, C.z + Math.cos(th) * r);
      L.set(C.x, lerp(cam.aspect < 1 ? 2750 : 2950, FLOOR + 40, sm(.25, 1, tb / TB)), C.z);
      UP.set(0, 1, 0); cam.fov = fov0;
      return 0;
    }
    // 火口へ突入: 加速しながら真下へ、回転しながら落ちていく
    const u = Math.min(1, (t - TA - TB) / TC), th = TH0 + .12 + TURN + u * 2.2;
    const r = 700 * (1 - sm(0, .75, u)), y = lerp(4500, FLOOR + 12, u * u * (1.6 - .6 * u));
    P.set(C.x + Math.sin(th) * r, y, C.z + Math.cos(th) * r);
    L.set(C.x - Math.sin(th) * 30, FLOOR - 300 * u, C.z - Math.cos(th) * 30);
    const w = sm(0, .5, u); UP.set(-Math.sin(th + u * 3) * w, 1 - w, -Math.cos(th + u * 3) * w).normalize();
    cam.fov = lerp(fov0, fov0 + 38, u * u);
    return sm(.62, .95, u);                                 // 画面を暗く
  }

  // ---- 光のトンネル(2D)。抜けた先が宇宙の地球儀 ----
  const fx = $('#fujiFx'), g = fx.getContext('2d');
  const rays = Array.from({ length: mobile ? 90 : 160 }, () => ({ a: Math.random() * Math.PI * 2, z: Math.random(), w: Math.random() }));
  function tunnel(u, dark) {
    const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
    if (fx.width !== Math.round(w * dpr)) { fx.width = Math.round(w * dpr); fx.height = Math.round(h * dpr) }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (u <= 0) { if (dark > 0) { g.fillStyle = `rgba(3,5,12,${dark})`; g.fillRect(0, 0, w, h) } return }
    const cx = w / 2, cy = h / 2, R = Math.hypot(w, h) / 2;
    g.fillStyle = '#03050c'; g.fillRect(0, 0, w, h);
    const sp = .25 + 2.6 * u * u;
    // 輪っかが奥から手前へ流れる
    for (let i = 0; i < 16; i++) {
      const z = 1 - ((i / 16 + u * sp * .9) % 1), rr = R * .08 / Math.max(.05, z);
      if (rr > R * 1.4) continue;
      g.strokeStyle = `hsla(${215 + i * 6},90%,${60 + 25 * u}%,${(1 - z) * .55})`;
      g.lineWidth = 1 + (1 - z) * 5; g.beginPath(); g.arc(cx, cy, rr, 0, Math.PI * 2); g.stroke();
    }
    // 光の筋
    g.lineCap = 'round';
    for (const s of rays) {
      const z = 1 - ((s.z + u * sp) % 1), r1 = R * .05 / Math.max(.04, z), r2 = r1 * (1 + .15 + u * 1.4);
      g.strokeStyle = `rgba(${200 + 55 * s.w | 0},${220 + 35 * s.w | 0},255,${Math.min(1, (1 - z) * 1.3)})`;
      g.lineWidth = .6 + (1 - z) * 2.2;
      g.beginPath(); g.moveTo(cx + Math.cos(s.a) * r1, cy + Math.sin(s.a) * r1); g.lineTo(cx + Math.cos(s.a) * r2, cy + Math.sin(s.a) * r2); g.stroke();
    }
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, R * (.15 + u * .9));
    glow.addColorStop(0, `rgba(255,255,255,${.5 + .5 * u})`); glow.addColorStop(.4, `rgba(140,180,255,${.25 * u})`); glow.addColorStop(1, 'rgba(40,60,140,0)');
    g.fillStyle = glow; g.fillRect(0, 0, w, h);
    if (u > .8) { g.fillStyle = `rgba(255,255,255,${(u - .8) / .2})`; g.fillRect(0, 0, w, h) }
  }

  // 最初の1枚を描いてから読み込み画面を消す(最低 1.2 秒は見せる)
  shot(0); cam.position.copy(P); cam.up.copy(UP); cam.lookAt(L); renderer.render(scene, cam);
  await new Promise(r => setTimeout(r, Math.max(0, 1200 - (performance.now() - t0))));
  clearTimeout(giveUp);
  if (ended) return;
  target = 1;
  ov.classList.add('live');
  const cap = $('.fcap');

  let raf = 0, start = 0, alive = true, handed = false;
  stopLoop = () => { alive = false; cancelAnimationFrame(raf); setTimeout(() => { renderer.dispose(); renderer.forceContextLoss() }, 1200) };
  const frame = now => {
    if (!alive) return;
    start ||= now;
    const t = (now - start) / 1000;
    U.time.value = t;
    cap.classList.toggle('on', t > .5 && t < TA + TB * .55);
    if (t < TA + TB + TC) {
      const dark = shot(t);
      cam.position.copy(P); cam.up.copy(UP); cam.lookAt(L); cam.updateProjectionMatrix();
      renderer.render(scene, cam);
      tunnel(0, dark);
    } else {
      const u = Math.min(1, (t - TA - TB - TC) / TD);
      tunnel(u, 1);
      if (u >= 1 && !handed) { handed = true; finish(false); return }
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}
