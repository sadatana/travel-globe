// 地球儀に「いまの昼と夜」を映す。太陽の位置を現在時刻から計算し、夜の側には街明かり(NASA Black Marble から取り出したもの)を灯す。
// 使い方: const sky=dayNight(world); 近づいたときは sky.zoom(高さ) で夜の側も明るくして、地形が見えるようにする。
// globe.gl が持っている地球の素材(MeshPhongMaterial)に手を加えるだけなので、three.js を別に読み込む必要はない。
function sunAt(ms) {
  // 太陽が真上に来ている地点(誤差は1度以内)
  const rad = Math.PI / 180, d = ms / 864e5 - 10957.5;          // 2000-01-01 12:00 UTC からの日数
  const g = (357.529 + .98560028 * d) * rad, q = 280.459 + .98564736 * d;
  const l = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * rad, e = 23.439 * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)) / rad;
  const gmst = 280.46062 + 360.98564737 * d;
  return { lat: Math.asin(Math.sin(e) * Math.sin(l)) / rad, lng: ((ra - gmst + 180) % 360 + 360) % 360 - 180 };
}

function dayNight(world, now = Date.now) {
  const mat = world.globeMaterial();
  const U = { uSun: { value: { x: 0, y: 1, z: 0 } }, uLights: { value: null }, uCity: { value: 0 }, uLift: { value: 0 }, uPatch: { value: null }, uBox: { value: { x: 0, y: 0, z: 1, w: 1 } }, uPatchOn: { value: 0 } };
  const update = () => {
    const s = sunAt(now()), p = world.getCoords(s.lat, s.lng, 0), r = Math.hypot(p.x, p.y, p.z);
    U.uSun.value = { x: p.x / r, y: p.y / r, z: p.z / r };
  };
  update();
  const timer = setInterval(update, 60000);

  mat.bumpScale = 6;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGN;varying vec3 vGW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGN=normalize(mat3(modelMatrix)*position);vGW=(modelMatrix*vec4(position,1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGN;varying vec3 vGW;uniform vec3 uSun;uniform sampler2D uLights;uniform float uCity,uLift,uPatchOn;uniform sampler2D uPatch;uniform vec4 uBox;float pch=0.;')
      // 拡大した国だけ、細かい衛星写真を重ねる(四角の端はぼかしてなじませる)
      .replace('#include <map_fragment>', `#include <map_fragment>
        if(uPatchOn>0.){
          vec2 pq=(vMapUv-uBox.xy)/(uBox.zw-uBox.xy),pe=smoothstep(vec2(0.),vec2(.09),min(pq,1.-pq));
          vec3 pc=texture2D(uPatch,clamp(pq,0.,1.)).rgb;pch=pe.x*pe.y*uPatchOn;
          diffuseColor.rgb=mix(diffuseColor.rgb,pc,pch);
        }`)
      .replace('#include <opaque_fragment>', `
        vec3 gn=normalize(vGN),gv=normalize(cameraPosition-vGW),gt=diffuseColor.rgb;
        float gd=dot(gn,uSun);                                           // 太陽の高さ
        float relief=clamp(1.+(dot(normal,normalize(mat3(viewMatrix)*uSun))-gd)*1.4,.55,1.5);  // 山のでこぼこ
        float day=smoothstep(-.1,.22,gd);
        vec3 lit=gt*(1.35+1.25*max(gd,0.))*relief;
        float sea=smoothstep(.0,.05,gt.b-gt.r)*(1.-smoothstep(.12,.3,gt.r));
        lit+=vec3(1.,.86,.66)*pow(max(dot(reflect(-uSun,gn),gv),0.),42.)*.5*sea;   // 海に映る太陽
        vec3 dark=gt*vec3(.25,.33,.56)+vec3(.003,.006,.016);               // 月明かりくらいの青い夜
        dark=mix(dark,gt*1.1,uLift);
        vec3 c=mix(dark,lit,day);
        c+=gt*vec3(1.1,.42,.12)*smoothstep(.16,.0,abs(gd-.03))*.55*(1.-uLift); // 朝焼け・夕焼けの帯
        float city=texture2D(uLights,vMapUv).r;
        c+=vec3(1.,.72,.38)*pow(city*1.7,1.2)*2.4*uCity*(1.-day)*(1.-uLift*.75);
        float rim=pow(1.-max(dot(gn,gv),0.),3.2);
        c+=vec3(.22,.48,1.)*rim*(.12+.6*day);                           // 大気のふち
        c=mix(c,gt*1.3+vec3(.22,.48,1.)*rim*.12,pch);                    // 重ねた写真は昼夜にかかわらず同じ明るさで見せる
        outgoingLight=c;
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'daynight';
  mat.needsUpdate = true;

  // 街明かりは地球が出てから読み込み、ふわっと灯す
  const lights = () => {
    if (!mat.map) return;
    const im = new Image();
    im.onload = () => {
      const tx = new mat.map.constructor(im);
      tx.anisotropy = 4; tx.needsUpdate = true; U.uLights.value = tx;
      const t0 = performance.now(), up = n => { U.uCity.value = Math.min(1, (n - t0) / 1500); if (U.uCity.value < 1) requestAnimationFrame(up) };
      requestAnimationFrame(up);
    };
    im.src = 'img/earth-lights.jpg';
  };
  // 国の衛星写真を重ねる。m={src,box:[西,南,東,北]}、null で元に戻す
  let patchSrc = '', patchRaf = 0;
  const patch = m => {
    const fade = to => {
      cancelAnimationFrame(patchRaf); const from = U.uPatchOn.value, t0 = performance.now();
      const f = n => { const p = Math.min(1, Math.max(0, (n - t0) / 700)); U.uPatchOn.value = from + (to - from) * p; if (p < 1) patchRaf = requestAnimationFrame(f) };
      patchRaf = requestAnimationFrame(f);
    };
    if (!m) { patchSrc = ''; fade(0); return }
    patchSrc = m.src; const im = new Image();
    im.onload = () => {
      if (patchSrc !== m.src || !mat.map) return;
      const tx = new mat.map.constructor(im), [w, s, e, n] = m.box;
      tx.colorSpace = mat.map.colorSpace; tx.anisotropy = 8; tx.needsUpdate = true;
      if (U.uPatch.value) U.uPatch.value.dispose();
      U.uPatch.value = tx; U.uBox.value = { x: (w + 180) / 360, y: (s + 90) / 180, z: (e + 180) / 360, w: (n + 90) / 180 };
      fade(1);
    };
    im.src = m.src;
  };
  return {
    lights, patch,
    zoom(alt) { U.uLift.value = Math.max(0, Math.min(1, (1.5 - alt) / .9)) },
    // その場所はいま昼か夜か(1=昼, 0=朝夕, -1=夜)
    at(lat, lng) {
      const s = sunAt(now()), r = Math.PI / 180;
      const h = Math.sin(lat * r) * Math.sin(s.lat * r) + Math.cos(lat * r) * Math.cos(s.lat * r) * Math.cos((lng - s.lng) * r);
      return h > .1 ? 1 : h < -.1 ? -1 : 0;
    },
    stop() { clearInterval(timer) },
  };
}
