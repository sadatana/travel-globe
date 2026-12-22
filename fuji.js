// 富士山オープニング: 読み込み画面 → 雲海から突き出た富士山 → ぐるぐる回りながら火口へ突入 → 光のトンネルを抜けて宇宙の地球儀へ。
// <head> のスクリプトが出すかどうかを決める(fuji-on)。押す・キー・スクロールでいつでも終わる(index.html の introEnd が opening:skip を出す)。
// 動きは GSAP のタイムラインで振り付け。富士山の地形: 衛星画像 Copernicus Sentinel-2(2025-01-11)、標高 AWS Terrain Tiles。どちらも img/ に同梱。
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
  if (!quick) document.dispatchEvent(new Event('opening:done'));
  setTimeout(() => ov.remove(), quick ? 450 : 1100);
}
document.addEventListener('opening:skip', () => finish(true));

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
  const parts = { three: 0, gsap: 0, sat: 0, dem: 0 }, W = { three: .25, gsap: .05, sat: .5, dem: .2 };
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
  const [THREE, { gsap }, satBlob, demBlob] = await Promise.all([
    import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js').then(m => { parts.three = 1; upd(); return m }),
    import('https://cdn.jsdelivr.net/npm/gsap@3.15.1/index.js').then(m => { parts.gsap = 1; upd(); return m }),
    bytes('img/fuji-sat.jpg', 'sat', 930000),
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
  // 画質のための工夫: 標高データで山の影を毎ピクセル計算(雲海に落ちる富士山の影も)、雪のつや、
  // 雲から山が自然に抜け出す境目、空気遠近、映画風の色調(ACES)・周辺減光・粒子感、突入時の放射ブラー
  const cv = $('#fujiCv');
  const mobile = matchMedia('(max-width: 700px)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: 'high-performance' });
  const DPR = Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2);
  renderer.setPixelRatio(DPR);
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(40, 1, 8, 160000);
  // 太陽は衛星写真を撮った時刻(1月11日 10時半ごろ)と同じ南南東・高さ約29度。写真の陰影と計算した影がそろう
  const SUN = new THREE.Vector3(Math.sin(.45) * Math.cos(.5), Math.sin(.5), Math.cos(.45) * Math.cos(.5)).normalize();
  const hData = new Uint16Array(N * N);
  for (let i = 0; i < N * N; i++) hData[i] = THREE.DataUtils.toHalfFloat(E[i]);
  const hTex = new THREE.DataTexture(hData, N, N, THREE.RedFormat, THREE.HalfFloatType);
  hTex.magFilter = hTex.minFilter = THREE.LinearFilter; hTex.needsUpdate = true;
  const U = {
    sun: { value: SUN }, haze: { value: new THREE.Color('#b9c9df') }, time: { value: 0 },
    hTex: { value: hTex }, crater: { value: new THREE.Vector2(CX, CZ) },
  };
  const STEPS = mobile ? 22 : 36;
  // 共通の GLSL: 標高を引く・太陽へ向かって山に遮られるかを調べる(やわらかい影)・雲用のノイズ
  const LIB = `uniform sampler2D hTex;uniform vec3 sun,haze;uniform float time;
    float hAt(vec2 xz){vec2 uv=(xz+${SIZE / 2}.)/${SIZE}.;if(uv.x<0.||uv.y<0.||uv.x>1.||uv.y>1.)return 0.;return texture2D(hTex,uv).r;}
    float shade(vec3 p){float s=1.,t=25.;for(int i=0;i<${STEPS};i++){vec3 q=p+sun*t;if(q.y>3790.)break;
      s=min(s,clamp(10.*(q.y-hAt(q.xz))/t+.08,0.,1.));if(s<.01)break;t+=max(20.,t*.16);}return smoothstep(0.,1.,s);}
    float h1(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+1.),f.x),f.y);}
    float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<6;i++){v+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return v;}
    vec3 air(vec3 c,vec3 w){float d=distance(cameraPosition,w);float k=1.-exp(-d/60000.*exp(-max(w.y-1500.,0.)/3000.));return mix(c,haze,k);}`;
  const VS = 'varying vec3 vW;varying vec2 vUv;void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}';

  // 空: 上は群青、地平線は淡い朝もや、太陽のまわりがやわらかく光る
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(150000, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: U,
    vertexShader: 'varying vec3 vD;void main(){vD=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position.z=gl_Position.w;}',
    fragmentShader: `uniform vec3 sun,haze;varying vec3 vD;
      void main(){vec3 d=normalize(vD);float h=max(d.y,0.);
       vec3 c=mix(haze,vec3(.1,.27,.68),smoothstep(0.,.16,h));c=mix(c,vec3(.012,.045,.22),smoothstep(.12,.8,h));
       float s=max(dot(d,sun),0.);c+=vec3(1.,.85,.62)*(pow(s,1200.)*30.+pow(s,60.)*.5+pow(s,6.)*.12);
       gl_FragColor=vec4(c,1.);}`,
  })));

  // 富士山の地形
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, N - 1, N - 1); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, E[i]);
  geo.computeVertexNormals();
  const sat = new THREE.Texture(satBmp); sat.flipY = false; sat.colorSpace = THREE.SRGBColorSpace; // 上下はシェーダーで合わせる
  sat.anisotropy = renderer.capabilities.getMaxAnisotropy(); sat.generateMipmaps = true; sat.minFilter = THREE.LinearMipmapLinearFilter; sat.needsUpdate = true;
  scene.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: { ...U, map: { value: sat } },
    vertexShader: VS,
    fragmentShader: `uniform sampler2D map;${LIB}varying vec3 vW;varying vec2 vUv;
      void main(){
       vec2 uv=vec2(vUv.x,1.-vUv.y);vec3 t=texture2D(map,uv).rgb;
       // 法線: 標高から1ピクセルごとに求め、写真の明暗の細かい凹凸を少し足す(寄ったときのボケを抑える)
       float e=${(SIZE / (N - 1)).toFixed(3)};
       vec3 n=normalize(vec3(hAt(vW.xz-vec2(e,0))-hAt(vW.xz+vec2(e,0)),2.*e,hAt(vW.xz-vec2(0,e))-hAt(vW.xz+vec2(0,e))));
       vec2 tx=vec2(1./2048.,0.);float l0=dot(texture2D(map,uv).rgb,vec3(.3,.59,.11));
       n=normalize(n+vec3(l0-dot(texture2D(map,uv+tx.xy).rgb,vec3(.3,.59,.11)),0.,l0-dot(texture2D(map,uv+tx.yx).rgb,vec3(.3,.59,.11)))*1.6);
       // 寄ったときだけ、衛星画像(1ドット10m)に無い細かい岩肌と雪の凹凸をノイズで足す
       float nr=smoothstep(5200.,1300.,distance(cameraPosition,vW))*smoothstep(2500.,3000.,vW.y);
       if(nr>.01){
        vec2 q=(vW.xz+vec2(.55,-.55)*vW.y)/34.;
        float a=fbm(q),ax=fbm(q+vec2(.09,0.)),ay=fbm(q+vec2(0.,.09)),big=n2(q*.31+5.);
        float warm=smoothstep(.82,1.02,t.r/max(t.b,.001));                       // 青い影の中の雪は岩にしない
        float fine=fbm(q*4.3+11.);                                               // 岩と雪の境目を細かくざらつかせる
        float rock=warm*(1.-smoothstep(-.1,.12,l0-.27+(a-.5)*.3+(fine-.5)*.55+(big-.5)*.1));
        vec3 rc=mix(vec3(.028,.024,.024),vec3(.165,.135,.118),smoothstep(.25,.75,a*.5+fine*.5));
        vec3 sc=t*(.8+.2*a+.22*fine)+warm*max(0.,.45-l0)*vec3(.4,.4,.42);
        t=mix(t,mix(sc,rc,rock),nr*.9);
        n=normalize(n+vec3(a-ax,0.,a-ay)*mix(2.6,6.,rock)*nr);
       }
       float sh=shade(vW+n*6.),dif=max(dot(n,sun),0.)*sh;
       float snow=smoothstep(.35,.7,l0);
       vec3 v=normalize(cameraPosition-vW);
       float spec=pow(max(dot(reflect(-sun,n),v),0.),28.)*.45*snow*sh;
       vec3 c=t*(.58+.48*dif)+vec3(1.,.95,.88)*spec;
       c=mix(c,c*vec3(.82,.88,1.05),(1.-sh)*.5);                 // 影は空の青みを受ける
       // 雲海の高さあたりでは、雲に溶け込むように白くする
       float cl=smoothstep(2120.,1860.,vW.y+(fbm(vW.xz/900.+time*.02)-.5)*260.);
       c=mix(c,vec3(.86,.88,.92)*(.75+.25*sh),cl*.92);
       gl_FragColor=vec4(air(c,vW),1.);
      }`,
  })));

  // 雲海: 標高 1900m あたりに広がる雲。2枚重ね。山が突き出た所は消え、山の影が北北西へ落ちる
  const cloudMat = (a, seed, alt) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: U,
    vertexShader: VS,
    fragmentShader: `${LIB}varying vec3 vW;varying vec2 vUv;
      void main(){vec2 p=vW.xz/4600.+vec2(${seed}.3+time*.012,time*.004);
       float d=fbm(p),e=fbm(p+sun.xz*.06),f=fbm(p*3.7+9.);
       float cover=smoothstep(.2,.5,d+.16)*(.82+.18*f);
       float lit=clamp(.8+(d-e)*3.4+(f-.5)*.25,.5,1.15);
       float sh=length(vW.xz-${'vec2(' + CX.toFixed(1) + ',' + CZ.toFixed(1) + ')'})<16000.?shade(vW+vec3(0,40,0)):1.;
       vec3 c=mix(vec3(.52,.58,.72),vec3(1.,.97,.92),smoothstep(.3,.75,d))*lit;
       c*=mix(vec3(.5,.58,.78),vec3(1.),sh);
       float g=hAt(vW.xz);
       float a=cover*${a.toFixed(2)}*smoothstep(${alt + 180}.,${alt - 60}.,g+(f-.5)*220.);
       gl_FragColor=vec4(air(c,vW),a);
      }`,
  });
  for (const [alt, a, s] of [[1850, 1, 3], [2060, .5, 7]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(300000, 300000), cloudMat(a, s, alt));
    m.rotation.x = -Math.PI / 2; m.position.y = alt; scene.add(m);
  }

  // 仕上げ: 一度テクスチャに描いてから、色調(ACES)・周辺減光・粒子感・突入時の放射ブラーをかける
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: renderer.capabilities.isWebGL2 ? 4 : 0 });
  const post = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { tDiff: { value: rt.texture }, blur: { value: 0 }, time: U.time, aspect: { value: 1 } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `uniform sampler2D tDiff;uniform float blur,time,aspect;varying vec2 vUv;
      vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      void main(){vec2 d=vUv-.5;vec3 c=vec3(0.);
       if(blur>.001){for(int i=0;i<14;i++){c+=texture2D(tDiff,vUv-d*blur*.11*float(i)/13.).rgb;}c/=14.;}
       else c=texture2D(tDiff,vUv).rgb;
       c=aces(c*1.02);c=mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,1.12);
       c=pow(c,vec3(1./2.2));
       float r=length(d*vec2(aspect,1.))/length(vec2(aspect,1.)*.5);
       c*=1.-.28*smoothstep(.45,1.05,r);
       c+=(fract(sin(dot(vUv*vec2(1733.,941.)+fract(time*7.),vec2(12.9898,78.233)))*43758.5453)-.5)*.022;
       gl_FragColor=vec4(c,1.);}`,
  }));
  const postScene = new THREE.Scene(); postScene.add(post);
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // ---- カメラの道すじ(GSAP のタイムラインで振り付け) ----
  const C = new THREE.Vector3(CX, FLOOR, CZ);
  let D0 = 9000, fov0 = 40;
  const size = () => {
    const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); cam.aspect = w / h;
    rt.setSize(Math.round(w * DPR), Math.round(h * DPR)); post.material.uniforms.aspect.value = w / h;
    // 富士山(雲から上の幅 約11km・高さ 約1.9km)が画面いっぱいになる距離。縦長の画面は横を少し切る
    fov0 = cam.aspect < 1 ? 52 : 40;
    const v = Math.tan(fov0 * Math.PI / 360), hz = v * cam.aspect;
    D0 = Math.max(1500 / v, Math.min(4300 / hz, 1500 / v * 2.4));
    cam.updateProjectionMatrix();
  };
  size(); addEventListener('resize', size);
  const TURN = Math.PI * 2 * 1.15;
  const S = { th: -.38, rad: D0 * 1.12, y: 2350, ly: 0, fov: 0, roll: 0, blur: 0, dark: 0, tun: 0 };
  const tl = gsap.timeline({ paused: true, defaults: { ease: 'power2.inOut' } });
  tl.addLabel('wide', 0)                                   // 全景: 雲海の富士山へゆっくり寄る
    .to(S, { th: -.26, rad: D0, y: 2500, duration: 2.2, ease: 'sine.out' }, 'wide')
    .addLabel('orbit')                                     // ぐるぐる回りながら山頂へ
    .to(S, { th: -.26 + TURN, duration: 4.8 }, 'orbit')
    .to(S, { rad: 700, duration: 4.8, ease: 'power3.inOut' }, 'orbit')
    .to(S, { y: 4500, duration: 4.6 }, 'orbit+=0.2')
    .to(S, { ly: 1, duration: 3.6 }, 'orbit+=1.2')
    .addLabel('dive')                                      // 火口へ突入: 加速しながら回転して落ちる
    .to(S, { th: '+=2.4', roll: 1, duration: 1.5, ease: 'power1.in' }, 'dive')
    .to(S, { rad: 0, duration: 1.1, ease: 'power2.out' }, 'dive')
    .to(S, { y: FLOOR + 12, duration: 1.5, ease: 'power3.in' }, 'dive')
    .to(S, { fov: 1, blur: 1, duration: 1.5, ease: 'power2.in' }, 'dive')
    .to(S, { dark: 1, duration: .45, ease: 'power1.in' }, 'dive+=1.05')
    .addLabel('warp')                                      // 光のトンネル → 宇宙の地球儀へ
    .to(S, { tun: 1, duration: 1.4, ease: 'none' }, 'warp');
  const END = tl.duration(), DIVE = tl.labels.dive, WARP = tl.labels.warp;
  const lerp = (a, b, x) => a + (b - a) * x;
  const P = new THREE.Vector3(), L = new THREE.Vector3(), UP = new THREE.Vector3();
  function shot() {
    P.set(C.x + Math.sin(S.th) * S.rad, S.y, C.z + Math.cos(S.th) * S.rad);
    if (S.roll <= 0) { L.set(C.x, lerp(cam.aspect < 1 ? 2750 : 2950, FLOOR + 40, S.ly), C.z); UP.set(0, 1, 0) }
    else {
      L.set(C.x - Math.sin(S.th) * 30, FLOOR - 300 * S.roll, C.z - Math.cos(S.th) * 30);
      const w = Math.min(1, S.roll * 2); UP.set(-Math.sin(S.th + S.roll * 3) * w, 1 - w, -Math.cos(S.th + S.roll * 3) * w).normalize();
    }
    cam.fov = fov0 + 38 * S.fov;
    cam.position.copy(P); cam.up.copy(UP); cam.lookAt(L); cam.updateProjectionMatrix();
    post.material.uniforms.blur.value = S.blur;
  }
  const draw = () => { renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.render(postScene, ortho) };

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
  tl.time(0); shot(); draw();
  await new Promise(r => setTimeout(r, Math.max(0, 1200 - (performance.now() - t0))));
  clearTimeout(giveUp);
  if (ended) return;
  target = 1;
  ov.classList.add('live');
  const cap = $('.fcap');

  let raf = 0, start = 0, alive = true, handed = false;
  stopLoop = () => { alive = false; cancelAnimationFrame(raf); tl.kill(); setTimeout(() => { rt.dispose(); renderer.dispose(); renderer.forceContextLoss() }, 1200) };
  const frame = now => {
    if (!alive) return;
    start ||= now;
    const t = Math.min(END, (now - start) / 1000);
    tl.time(t); U.time.value = t;
    cap.classList.toggle('on', t > .5 && t < DIVE - 2.2);
    if (t < WARP) { shot(); draw(); tunnel(0, S.dark) }
    else {
      tunnel(S.tun, 1);
      if (t >= END && !handed) { handed = true; finish(false); return }
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}
