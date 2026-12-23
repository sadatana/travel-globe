// 隠し扉。合図が合うと、ふたつの光が輪になって futari/ へ移る。
// 一度開いた端末では、10月1日(日本時間)だけサイト名の横に小さな輪が灯る。
(function(){
 const PAGE='futari/',KEY='futari',calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const title=document.querySelector('.top b');
 let going=false,taps=[],typed='';
 if(title){
  title.style.cssText='touch-action:manipulation;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent';
  title.addEventListener('click',e=>{
   const n=performance.now();taps=taps.filter(t=>n-t<2500);taps.push(n);
   if(taps.length>=5){taps=[];go(e.clientX,e.clientY)}
  });
 }
 addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.key.length!==1||/^(input|textarea|select)$/i.test(e.target.tagName||''))return;
  typed=(typed+e.key).slice(-4);
  if(typed==='1001'){typed='';go(innerWidth/2,innerHeight/2)}
 });

 let cv=null;
 function go(x0,y0){
  if(going)return;going=true;
  if(calm){location.href=PAGE;return}
  cv=document.createElement('canvas');cv.setAttribute('aria-hidden','true');
  cv.style.cssText='position:fixed;inset:0;width:100%;height:100%;z-index:90';
  document.body.append(cv);
  const d=Math.min(devicePixelRatio||1,2),W=innerWidth,H=innerHeight,g=cv.getContext('2d');
  cv.width=W*d;cv.height=H*d;g.scale(d,d);
  // futari/ の最初の輪と同じ位置・大きさで終わる
  const R=Math.min(W*.4,H*.34),cx=W/2,cy=H/2,T=1700,t0=performance.now();
  // 前半: 合図の場所から輪のてっぺんへ飛ぶ(尾は消える)。後半: 左右に分かれて輪を描く
  const SPLIT=.4,io=k=>k*k*(3-2*k);
  const at=(k,s)=>{
   if(k<SPLIT){const e=io(k/SPLIT),w=Math.sin(e*Math.PI)*s*46;return [x0+(cx-x0)*e+w,y0+(cy-R-y0)*e+w*.4]}
   const a=-Math.PI/2+s*Math.PI*io((k-SPLIT)/(1-SPLIT));return [cx+Math.cos(a)*R,cy+Math.sin(a)*R];
  };
  let left=false;
  const leave=()=>{if(!left){left=true;location.href=PAGE+'?from=globe'}};
  setTimeout(leave,T+400);
  requestAnimationFrame(function f(now){
   if(!cv)return;
   const k=Math.min(1,Math.max(0,(now-t0)/T));
   g.clearRect(0,0,W,H);g.fillStyle='rgba(10,15,31,'+Math.min(1,k*1.5)+')';g.fillRect(0,0,W,H);
   g.lineCap='round';
   for(const s of [-1,1]){
    g.strokeStyle='#ffd98a';g.lineWidth=1.5;
    if(k>SPLIT){g.globalAlpha=.8;g.beginPath();for(let i=0;i<=60;i++){const p=at(SPLIT+(k-SPLIT)*i/60,s);i?g.lineTo(p[0],p[1]):g.moveTo(p[0],p[1])}g.stroke()}
    for(let i=0;i<14;i++){const u=k-i*.012,v=u-.012;if(v<0||v>=SPLIT)continue;const p=at(u,s),o=at(v,s);g.globalAlpha=.7*(1-i/14);g.beginPath();g.moveTo(o[0],o[1]);g.lineTo(p[0],p[1]);g.stroke()}
    g.globalAlpha=1;
    const p=at(k,s),q=g.createRadialGradient(p[0],p[1],0,p[0],p[1],26);
    q.addColorStop(0,'#fff');q.addColorStop(.15,s<0?'#ffe3a3':'#ffc4b8');q.addColorStop(1,'rgba(255,200,150,0)');
    g.fillStyle=q;g.fillRect(p[0]-26,p[1]-26,52,52);
   }
   if(k<1)requestAnimationFrame(f);else leave();
  });
 }
 addEventListener('pageshow',e=>{if(e.persisted){going=false;if(cv)cv.remove();cv=null}});

 // 記念日の輪
 let known=false;try{known=localStorage.getItem(KEY)==='1'}catch(e){}
 if(!known||!title)return;
 const v=Date.parse((new URLSearchParams(location.search).get('now')||'').replace(' ','+'));
 const j=new Date((isNaN(v)?Date.now():v)+9*36e5);
 if(j.getUTCMonth()!==9||j.getUTCDate()!==1)return;
 const a=document.createElement('a');a.href=PAGE;a.setAttribute('aria-label','きょうは10月1日');
 a.style.cssText='display:grid;place-items:center;width:44px;height:44px;margin:-10px auto -10px -14px';
 a.innerHTML='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ffd98a" stroke-width="1.6" style="filter:drop-shadow(0 0 5px #ffb95e)" aria-hidden="true"><circle cx="9" cy="12" r="5.6"/><circle cx="15" cy="12" r="5.6"/></svg>';
 title.after(a);
})();
