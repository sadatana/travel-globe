// ふたりのページ。写真と日付は album.json(鍵つきのときは暗号化されている。作り方は tools/futari.py)。
// ?on=2027-10-01 や ?on=2027-09-30T23:59:50 を付けると、その日時(日本時間)の見え方を確かめられる。
(async function(){
'use strict';
const $=id=>document.getElementById(id),root=document.documentElement,q=new URLSearchParams(location.search);
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches;if(calm)root.classList.add('calm');
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),mix=(a,b,k)=>a+(b-a)*k,ease=k=>k*k*(3-2*k);
const TAU=Math.PI*2,HOUR=36e5,DAY=24*HOUR;

/* ---- 時計(日本時間) ---- */
const shift=(()=>{const s=q.get('on');if(!s)return 0;const v=Date.parse((s.length>10?s:s+'T00:00:00')+'+09:00');return isNaN(v)?0:v-Date.now()})();
const now=()=>Date.now()+shift;
let M=10,D=1,Y=2025;
const mark=y=>Date.UTC(y,M-1,D)-9*HOUR;
function when(){
 const t=now(),y=new Date(t+9*HOUR).getUTCFullYear(),last=t>=mark(y)?y:y-1;
 return {t,years:last-Y,today:t-mark(last)<DAY,frac:(t-mark(last))/(mark(last+1)-mark(last)),left:mark(last+1)-t};
}
// 結婚記念日の呼び名と、その素材の色。呼び名の無い年は、色だけ順番に使う
const NAMES={1:['紙婚式','#fff6e2'],2:['綿婚式','#ffffff'],3:['革婚式','#e0a877'],4:['花婚式','#ffb0c4'],5:['木婚式','#c9d68c'],6:['鉄婚式','#b9c6da'],7:['銅婚式','#f0a076'],8:['青銅婚式','#8fd0b8'],9:['陶器婚式','#a9c9ee'],10:['錫婚式','#dbe4ee'],11:['鋼鉄婚式','#b4c8e6'],12:['絹婚式','#ffe3d2'],13:['レース婚式','#fbeef8'],14:['象牙婚式','#fff1cf'],15:['水晶婚式','#c9efff'],20:['磁器婚式','#d6e4ff'],25:['銀婚式','#e6ecf5'],30:['真珠婚式','#fbeaf0'],35:['珊瑚婚式','#ff9d8c'],40:['ルビー婚式','#ff6f86'],45:['サファイア婚式','#86a8ff'],50:['金婚式','#ffd261'],55:['エメラルド婚式','#7fe0ac'],60:['ダイヤモンド婚式','#eafaff']};
const tone=n=>NAMES[n]?NAMES[n][1]:['#ffd98a','#ffc4b8','#cfe0ff'][n%3];

/* ---- アルバムを開く(鍵つきなら合言葉をたずねる) ---- */
const b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)),STORE='futari-key';
const save=(k,v)=>{try{v===null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch(e){}};
const load=k=>{try{return localStorage.getItem(k)}catch(e){return null}};
let key=null;
const open=async(k,buf)=>new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.subarray(0,12)},k,buf.subarray(12)));
const imp=raw=>crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
async function unlock(box){
 const data=b64(box.data),read=async raw=>{const k=await imp(raw),a=JSON.parse(new TextDecoder().decode(await open(k,data)));key=k;return a};
 const kept=load(STORE);
 if(kept)try{return await read(b64(kept))}catch(e){save(STORE,null)}
 const f=$('gate');f.hidden=false;$('pw').focus();
 return new Promise(done=>{f.onsubmit=async e=>{
  e.preventDefault();const btn=f.querySelector('button');btn.disabled=true;$('gateMsg').textContent='';
  try{
   const base=await crypto.subtle.importKey('raw',new TextEncoder().encode($('pw').value.normalize('NFKC').replace(/[\s・]/g,'').toLowerCase()),'PBKDF2',false,['deriveBits']);
   const raw=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:b64(box.salt),iterations:box.iter},base,256));
   const a=await read(raw);save(STORE,btoa(String.fromCharCode(...raw)));f.hidden=true;$('pw').value='';done(a);
  }catch(err){$('gateMsg').textContent='合言葉がちがうようです。もう一度入れてください。';$('pw').select()}
  btn.disabled=false;
 }});
}
async function srcOf(p){
 if(!key)return p.src;
 const r=await fetch(p.src);if(!r.ok)throw Error(r.status);
 return URL.createObjectURL(new Blob([await open(key,new Uint8Array(await r.arrayBuffer()))],{type:'image/jpeg'}));
}

/* ---- 空 ---- */
const sky=$('sky'),fx=$('fx'),dial=$('dial'),sg=sky.getContext('2d'),fg=fx.getContext('2d'),dg=dial.getContext('2d');
let W=0,H=0,dpr=1,stars=[];
const KEYS=[ // 進み具合, 上, 中, 下
 [0,[10,15,31],[14,21,44],[24,32,66]],
 [.35,[20,28,66],[52,52,104],[107,101,150]],
 [.68,[74,92,152],[160,142,184],[240,179,166]],
 [1,[150,192,232],[202,222,240],[255,234,214]]];
function colors(p){let i=0;while(i<KEYS.length-2&&p>KEYS[i+1][0])i++;const a=KEYS[i],b=KEYS[i+1],k=clamp((p-a[0])/(b[0]-a[0]));
 return [1,2,3].map(n=>'rgb('+a[n].map((v,j)=>Math.round(mix(v,b[n][j],k)))+')')}
function glow(g,x,y,r,c,a=1){const l=g.createRadialGradient(x,y,0,x,y,r);l.addColorStop(0,'#fff');l.addColorStop(.12,c);l.addColorStop(1,c+'00');g.globalAlpha=a;g.fillStyle=l;g.fillRect(x-r,y-r,2*r,2*r);g.globalAlpha=1}
const LIGHT=['#ffe3a3','#ffc4b8'];

let photos=[],els=[],P=1400,R=1000,A=.62; // P: 遠近 R: 輪の半径 A: 写真どうしの角度
let state=when(),started=0;
const at=a=>{const z=(Math.cos(a)-1)*R,s=P/(P-z);return [W/2+Math.sin(a)*R*s,H*.5+(H*.3)*s*1.0-H*.02,s]};

function drawSky(t,time){
 const max=root.scrollHeight-H,albumEnd=$('album').offsetTop+$('album').offsetHeight-H;
 let p=clamp(scrollY/Math.max(1,albumEnd+H*.45));if(!max)p=0;
 const c=colors(p),g=sg.createLinearGradient(0,0,0,H);g.addColorStop(0,c[0]);g.addColorStop(.6,c[1]);g.addColorStop(1,c[2]);
 sg.fillStyle=g;sg.fillRect(0,0,W,H);
 const sa=clamp(1-p*1.7);
 if(sa>0){sg.fillStyle='#fff';for(const s of stars){sg.globalAlpha=sa*s[3]*(calm?1:.7+.3*Math.sin(time/900+s[4]));sg.beginPath();sg.arc(s[0]*W,s[1]*H,s[2],0,TAU);sg.fill()}sg.globalAlpha=1}
 // 最初の輪。スクロールすると広がって、写真の並ぶ輪になる
 const k=calm?1:ease(clamp((time-started)/(fromGlobe?1:2600))),out=clamp(scrollY/(H*.8)),ra=1-out;
 if(ra>0&&started){
  const r=Math.min(W*.4,H*.34)*(1+out*out*2.2),cx=W/2,cy=H/2-scrollY*.35;
  sg.lineWidth=1.5;sg.strokeStyle='#ffd98a';sg.globalAlpha=.8*ra;
  for(const s of [-1,1]){sg.beginPath();sg.arc(cx,cy,r,-Math.PI/2,-Math.PI/2+s*Math.PI*k,s<0);sg.stroke()}
  // 記念日は、過ごした年の数だけ細い輪が重なる
  if(state.today&&state.years>0&&k===1){const n=Math.min(state.years,60),gap=Math.min(9,r*.5/n),u=calm?1:clamp((time-started-(fromGlobe?1:2600))/1600);
   sg.lineWidth=1;sg.strokeStyle=tone(state.years);for(let i=1;i<=n;i++){const v=clamp(u*n-i+1);if(v<=0)break;sg.globalAlpha=.55*ra*v;sg.beginPath();sg.arc(cx,cy,r+i*gap*v,0,TAU);sg.stroke()}}
  sg.globalAlpha=1;
  const spin=calm?0:Math.max(0,time-started-(fromGlobe?1:2600))/9000*TAU;
  [-1,1].forEach((s,i)=>{const a=-Math.PI/2+s*Math.PI*(calm&&i?0:k)+(k===1?spin+(i?Math.PI*ease(clamp(spin/2)):0):0);glow(sg,cx+Math.cos(a)*r,cy+Math.sin(a)*r,24,LIGHT[i],ra)});
 }
 // 写真のうしろを通る輪と、だんだん近づくふたつの光
 if(!calm&&els.length){
  const ia=clamp((scrollY-H*.45)/(H*.5))*clamp((albumEnd+H*.5-scrollY)/(H*.5));
  if(ia>0){sg.strokeStyle='#ffd98a';sg.lineWidth=1.5;sg.globalAlpha=ia*.7;sg.beginPath();
   for(let i=-60;i<=60;i++){const v=at(i/60*2.6);i>-60?sg.lineTo(v[0],v[1]):sg.moveTo(v[0],v[1])}sg.stroke();
   const near=1-clamp(t/Math.max(1,els.length-1));
   [-1,1].forEach((s,i)=>{const v=at(s*(near*1.5+.02)+Math.sin(time/1700+i*2)*.05*near);glow(sg,v[0],v[1],mix(46,24,near)*v[2],LIGHT[i],ia)})}
 }
}

/* ---- 写真 ---- */
const album=$('album'),stage=$('stage');
const STEP=()=>H*.95;
function build(){
 stage.textContent='';
 els=photos.map((p,i)=>{
  const b=document.createElement('button'),im=new Image(),s=document.createElement('span');
  b.type='button';im.alt=p.caption||'';im.decoding='async';s.textContent=p.caption||'';s.setAttribute('aria-hidden','true');
  b.setAttribute('aria-label',(p.caption||'写真')+'、'+photos.length+'枚中'+(i+1)+'枚目');
  srcOf(p).then(u=>{im.src=u}).catch(()=>{s.textContent='写真を読み込めませんでした'});
  b.append(im,s);b.onclick=()=>toPhoto(i);b.onfocus=()=>{if(b.matches(':focus-visible'))toPhoto(i)};
  stage.append(b);return b;
 });
}
const toPhoto=i=>{if(!calm)scrollTo({top:album.offsetTop+(i+.5)*STEP(),behavior:'smooth'})};
function layoutPhotos(){
 const small=W<700,b=small?9:14,cap=small?46:60;R=Math.max(640,Math.min(W*.85,1150));
 A=small?.72:.6;
 els.forEach((e,i)=>{
  const p=photos[i],r=(p.w||4)/(p.h||3),mw=Math.min(W*(small?.84:.6),940)-b*2,mh=Math.min(H*(small?.66:.76),820)-cap-b,w=Math.min(mw,mh*r);
  e.style.setProperty('--b',b+'px');e.style.setProperty('--cap',cap+'px');
  e.style.width=w+b*2+'px';e.style.height=w/r+cap+b+'px';
 });
 album.style.height=calm?'':els.length*STEP()+H+'px';
}
function posOf(){ // それぞれの写真が手前で少しとどまるようにする
 const v=(scrollY-album.offsetTop)/STEP()-.5,i=Math.floor(v),f=v-i;return i+ease(clamp((f-.2)/.6));
}
function placePhotos(t,time){
 if(calm)return;
 els.forEach((e,i)=>{
  const d=i-t,a=d*A;
  if(Math.abs(a)>2){e.style.visibility='hidden';return}
  const x=Math.sin(a)*R,z=(Math.cos(a)-1)*R,y=Math.sin(time/2600+i*1.7)*5+Math.abs(d)*((i%2)*2-1)*18;
  e.style.visibility='visible';
  e.style.transform=`translate(-50%,-50%) translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) rotateY(${(a*38).toFixed(2)}deg) rotateZ(${(d*1.6+(i%2?-.7:.7)).toFixed(2)}deg)`;
  e.style.opacity=clamp((2-Math.abs(a))/.6).toFixed(3);e.style.zIndex=100-Math.round(Math.abs(d)*10);
 });
}

/* ---- 軌道(地球が太陽をひとまわりすると、記念日) ---- */
const earth=new Image();earth.src='earth.jpg';let tex=null;
earth.onload=()=>{tex=document.createElement('canvas');tex.width=1440;tex.height=360;const g=tex.getContext('2d');g.drawImage(earth,0,0);g.drawImage(earth,720,0)};
function drawDial(time){
 const b=dial.getBoundingClientRect();if(b.bottom<0||b.top>H||!b.width)return;
 const w=b.width,h=b.height;
 if(dial.width!==Math.round(w*dpr)||dial.height!==Math.round(h*dpr)){dial.width=Math.round(w*dpr);dial.height=Math.round(h*dpr)}
 const g=dg;g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
 const er=clamp(w*.036,17,32),cx=w/2,rx=Math.min(w/2-er-6,h*1.05),ry=Math.min((h-er*2-44)/2,rx*.36),cy=Math.min(h*.47,h-ry-er-40);
 const n=Math.max(0,state.years),gap=Math.min(rx*.045,rx*.5/Math.max(1,n));
 const pt=(f,r=0)=>{const a=Math.PI/2-f*TAU;return [cx+Math.cos(a)*(rx-r),cy+Math.sin(a)*(ry-r*ry/rx)]};
 const line=(f0,f1,r)=>{g.beginPath();for(let i=0;i<=160;i++){const p=pt(mix(f0,f1,i/160),r);i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1])}g.stroke()};
 // 太陽(ふたつの光がひとつになったもの)
 const sr=ry*.95,l=g.createRadialGradient(cx,cy,0,cx,cy,sr);l.addColorStop(0,'#fff');l.addColorStop(.2,'#fff3cf');l.addColorStop(.34,'rgba(255,214,140,.75)');l.addColorStop(1,'rgba(255,200,140,0)');g.fillStyle=l;g.beginPath();g.arc(cx,cy,sr,0,TAU);g.fill();
 // 過ぎた年の輪
 g.lineWidth=1.4;g.strokeStyle='#c07a2c';for(let i=1;i<=n;i++){g.globalAlpha=.75;line(0,1,i*gap)}
 g.globalAlpha=.4;g.strokeStyle='#1b2647';g.lineWidth=1;line(0,1,0);g.globalAlpha=1;
 g.strokeStyle='#b4601a';g.lineWidth=3;g.lineCap='round';const f=state.today?1:state.frac;line(0,f,0);
 // 10月1日の目印
 const m=pt(0);g.fillStyle='#1b2647';g.beginPath();g.moveTo(m[0],m[1]+er+4);g.lineTo(m[0]-5,m[1]+er+12);g.lineTo(m[0]+5,m[1]+er+12);g.fill();
 g.font='500 '+(w<500?14:17)+'px "Shippori Mincho",serif';g.textAlign='center';g.textBaseline='top';g.fillText(M+'月'+D+'日',m[0],m[1]+er+17);
 // 地球
 const e=pt(f);g.save();g.beginPath();g.arc(e[0],e[1],er,0,TAU);g.fillStyle='#2a5a94';g.fill();g.clip();
 if(tex){const s=calm?0:(time/45)%720,th=er*2;g.drawImage(tex,s,20,320,320,e[0]-er,e[1]-er,th,th)}
 const dx=(cx-e[0]),dy=(cy-e[1]),dl=Math.hypot(dx,dy)||1,sh=g.createRadialGradient(e[0]+dx/dl*er*.6,e[1]+dy/dl*er*.6,er*.2,e[0]+dx/dl*er*.4,e[1]+dy/dl*er*.4,er*1.7);
 sh.addColorStop(0,'rgba(255,240,210,.35)');sh.addColorStop(.45,'rgba(10,15,40,.05)');sh.addColorStop(1,'rgba(8,12,40,.6)');g.fillStyle=sh;g.fillRect(e[0]-er,e[1]-er,er*2,er*2);g.restore();
 if(state.today){g.strokeStyle='#b4601a';g.lineWidth=2;const u=calm?.5:(time/2200)%1;g.globalAlpha=1-u;g.beginPath();g.arc(e[0],e[1],er+4+u*er*1.4,0,TAU);g.stroke();g.globalAlpha=1}
}

/* ---- 10月1日: 花火と花びら ---- */
let petals=[],sparks=[],shots=0,nextShot=0;
function party(time,dt){
 fg.clearRect(0,0,W,H);
 if(!state.today||calm||!started)return;
 const c=tone(Math.max(0,state.years)),want=W<700?26:54;
 while(petals.length<want)petals.push({x:Math.random()*W,y:-Math.random()*H-20,s:5+Math.random()*7,v:26+Math.random()*30,a:Math.random()*TAU,w:.6+Math.random()*1.4,c:[c,c,'#ffc4b8','#fff'][petals.length%4]});
 for(const p of petals){p.y+=p.v*dt;p.a+=p.w*dt;p.x+=Math.sin(p.a)*22*dt;if(p.y>H+20){p.y=-20;p.x=Math.random()*W}
  fg.save();fg.translate(p.x,p.y);fg.rotate(p.a*.7);fg.scale(1,.35+.65*Math.abs(Math.cos(p.a)));fg.globalAlpha=.9;fg.fillStyle=p.c;fg.beginPath();fg.moveTo(0,-p.s);fg.quadraticCurveTo(p.s,-p.s*.2,0,p.s);fg.quadraticCurveTo(-p.s,-p.s*.2,0,-p.s);fg.fill();fg.restore()}
 // 花火は、一緒に過ごした年の数だけ上がる(10年を超えたら10発)
 const total=Math.min(10,Math.max(1,state.years));
 if(shots<total&&time>nextShot&&time-started>(fromGlobe?700:2900)){
  const side=shots%2?1:-1,x=W/2+side*W*(.16+Math.random()*.26),y=H*(.14+Math.random()*.26),n=W<700?46:80,v=Math.min(W,H)*(.26+Math.random()*.1);
  for(let i=0;i<n;i++){const a=(i+Math.random()*.8)/n*TAU,k=(i%3?1:.6)*(.82+Math.random()*.24);sparks.push({x,y,px:x,py:y,vx:Math.cos(a)*v*k,vy:Math.sin(a)*v*k,l:1,c:i%3?c:'#ffd98a'})}
  shots++;nextShot=time+650;
 }
 fg.lineCap='round';fg.lineWidth=2;
 for(const s of sparks){const f=Math.exp(-1.5*dt);s.vx*=f;s.vy=s.vy*f+34*dt;s.px=s.x;s.py=s.y;s.x+=s.vx*dt;s.y+=s.vy*dt;s.l-=dt*.5;
  if(s.l>0){fg.globalAlpha=clamp(s.l*1.4);fg.strokeStyle=s.c;fg.beginPath();fg.moveTo(s.x-s.vx*.2,s.y-s.vy*.2);fg.lineTo(s.x,s.y);fg.stroke()}}
 sparks=sparks.filter(s=>s.l>0);fg.globalAlpha=1;
}

/* ---- 文字 ---- */
const pad=n=>String(n).padStart(2,'0');
function words(){
 const n=state.years,feast=state.today&&n>0;
 $('ttl').innerHTML=feast?`結婚<b>${n}</b>周年`:'結婚しました';
 $('sub').textContent=`${Y}年${M}月${D}日`;
 $('anniv').hidden=!feast;if(feast)$('anniv').textContent=(NAMES[n]?NAMES[n][0]+'、':'')+'おめでとう';
 root.style.setProperty('--tone',tone(n));
 $('lap').textContent=feast?`あの日から、地球は太陽を${n}周しました。きょうから${n+1}周目です。`:n>0?`あの日から、地球は太陽を${n}周しました。いまは${n+1}周目です。`:'地球が太陽をひとまわりすると、最初の記念日です。';
 tick();
}
let said='';
function tick(){
 const s=Math.max(0,Math.ceil(state.left/1000)),h=state.today?(state.years>0?'きょうは結婚記念日':'きょう、結婚しました'):
  state.left<=DAY?`記念日まで<b>${Math.floor(s/3600)}:${pad(Math.floor(s/60)%60)}:${pad(s%60)}</b>`:`つぎの記念日まで<b>${Math.ceil(state.left/DAY)}</b>日`;
 if(h!==said){$('count').innerHTML=said=h;dial.setAttribute('aria-label',state.today?'地球が10月1日の位置にもどった図':`地球の公転の図。前の記念日から${Math.round(state.frac*100)}%進んだところ`)}
}
setInterval(()=>{ // 開いたまま0時をむかえたら、その場でお祝いに変わる
 if(!started)return;const was=state;state=when();
 if(was.today!==state.today||was.years!==state.years){shots=0;nextShot=0;petals=[];words()}else tick();
},500);

/* ---- 動かす ---- */
function size(){
 W=root.clientWidth;H=innerHeight;dpr=Math.min(devicePixelRatio||1,2);
 for(const [c,g] of [[sky,sg],[fx,fg]]){c.width=W*dpr;c.height=H*dpr;c.style.width=W+'px';c.style.height=H+'px';g.setTransform(dpr,0,0,dpr,0,0)}
 if(els.length)layoutPhotos();
}
const fromGlobe=q.has('from');
if(fromGlobe){q.delete('from');history.replaceState(null,'','./'+(q.size?'?'+q:''))}
for(let i=0;i<190;i++)stars.push([Math.random(),Math.random(),.4+Math.random()*1,.3+Math.random()*.7,Math.random()*TAU]);
size();
let sw=W;addEventListener('resize',()=>{if(innerWidth===sw&&Math.abs(innerHeight-H)<140&&'ontouchstart' in window)return;sw=innerWidth;size();if(calm)frame(performance.now(),true)});
let prev=0;
function frame(time,once){
 const dt=Math.min(.05,(time-prev)/1000);prev=time;
 const t=els.length?posOf():0;
 drawSky(t,time);
 if(started){placePhotos(t,time);drawDial(time);party(time,dt)}
 if(!calm&&once!==true)requestAnimationFrame(frame);
}
if(calm){addEventListener('scroll',()=>frame(performance.now(),true),{passive:true});setInterval(()=>frame(performance.now(),true),1000)}
requestAnimationFrame(frame);

try{
 const r=await fetch('album.json',{cache:'no-cache'});if(!r.ok)throw Error(r.status);
 let a=await r.json();if(a.locked)a=await unlock(a);
 [Y,M,D]=a.date.split('-').map(Number);photos=a.photos;$('mock').hidden=!a.sample;
 state=when();$('main').hidden=false;save('futari','1');
 build();layoutPhotos();words();started=performance.now();
 setTimeout(()=>document.body.classList.remove('pre'),calm?0:fromGlobe?150:1500);
}catch(e){
 $('main').hidden=false;$('album').hidden=true;document.querySelector('.orbit').hidden=true;document.body.classList.remove('pre');
 $('ttl').textContent='ページを読み込めませんでした';$('sub').textContent='電波のよいところで、もう一度ひらいてください。';
}
})();
