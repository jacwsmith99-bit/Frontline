'use strict';
const E=window.Frontline,L=window.LivingFront,LU=window.LivingFrontUI,$=id=>document.getElementById(id),canvas=$('map'),ctx=canvas.getContext('2d');
let c,selected=null,target=null,supplyView=false,busy=false,sound=false,reinforceChoice='balanced',overlayType=null;
let audioCtx,toastTimer,strategicSelected=null,enemyAction=null,enemyFast=false;const saveKey='frontline-campaign-v1';
const R=41,HW=Math.sqrt(3)*R,HH=R*1.5,M=12;let CW=0,CH=0,mapBattle=null,mapZoom=0;
const sym={infantry:'×',armor:'⬭',mech:'⊠',artillery:'●',recon:'╱',engineer:'E'};
const colors={plain:'#c5c4a3',forest:'#8f9f7c',hill:'#b5af86',town:'#b6ad92',river:'#91b0bb',mountain:'#a29c88',road:'#d3c9a6'};
const outcome={2:'Decisive victory',1:'Minor victory',0:'Stalemate','-1':'Minor defeat','-2':'Decisive defeat'};
const esc=s=>String(s).replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]));
const pct=v=>Math.max(0,Math.min(100,v));
const TRAIN=window.FrontlineTraining;
const FIELD_GUIDE=window.FrontlineGuide.install(E);
function openFieldGuide(chapter,article){let m=c?.world?.missions.find(x=>x.id===strategicSelected);FIELD_GUIDE.open({chapter,article,unit:$('strategic').hidden?currentUnit()?.type:null,mission:$('strategic').hidden?c?.battle?.kind:m?.kind})}
let training=null;
function trainingStep(){return training?TRAIN.steps[training.index]:null}
function trainingAllowed(action,value){
 if(!training)return true;
 const s=trainingStep();if(!s)return false;
 let ok=false;
 if(action==='select')ok=s.action==='select'&&value===s.unit;
 if(action==='move')ok=s.action==='move'&&value===E.id(...s.tile);
 if(action==='preview')ok=['preview','ranged','attack'].includes(s.action)&&value===s.enemy;
 if(action==='attack')ok=['attack','ranged'].includes(s.action)&&value===s.enemy;
 if(action==='entrench')ok=s.action==='entrench';
 if(action==='supply')ok=s.action==='supply';
 if(action==='turn')ok=['turn','finish'].includes(s.action);
 if(action==='campaign')ok=s.action==='campaign';
 if(!ok)toast(s.task);return ok;
}
function trainingEvent(action){
 if(!training)return;
 let s=trainingStep();if(!s)return;
 let done=s.action===action||(s.action==='ranged'&&action==='attack')||(s.action==='finish'&&action==='turn');
 if(done)advanceTraining();
}
function trainingTarget(){
 let s=trainingStep();if(!s)return null;
 if(s.action==='move')return E.id(...s.tile);
 if(s.action==='select')return c.battle.units.find(u=>u.id===s.unit)?.tile;
 if(s.action==='preview'||(s.action==='ranged'&&!target)||(s.action==='attack'&&!target))return c.battle.units.find(u=>u.id===s.enemy)?.tile;
 return null;
}
function renderTraining(){
 const guide=$('trainingGuide'),s=trainingStep();
 document.body.classList.toggle('training-mode',!!s);guide.hidden=!s;
 document.querySelectorAll('.training-highlight').forEach(el=>el.classList.remove('training-highlight'));
 if(!s){guide.innerHTML='';return}
 let bar=TRAIN.steps.map((_,i)=>'<span class="'+(i<training.index?'done':i===training.index?'now':'')+'"></span>').join('');
 guide.innerHTML='<div class="training-top"><span class="eyebrow">TRAINING · '+(training.index+1)+' / '+TRAIN.steps.length+'</span><div class="training-actions"><button id="trainingRestart">Restart</button><button id="trainingExit">Exit training</button></div></div><div class="training-progress" aria-label="Step '+(training.index+1)+' of '+TRAIN.steps.length+'">'+bar+'</div><h2>'+s.title+'</h2><p>'+s.body+'</p><div class="training-task" role="status" aria-live="polite">'+s.task+'</div>'+(s.action==='read'?'<button id="trainingNext" class="primary small" style="margin-top:10px">Continue training</button>':'');
 $('trainingNext')?.addEventListener('click',()=>advanceTraining());
 $('trainingRestart').onclick=()=>{training.index=-1;advanceTraining()};
 $('trainingExit').onclick=()=>stopTraining(false);
 let button=s.button||(s.action==='ranged'&&target?'attack':null);
 if(button)$(button)?.classList.add('training-highlight');
 $('nextUnit').disabled=true;
}
function startTraining(returnTo='battle'){
 if(busy)return;
 if(training){closeOverlay();return}
 training={index:-1,backup:{c,selected,target,supplyView,returnTo}};
 closeOverlay();advanceTraining();
}
function advanceTraining(){
 if(!training)return;
 const previous=trainingStep();training.index++;
 let s=trainingStep();
 if(!s){finishTraining();return}
 if(!['result','campaign','defeat'].includes(s.scene)&&(!previous||previous.scene!==s.scene)){
  c=TRAIN.scenario(E,s.scene);selected=null;target=null;supplyView=false;
 }
 if(s.action==='select'){selected=null;target=null}
 else if(s.unit){selected=s.unit;if(s.action!=='attack')target=null}
 if(s.action==='supply'){selected=null;target=null;supplyView=false}
 if(s.scene==='campaign'){selected=null;target=null;supplyView=false}
 closeOverlay();render();
 if(s.scene==='result'||s.scene==='defeat'){resultScreen();return}
 // Keep battlefield in view when a new exercise starts. On phones the combat controls
 // are below the map, so guide players directly to the real confirmation action.
 if(window.innerWidth<=720){
  if(s.action==='attack')requestAnimationFrame(()=>$('attack')?.scrollIntoView({block:'center',behavior:'smooth'}));
  else if(s.action==='entrench')requestAnimationFrame(()=>$('entrench')?.scrollIntoView({block:'center',behavior:'smooth'}));
  else if(s.action==='move'||s.action==='select'||s.action==='preview'||s.action==='ranged'||s.action==='supply'||s.action==='read')requestAnimationFrame(()=>$('trainingGuide').scrollIntoView({block:'start',behavior:'smooth'}));
 }
}
function stopTraining(completed=false){
 if(!training||busy)return;
 const b=training.backup;training=null;c=b.c;selected=b.selected;target=b.target;supplyView=b.supplyView;
 closeOverlay();if(c.world&&c.phase!=='battle')worldScreen();else render();window.scrollTo(0,0);
 if(completed){try{localStorage.setItem('frontline-training-complete','1')}catch{}}
 if(b.returnTo==='start'||b.returnTo==='start-new'){startScreen(b.returnTo==='start-new')}
 else if(c.world&&c.phase!=='battle')worldScreen();
 else if(c.phase!=='battle')resultScreen();
 else if(completed)toast('Training complete. Your campaign is unchanged.');
}
function finishTraining(){
 overlay('<div class="overlay-title"><div><span class="eyebrow">TRAINING COMPLETE</span><h1 class="good">Ready for command</h1></div></div><p class="lead">You completed all '+TRAIN.steps.length+' exercise steps using the real game rules. Your saved campaign is unchanged.</p><div class="training-menu"><div class="lesson"><span class="lesson-number">✓</span><span>Battlefield fundamentals<small>Selection, movement, attack previews and turn order</small></span></div><div class="lesson"><span class="lesson-number">✓</span><span>Advanced tactics<small>Artillery, terrain, entrenchment, supply and relief</small></span></div><div class="lesson"><span class="lesson-number">✓</span><span>Campaign command<small>Objectives, victory, reinforcements, defeat and recovery</small></span></div></div><p>Remember: you do not need to destroy every opposing counter. Read the battle orders, preserve your army and keep your supply route open.</p><button id="trainingFinish" class="primary" style="width:100%">Return to campaign</button>','training-complete',false);
 $('trainingFinish').onclick=()=>stopTraining(true);
}
function trainingMenu(returnTo='battle'){
 if(busy)return;
 if(training){openFieldGuide();return}
 let completed=false;try{completed=localStorage.getItem('frontline-training-complete')==='1'}catch{}
 overlay('<div class="overlay-title"><div><span class="eyebrow">FIELD TRAINING</span><h1>Learn FRONTLINE</h1></div>'+closeButton()+'</div><p class="lead">Learn by playing a guided exercise with the real battle rules. Your campaign will not be changed.</p><div class="training-menu"><div class="lesson"><span class="lesson-number">01</span><span>Battlefield basics<small>Select, move, preview and attack</small></span></div><div class="lesson"><span class="lesson-number">02</span><span>Advanced tactics<small>Artillery, terrain, defense and supply</small></span></div><div class="lesson"><span class="lesson-number">03</span><span>Win the engagement<small>Objectives and enemy turns</small></span></div><div class="lesson"><span class="lesson-number">04</span><span>Campaign command<small>Reinforce, inspect the war and recover from defeat</small></span></div></div><button id="beginTraining" class="primary" style="width:100%">'+(completed?'Replay interactive tutorial':'Start interactive tutorial')+'</button><button id="openManual" class="ghost" style="width:100%;margin-top:8px">Open field guide</button>','training-menu');
 $('beginTraining').onclick=()=>startTraining(returnTo);$('openManual').onclick=()=>openFieldGuide();
 $('closeOverlay').onclick=()=>{closeOverlay();if(returnTo==='start'||returnTo==='start-new')startScreen(returnTo==='start-new');else if(c.world&&c.phase!=='battle')worldScreen();else if(c.phase!=='battle')resultScreen()};
}
function trainingNote(s=trainingStep()){
 return !s?'':'<div class="training-note"><b>TRAINING · '+(training.index+1)+' / '+TRAIN.steps.length+' · '+s.title+'</b><p>'+s.body+'</p><p style="color:#f6d78a"><strong>'+s.task+'</strong></p><button id="tutorialExitOverlay" class="small ghost">Exit training</button></div>';
}

function center(i){let p=E.pos(i,c.battle);return [M+HW/2+p.x*HW+(p.y%2)*HW/2,M+R+p.y*HH]}
function hexpath(x,y,r=R){ctx.beginPath();for(let i=0;i<6;i++){let angle=(i*60-90)*Math.PI/180;let a=x+r*Math.cos(angle),b=y+r*Math.sin(angle);if(i===0)ctx.moveTo(a,b);else ctx.lineTo(a,b)}ctx.closePath()}
function line(points,color,width=1){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}
function textAt(s,x,y,color,size=12,weight=700,align='center'){ctx.font=weight+' '+size+'px system-ui,sans-serif';ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillStyle=color;ctx.fillText(s,x,y)}
function roundRect(x,y,w,h,r,fill,stroke,width=1){ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fillStyle=fill;ctx.fill();if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}}
function icon(type,x,y,color){ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=2;ctx.beginPath();
 if(type==='armor'){ctx.ellipse(x,y,13,6,0,0,Math.PI*2);ctx.stroke();return}
 if(type==='artillery'){ctx.arc(x,y,4.8,0,Math.PI*2);ctx.fill();return}
 if(type==='engineer'){textAt('E',x,y,color,17);return}
 if(type==='recon'){line([[x-12,y+7],[x+12,y-7]],color,2);return}
 ctx.strokeRect(x-13,y-8,26,16);line([[x-13,y-8],[x+13,y+8]],color,1.8);line([[x+13,y-8],[x-13,y+8]],color,1.8);
 if(type==='mech'){ctx.beginPath();ctx.ellipse(x,y,10,4,0,0,Math.PI*2);ctx.stroke()}
}
function terrain(t,x,y,i){
 let rand=(n)=>((Math.sin(i*331.67+n*73.9)*43758.5453)%1+1)%1;
 if(t.terrain==='forest'){
  for(let j=0;j<6;j++){let a=x+(rand(j*2)-.5)*44,b=y+(rand(j*2+1)-.5)*36;ctx.beginPath();ctx.moveTo(a,b-8);ctx.lineTo(a-5,b+3);ctx.lineTo(a+5,b+3);ctx.closePath();ctx.fillStyle=j%2?'#617c55':'#6c845c';ctx.fill();line([[a,b+3],[a,b+6]],'#657354',1.3)}
 }else if(t.terrain==='hill'||t.terrain==='mountain'){
  for(let j=0;j<3;j++){let dx=(j-1)*17,dy=j%2?0:7;line([[x+dx-12,y+dy+12],[x+dx,y+dy-(t.terrain==='mountain'?18:6)],[x+dx+12,y+dy+12]],t.terrain==='mountain'?'#787564':'#96936f',1.6)}
 }else if(t.terrain==='river'){
  line([[x-26,y-12],[x-8,y-4],[x+8,y-13],[x+27,y-5]],'#7196a3',1.4);line([[x-26,y+9],[x-8,y+17],[x+8,y+8],[x+27,y+16]],'#7097a6',1.4)
 }else if(t.terrain==='town'){
  for(let j=0;j<5;j++){let px=x+(rand(j*2)-.5)*42,py=y+(rand(j*2+1)-.5)*36;ctx.fillStyle='#92816c';ctx.fillRect(px-5,py-4,10,8);ctx.strokeStyle='#736d5d';ctx.strokeRect(px-5,py-4,10,8)}
 }else{
  for(let j=0;j<5;j++){let a=x+(rand(j*2)-.5)*51,b=y+(rand(j*2+1)-.5)*44;line([[a,b],[a+4,b-2]],'#a7a787',.8)}
 }
}
function draw(){
 let b=c.battle;E.refreshIntel(b);CW=Math.ceil(HW*(E.width(b)+.5)+M*2);CH=Math.ceil(R*2+HH*(E.height(b)-1)+M*2);
 if(mapBattle!==b){mapBattle=b;mapZoom=0;updateMapScale();$('mapScroll').scrollTo(0,0)}
 let ratio=Math.min(devicePixelRatio||1,2,4096/Math.max(CW,CH));let pw=Math.round(CW*ratio),ph=Math.round(CH*ratio);if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;canvas.style.aspectRatio=CW+'/'+CH}
 ctx.setTransform(ratio,0,0,ratio,0,0);ctx.fillStyle='#303d39';ctx.fillRect(0,0,CW,CH);
 let u=E.living(b,0).find(x=>x.id===selected&&!x.exited),reach=u&&!busy?E.reachable(b,u):new Map; let zones=(b.supplyZones||[[],[]]).map(a=>new Set(a));
 for(let i=0;i<b.tiles.length;i++){
  let t=b.tiles[i],[x,y]=center(i),owner=E.knownOwner(b,i),seen=E.observed(b,i);if(t.blocked){if(b.shape==='Coastline'){hexpath(x,y);ctx.fillStyle='#658695';ctx.fill();line([[x-15,y],[x+15,y]],'#86a2ab',1)}continue;}
  hexpath(x,y);ctx.fillStyle=colors[t.terrain];ctx.fill();ctx.save();ctx.clip();terrain(t,x,y,i);
  if(owner!==-1){ctx.fillStyle=owner===0?'#537f9f20':'#b5604f21';ctx.fillRect(x-HW/2,y-R,HW,R*2)}
  if(supplyView&&seen){ctx.fillStyle=zones[0].has(i)?'#4f914466':zones[1].has(i)?'#a6534866':'#2a302b44';ctx.fillRect(x-HW/2,y-R,HW,R*2);if(zones[0].has(i)||zones[1].has(i)){ctx.strokeStyle=zones[0].has(i)?'#528a3f':'#a45c43';ctx.lineWidth=2;ctx.stroke()}}
  if(!seen){ctx.fillStyle='#28332d66';ctx.fillRect(x-HW/2,y-R,HW,R*2)}
  ctx.restore();hexpath(x,y);ctx.strokeStyle='#777b626e';ctx.lineWidth=.8;ctx.stroke();
 }
 // Connect roads and draw territorial edges.
 for(let i=0;i<b.tiles.length;i++){
  let t=b.tiles[i],[x,y]=center(i),owner=E.knownOwner(b,i);if(t.blocked)continue;
  if(t.terrain==='road'){for(let n of E.neighbors(i,b)){if(b.tiles[n].terrain==='road'&&n>i){let [nx,ny]=center(n);line([[x,y],[nx,ny]],'#857a63',4);line([[x,y],[nx,ny]],'#e7ddbb',2)}}}
  if(owner!==-1){for(let n of E.neighbors(i,b)){let other=E.knownOwner(b,n);if(other===owner||(other!==-1&&n<i))continue;let [nx,ny]=center(n);let dx=nx-x,dy=ny-y,mx=(nx+x)/2,my=(ny+y)/2,len=Math.hypot(dx,dy);let tx=-dy/len*R/2,ty=dx/len*R/2;line([[mx-tx,my-ty],[mx+tx,my+ty]],owner===0?'#51799299':'#a4544899',2.1)}}
  if(reach.has(i)&&E.observed(b,i)){hexpath(x,y,R-2);ctx.fillStyle='#b7d77d55';ctx.fill();ctx.strokeStyle='#557b37';ctx.lineWidth=2;ctx.stroke();ctx.beginPath();ctx.arc(x,y,2.8,0,Math.PI*2);ctx.fillStyle='#496c38';ctx.fill()}
 }
 for(let i=0;i<b.objectives.length;i++){
  let tile=b.objectives[i],[x,y]=center(tile),owner=E.knownOwner(b,tile);let yy=y-26;
  ctx.beginPath();ctx.moveTo(x,yy-10);ctx.lineTo(x+10,yy);ctx.lineTo(x,yy+10);ctx.lineTo(x-10,yy);ctx.closePath();ctx.fillStyle=owner===0?'#315e79':owner===1?'#a34c3f':'#6c6754';ctx.fill();ctx.strokeStyle='#f1cf78';ctx.lineWidth=2.2;ctx.stroke();textAt(String.fromCharCode(65+i),x,yy,'#fff3ce',11,900);
 }
 for(let i=0;i<b.tiles.length;i++){
  let t=b.tiles[i];if(t.blocked)continue;let [xx,yy]=center(i);if(t.exit){hexpath(xx,yy,R-4);ctx.setLineDash([5,4]);ctx.strokeStyle='#ebd889';ctx.lineWidth=2.8;ctx.stroke();ctx.setLineDash([]);textAt('EXIT',xx,yy+27,'#332d19',10,900)}if(!t.depot)continue;
  let [x,y]=center(i);if(!E.at(b,i)||!E.observed(b,i)){textAt('▣',x,y+1,E.knownOwner(b,i)===0?'#55748b':'#98574b',19)}
 }
 for(let unit of E.living(b)){
  if(unit.exited||!E.visible(b,unit))continue;
  let [x,y]=center(unit.tile),isSelected=unit.id===selected,isTarget=unit.id===target,attackable=u&&E.canAttack(b,u,unit);
  if(attackable){hexpath(x,y,R-3);ctx.strokeStyle='#a02f22';ctx.lineWidth=3;ctx.stroke()}
  if(isSelected||isTarget){hexpath(x,y,R-2);ctx.strokeStyle=isSelected?'#fff2b1':'#f5a16e';ctx.lineWidth=4;ctx.stroke()}
  let w=54,h=40,fill=unit.side===0?'#3b6987':'#a45143',ready=!unit.attacked&&(!unit.moved||E.living(b,1-unit.side).some(v=>E.canAttack(b,unit,v)));
  ctx.shadowColor='#2631236b';ctx.shadowBlur=4;ctx.shadowOffsetY=3;
  roundRect(x-w/2,y-h/2,w,h,3,fill,unit.side===0?'#b7d2de':'#f1c4ac',1.3);ctx.shadowColor='transparent';ctx.shadowBlur=0;ctx.shadowOffsetY=0;
  if(unit.side===0&&!ready){ctx.fillStyle='#152b3670';ctx.fillRect(x-w/2+1,y-h/2+1,w-2,h-2)}
  if(unit.role==='convoy'){textAt('SUP',x,y-4,'#f8e6a9',14,900)}else icon(unit.type,x,y-4,'#f8f5e7');
  if(unit.role==='relief')textAt('!',x+w/2-5,y-h/2+5,'#ffe4a2',14,900);
  textAt(String(Math.round(unit.hp)),x,y+13,'#f8f5e7',10,800);
  ctx.fillStyle='#1c282b';ctx.fillRect(x-w/2+4,y+h/2-3,w-8,3);ctx.fillStyle=unit.hp>55?'#d2e5a9':unit.hp>29?'#f0ca79':'#ef8b6c';ctx.fillRect(x-w/2+4,y+h/2-3,(w-8)*unit.hp/100,3);
  if(unit.entrenched)textAt('⌂',x+w/2-5,y-h/2+5,'#e9d3a2',12,900)
  if(unit.supply<2){ctx.beginPath();ctx.arc(x-w/2+4,y-h/2+4,5,0,Math.PI*2);ctx.fillStyle=unit.supply===0?'#ed8c56':'#f1d678';ctx.fill();ctx.strokeStyle='#3e3025';ctx.stroke()}
  if(unit.side===0&&ready){ctx.beginPath();ctx.arc(x+w/2-3,y+h/2-4,3.2,0,Math.PI*2);ctx.fillStyle='#cce8a2';ctx.fill()}
 }
 if(enemyAction){
  let a=enemyAction;ctx.save();
  if(a.kind==='move'){
   for(let run of a.runs){if(run.length>1){ctx.setLineDash([6,4]);line(run.map(center),'#fff0ad',5);ctx.setLineDash([])}for(let tile of run){let [x,y]=center(tile);ctx.beginPath();ctx.arc(x,y,3.5,0,Math.PI*2);ctx.fillStyle='#e9cc76';ctx.fill()}let [x,y]=center(run.at(-1));hexpath(x,y,R-3);ctx.strokeStyle='#f3cf77';ctx.lineWidth=4;ctx.stroke()}
  }else if(a.kind==='attack'){
   if(a.from!==null)line([center(a.from),center(a.to)],'#dd8468',4);
   let [x,y]=center(a.to);hexpath(x,y,R-2);ctx.strokeStyle='#ffe09a';ctx.lineWidth=5;ctx.stroke();textAt('HIT',x,y-27,'#a83727',13,900);
  }else if(a.kind==='entrench'){let [x,y]=center(a.tile);hexpath(x,y,R-3);ctx.strokeStyle='#e0b978';ctx.lineWidth=3;ctx.stroke()}
  ctx.restore();
 }
 let marked=trainingTarget();
 if(marked!==null&&marked!==undefined&&marked>=0){
  let [x,y]=center(marked);ctx.save();hexpath(x,y,R-3);ctx.strokeStyle='#3b3826';ctx.lineWidth=7;ctx.stroke();hexpath(x,y,R-5);ctx.strokeStyle='#ffdb70';ctx.lineWidth=4;ctx.setLineDash([8,4]);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.arc(x,y-26,10,0,Math.PI*2);ctx.fillStyle='#ffdc70';ctx.fill();ctx.strokeStyle='#393c27';ctx.lineWidth=2;ctx.stroke();textAt('!',x,y-26,'#313629',14,900);ctx.restore();
 }
}
function save(){if(training)return;try{localStorage.setItem(saveKey,JSON.stringify(c))}catch{}}
function load(){try{let saved=JSON.parse(localStorage.getItem(saveKey));if(saved?.version===1&&(saved.world?.version===1||saved.battle?.tiles?.length===E.width(saved.battle)*E.height(saved.battle))){if(saved.battle){E.updateSupply(saved.battle);E.refreshIntel(saved.battle)}return saved}}catch{}return null}
function playTone(type){if(!sound)return;try{audioCtx??=new (window.AudioContext||window.webkitAudioContext)();audioCtx.resume();let o=audioCtx.createOscillator(),g=audioCtx.createGain();o.connect(g);g.connect(audioCtx.destination);o.type=type==='attack'?'triangle':'sine';o.frequency.setValueAtTime(type==='attack'?95:280,audioCtx.currentTime);o.frequency.exponentialRampToValueAtTime(type==='attack'?50:170,audioCtx.currentTime+.12);g.gain.setValueAtTime(.07,audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,audioCtx.currentTime+.18);o.start();o.stop(audioCtx.currentTime+.18)}catch{}}
function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2300)}
function currentUnit(){return c?.battle&&E.living(c.battle,0).find(u=>u.id===selected&&!u.exited)}
function pickReady(){let units=E.living(c.battle,0).filter(u=>!u.exited&&(!u.moved&&!u.attacked||!u.attacked&&E.living(c.battle,1).some(v=>E.canAttack(c.battle,u,v))));let idx=units.findIndex(u=>u.id===selected);selected=units[(idx+1)%units.length]?.id??null;target=null}
function frontHTML(){let l=pct((c.front-E.MIN)/(E.MAX-E.MIN)*100);return '<div class="front-track" style="background:linear-gradient(90deg,#557d98 0 '+l+'%,#a55d50 '+l+'% 100%)"><i style="left:'+l+'%"></i></div><div class="tracklabels"><span>Your capital</span><span>Enemy capital</span></div>'}
function meter(label,val,cls=''){return '<div class="meter-title"><span>'+label+'</span><strong>'+val+'%</strong></div><div class="meter"><i class="'+cls+'" style="width:'+pct(val)+'%"></i></div>'}
function render(){
 if(!c.battle){if(c.world)worldScreen();return} $('app').hidden=false;$('strategic').hidden=true;document.body.classList.remove('strategic-mode');
 let b=c.battle,u=currentUnit(),v=E.living(b,1).find(x=>x.id===target);
 if(!u||!v||!E.canAttack(b,u,v)){target=null;v=null}
 $('briefing').innerHTML='<div><span class="eyebrow">'+esc(c.theater)+' · BATTLE '+String(c.number).padStart(2,'0')+'</span><h1>Battle of '+esc(b.place)+'</h1><p>'+esc(c.factions[0])+' <span style="color:#7d8f7d">vs.</span> '+esc(c.factions[1])+'</p></div><span class="battle-tag">'+esc(training?'PRACTICE':b.kind.toUpperCase())+'</span>';
 $('mapStatus').textContent=supplyView?'Green: your supply · Red: enemy supply':busy?'Enemy turn · observing visible actions':b.modifiers?.includes('Fog')?'Fog · shaded hexes unobserved':'Select a friendly counter';
 $('enemyPlayback').hidden=!busy;$('enemyPlayback').textContent=enemyAction?enemyAction.text:'Enemy turn · checking visible activity…';
 $('supplyBtn').classList.toggle('active',supplyView);$('supplyBtn').setAttribute('aria-pressed',String(supplyView));
 let status=E.missionStatus(b);
 $('missionStrip').hidden=!b.plan;
 if(b.plan){$('missionStrip').innerHTML='<div class="mission-strip-top"><span>'+esc(b.size)+' · '+esc(b.shape)+' · '+E.width(b)+' × '+E.height(b)+'</span><button id="missionBrief" class="small ghost">Briefing</button></div><strong>'+esc(status.label)+'</strong><p>'+esc(E.objectiveText(b))+'</p>'+(b.operation?'<div class="op-line">'+esc(b.operation.name)+' · Phase '+(b.operation.index+1)+' / '+b.operation.total+'</div>':'');$('missionBrief').onclick=()=>briefingScreen(false)}
 let special=b.plan?.mode;
 $('orders').innerHTML='<div class="panel-heading"><h3>Battle orders</h3><span class="muted">'+esc(status.label)+'</span></div><p>'+esc(E.objectiveText(b))+'</p><div class="objective-list">'+b.objectives.map((i,k)=>{let o=E.knownOwner(b,i),visited=b.visited?.includes(i);return '<div class="objective-row"><span><span class="mini-diamond">◆</span> '+String.fromCharCode(65+k)+' · '+esc(b.objectiveNames?.[k]||(b.kind==='Fighting retreat'?'Evacuation':'Objective'))+'</span><span class="chip '+(o===1?'enemy':o===-1?'neutral':'')+'">'+(visited&&['recon','raid'].includes(special)?'Visited':!E.observed(b,i)?(o===0?'Last: held':o===1?'Last: enemy':'Unobserved'):o===0?'Held':o===1?'Enemy':'Neutral')+'</span></div>'}).join('')+'</div>'+(b.plan?'<div class="secondary-orders"><h3>Optional objectives</h3>'+E.secondaryStatus(b).map(x=>'<div class="optional-row"><span class="'+(x.met?'good':'muted')+'">'+(x.met?'✓':'○')+'</span><span>'+esc(x.label)+'</span></div>').join('')+'<small class="muted">+3 reserves each on victory</small></div>'+conditionsHTML(b):'');
 $('war').innerHTML='<div class="panel-heading"><h3>War status</h3><span class="muted">'+c.stats.won+'W / '+c.stats.lost+'L</span></div>'+meter('Your war support',c.support)+meter('Enemy war support',c.enemySupport,'redbar')+meter('Reserves',c.reserves,'goldbar')+frontHTML();
 $('log').innerHTML=b.log.slice(0,14).map(x=>'<div class="log-entry '+(x.side===1?'enemylog':'')+'"><time>T'+String(x.turn).padStart(2,'0')+'</time>'+esc(x.text)+'</div>').join('');
 let ready=E.living(b,0).filter(x=>!x.exited&&(!x.moved&&!x.attacked||!x.attacked&&E.living(b,1).some(v=>E.canAttack(b,x,v)))).length;
 $('turnInfo').innerHTML='<b>Turn '+b.turn+' / '+b.limit+'</b><br><span class="muted">'+(busy?'Enemy is moving…':ready+' formation'+(ready===1?'':'s')+' ready')+'</span>';
 $('endTurn').disabled=busy||c.phase!=='battle';$('nextUnit').disabled=busy||c.phase!=='battle'||!ready;$('endTurn').textContent=busy?'Enemy turn…':'End turn';
 if(!u){$('selection').innerHTML='<div class="unit-icon" style="background:#344538;border-color:#647762">✚</div><div class="unit-details"><h3>Select a blue counter</h3><span class="muted">Green hexes are reachable. Red outlines mark enemies in range. Tap an enemy to preview combat.</span></div>'}
 else{
 let T=E.TYPES[u.type],supply=u.supply===2?'Supplied':u.supply===1?'Low supply':'Isolated';
 $('selection').innerHTML='<div class="unit-icon">'+(u.role==='convoy'?'SUP':sym[u.type])+'</div><div class="unit-details"><h3>'+esc(u.name)+' <span class="muted">'+(u.xp>=2?'★ Veteran':'')+'</span></h3><div class="unit-stats"><span><strong>'+u.hp+'</strong> strength</span><span><strong>'+(u.role==='convoy'?'—':T.atk)+'</strong> ATK</span><span><strong>'+T.def+'</strong> DEF</span><span><strong>'+T.move+'</strong> MOV</span><span class="'+(u.supply===2?'good':'danger')+'">'+supply+'</span></div><div class="hpbar"><i style="width:'+u.hp+'%;background:'+(u.hp>50?'#a7c18b':'#d5a16f')+'"></i></div><div class="muted" style="margin-top:4px">'+(u.moved?'Moved':u.attacked?'Movement spent':'Movement ready')+' · '+(u.role==='convoy'?'Noncombat supply cargo':u.attacked?'Action spent':'Attack ready')+(u.entrenched?' · Entrenched':'')+'</div></div><div class="unit-buttons"><button id="unitGuide" class="ghost" aria-label="Open guide for selected unit">Unit guide</button><button id="entrench" '+(u.attacked||u.moved||u.entrenched||busy||u.role==='convoy'?'disabled':'')+'>Entrench</button>'+(E.canWithdraw(b,u)?'<button id="withdraw" class="secondary">'+(u.role==='convoy'?'Deliver':'Withdraw')+'</button>':'')+'</div>';
 if(v){let p=E.combatValues(b,u,v),lo=Math.round(p.damage*.84),hi=Math.round(p.damage*1.16);$('selection').insertAdjacentHTML('beforeend','<div class="attack-preview"><div><strong>'+esc(v.name)+' · '+(p.ratio>=1.2?'Favorable':p.ratio>=.85?'Even odds':'Risky')+'</strong><p>Damage '+lo+'–'+hi+' · Return '+Math.round(p.retaliation*.82)+'–'+Math.round(p.retaliation*1.18)+'<br>'+E.TERRAIN[p.terrain].name+(p.entrenched?' · Entrenched':'')+(p.support?' · '+p.support+' supporting':'')+'</p></div><button id="attack">Attack</button><button id="cancelAttack" class="ghost">Cancel</button></div>')}
 $('unitGuide')?.addEventListener('click',()=>openFieldGuide('units','unit-'+u.type));
 $('entrench')?.addEventListener('click',()=>{if(!trainingAllowed('entrench'))return;if(E.entrench(b,u)){playTone('move');toast(u.name+' entrenched');afterAction();trainingEvent('entrench')}});
 $('withdraw')?.addEventListener('click',()=>{if(busy)return;if(E.withdraw(b,u)){selected=null;target=null;afterAction()}});
 $('attack')?.addEventListener('click',()=>{if(busy||!trainingAllowed('attack',v.id))return;let result=E.attack(c,u,v);if(result){playTone('attack');toast('Damage '+result.damage+(result.back?' · Return '+result.back:''));target=null;afterAction();trainingEvent('attack')}});
 $('cancelAttack')?.addEventListener('click',()=>{target=null;render()});
 }
 renderTraining();draw();
}
function afterAction(){save();render()}
function tileClick(i){
 if(c.phase!=='battle'||busy)return;
 let b=c.battle,u=currentUnit(),occupant=E.at(b,i);if(!E.playable(b,i))return;if(!E.observed(b,i)){toast('Unobserved terrain');return}
 if(occupant&&occupant.side===0&&!occupant.exited){if(!trainingAllowed('select',occupant.id))return;selected=occupant.id;target=null;playTone('move');render();trainingEvent('select');return}
 if(occupant&&occupant.side===1){if(u&&E.canAttack(b,u,occupant)){if(!trainingAllowed('preview',occupant.id))return;target=occupant.id;render();trainingEvent('preview');if(training&&window.innerWidth<=720&&$('attack'))requestAnimationFrame(()=>$('attack')?.scrollIntoView({block:'center',behavior:'smooth'}));return}
 toast(occupant.name+' · '+occupant.hp+' strength · '+(occupant.entrenched?'Entrenched':E.TERRAIN[b.tiles[i].terrain].name));return}
 if(u&&E.reachable(b,u).has(i)){if(!trainingAllowed('move',i))return;if(E.move(b,u,i)){target=null;playTone('move');afterAction();trainingEvent('move');return}}
 target=null;toast(E.TERRAIN[b.tiles[i].terrain].name+(b.tiles[i].objective?' · Objective':'')+(u?' · Out of reach':''));render();
}
canvas.addEventListener('click',e=>{let rect=canvas.getBoundingClientRect(),x=(e.clientX-rect.left)*CW/rect.width,y=(e.clientY-rect.top)*CH/rect.height;let best=-1,min=Infinity;for(let i=0;i<c.battle.tiles.length;i++){let [a,b]=center(i),d=Math.hypot(x-a,y-b);if(d<min){best=i;min=d}}if(min<R&&E.playable(c.battle,best))tileClick(best)});
function focusEnemyAction(a){
 let tile=a.kind==='move'?a.runs.at(-1)?.at(-1):a.kind==='attack'?a.to:a.tile;
 if(tile===undefined||tile===null)return;
 let [x,y]=center(tile),scroll=$('mapScroll'),r=canvas.getBoundingClientRect(),sr=scroll.getBoundingClientRect();
 let cx=r.left+x/CW*r.width,cy=r.top+y/CH*r.height;
 if(cx<sr.left+24||cx>sr.right-24||cy<sr.top+24||cy>sr.bottom-24){scroll.scrollLeft+=cx-(sr.left+sr.width/2);scroll.scrollTop+=cy-(sr.top+sr.height/2)}
}
async function endTurn(){
 if(busy||!$('overlay').hidden||!$('strategic').hidden||c.phase!=='battle'||!trainingAllowed('turn'))return;
 busy=true;target=null;enemyAction=null;save();render();
 let seq=E.enemyTurn(c);
 try{
  await new Promise(r=>setTimeout(r,120));
  for(let step=seq.next();!step.done;step=seq.next()){
   enemyAction=step.value;render();focusEnemyAction(enemyAction);
   if(enemyAction.kind==='attack')playTone('attack');
   await new Promise(r=>setTimeout(r,(enemyAction.kind==='entrench'?230:enemyAction.kind==='attack'?610:500)/(enemyFast?2:1)));
  }
 }finally{enemyAction=null;busy=false;selected=null;if(c.phase==='battle')pickReady();save();render()}
 if(training){trainingEvent('turn');return}
 if(c.phase!=='battle')resultScreen();else toast('Turn '+c.battle.turn+' · Your orders');
}
function overlay(html,type,closable=true){overlayType=type;$('overlay').hidden=false;$('overlay').innerHTML='<div class="overlay-card" role="dialog" aria-modal="true">'+html+'</div>';if(closable)$('closeOverlay')?.addEventListener('click',closeOverlay);let title=$('overlay').querySelector('.overlay-title');if(title&&type!=='training-menu'){let button=document.createElement('button');button.type='button';button.className='ghost small overlay-guide';button.textContent='Guide';button.setAttribute('aria-label','Open field guide');button.onclick=()=>openFieldGuide();let close=$('closeOverlay');title.insertBefore(button,close||null)}}
function closeOverlay(){$('overlay').hidden=true;overlayType=null}
function closeButton(){return '<button id="closeOverlay" class="icon-btn" aria-label="Close">×</button>'}
function comparison(){return '<div class="card-grid"><div class="stat-card"><small>Victories</small><strong class="good">'+c.stats.won+'</strong></div><div class="stat-card"><small>Defeats</small><strong class="danger">'+c.stats.lost+'</strong></div><div class="stat-card"><small>Stalemates</small><strong>'+c.stats.draw+'</strong></div></div>'}
function campaignScreen(){if(busy)return;if(c.world&&!training){closeOverlay();worldScreen();return}if(!trainingAllowed('campaign'))return;let route=Array.from({length:48},(_,i)=>'<i class="'+(i<14+c.front?'held ': '')+(i===14+c.front?'current':'')+'" title="Sector '+(i+1)+'"></i>').join('');overlay('<div class="overlay-title"><div><span class="eyebrow">'+esc(c.theater)+'</span><h1>Campaign map</h1></div>'+closeButton()+'</div><p>'+esc(c.factions[0])+' vs. '+esc(c.factions[1])+' · Battle '+c.number+'</p>'+trainingNote()+'<div class="war-map"><div class="tracklabels"><b>'+esc(c.factions[0])+'</b><b>'+esc(c.factions[1])+'</b></div><div class="route">'+route+'</div><div class="tracklabels"><span>Home capital</span><strong>Front: '+(c.front>=0?'+':'')+c.front+'</strong><span>Enemy capital</span></div></div>'+comparison()+meter('Your war support',c.support)+meter('Enemy war support',c.enemySupport,'redbar')+'<h3>Army roster · '+c.roster.filter(u=>u.hp>0).length+' active</h3><div class="history">'+c.roster.filter(u=>u.hp>0).sort((a,b)=>b.xp-a.xp).map(u=>'<div class="history-row"><span>'+sym[u.type]+' '+esc(u.name)+'<small>'+u.battles+' engagements · '+u.kills+' formations defeated'+(u.xp>=2?' · Veteran':'')+'</small></span><strong>'+u.hp+'%</strong></div>').join('')+'</div><h3>Campaign record</h3><div class="history">'+(c.history.length?c.history.slice().reverse().map(r=>'<div class="history-row"><span>'+r.number+'. '+esc(r.place)+'<small>'+esc(r.kind)+' · '+(r.size?esc(r.size)+' · ':'')+(r.shape?esc(r.shape)+' · ':'')+r.turns+' turns</small></span><b class="'+(r.score>0?'good':r.score<0?'danger':'')+'">'+outcome[r.score]+'</b></div>').join(''):'<p>No completed battles yet.</p>')+'</div><div class="row" style="margin-top:20px"><button id="newCampaign">New campaign</button><button id="returnBattle" class="primary">Return</button></div>','campaign');if(training){
 $('newCampaign').textContent='Demonstrate defeat';$('newCampaign').classList.add('primary');
 $('returnBattle').textContent='Back to exercise';$('returnBattle').classList.remove('primary');
 $('newCampaign').onclick=()=>{E.finish(c,true);advanceTraining()};
 $('returnBattle').onclick=closeOverlay;$('tutorialExitOverlay')?.addEventListener('click',()=>stopTraining(false));
 }else{$('newCampaign').onclick=()=>startScreen(true);$('returnBattle').onclick=()=>{closeOverlay();if(c.phase!=='battle')resultScreen()}}}
function worldScreen(animate=false){
 if(!c.world||training)return;
 $('app').hidden=true;$('strategic').hidden=false;document.body.classList.add('strategic-mode');
 const scroll=$('strategic').querySelector('.lf-map-scroll'),oldScroll=scroll?.scrollLeft;
 strategicSelected=LU.render(c,L,$('strategic'),strategicSelected,{
  animate,
  select:id=>{strategicSelected=id;worldScreen();if(innerWidth<=760)requestAnimationFrame(()=>$('strategic').querySelector('.lf-detail')?.scrollIntoView({block:'start',behavior:'smooth'}))},
  directive:(id,value)=>{if(L.directive(c,id,value)){save();worldScreen()}},
  launch:id=>{if(!L.launch(c,id))return;selected=null;target=null;supplyView=false;enemyAction=null;pickReady();save();closeOverlay();render();window.scrollTo(0,0);briefingScreen(true)},
  return:()=>{closeOverlay();render();if(c.phase!=='battle')resultScreen();window.scrollTo(0,0)},
  guide:()=>openFieldGuide('campaign','living-front'),
  roster:()=>strategicRoster(),
  newCampaign:()=>startScreen(true),
  delegate:delegateConfirm,
  advance:()=>{if(L.nextWeek(c)){strategicSelected=null;save();worldScreen();window.scrollTo(0,0)}}
 });
 const mapScroll=$('strategic').querySelector('.lf-map-scroll');if(mapScroll){if(oldScroll!==undefined)mapScroll.scrollLeft=oldScroll;else mapScroll.scrollLeft=Math.max(0,(mapScroll.scrollWidth-mapScroll.clientWidth)/2)}
}
function strategicRoster(){
 let w=c.world;
 overlay('<div class="overlay-title"><div><span class="eyebrow">WEEK '+w.week+'</span><h1>Army & campaign record</h1></div>'+closeButton()+'</div>'+comparison()+w.sectors.map(s=>'<h3>'+esc(s.name)+' · '+L.forces(c,s.id).length+' formations</h3><div class="history">'+L.forces(c,s.id).sort((a,b)=>b.xp-a.xp).map(u=>'<div class="history-row"><span>'+sym[u.type]+' '+esc(u.name)+'<small>'+u.battles+' engagements · '+(u.xp>=2?'Veteran':'Regular')+'</small></span><b>'+u.hp+'%</b></div>').join('')+'</div>').join('')+'<h3>Recent engagements</h3>'+LU.history(c),'roster');
}
function delegateConfirm(){
 if(c.phase!=='planning')return;
 overlay('<div class="overlay-title"><h1>Delegate the week?</h1>'+closeButton()+'</div><p>All available engagements will resolve under their selected AI directives. No personal battle this week.</p><button class="primary" id="confirmDelegate" style="width:100%">Resolve week</button>','delegate');
 $('confirmDelegate').onclick=()=>{if(L.resolveWeek(c)){save();closeOverlay();worldScreen(true);window.scrollTo(0,0)}};
}
function conditionsHTML(b){
 let modifiers=b.modifiers||[],events=b.events||[];
 if(!modifiers.length&&!events.length)return '<div class="battle-conditions"><h3>Conditions</h3><p class="muted">No special conditions.</p></div>';
 return '<div class="battle-conditions"><h3>Conditions & events</h3>'+modifiers.map(x=>'<div class="condition"><b>'+esc(x)+'</b><small>'+esc(E.CONDITIONS[x]||'')+'</small></div>').join('')+events.map(x=>'<div class="condition event"><b>'+esc(x.text)+'</b><small>'+(x.done?'Resolved':'Forecast · Turn '+x.turn)+'</small></div>').join('')+'</div>';
}
function briefingScreen(fresh=false){
 let b=c.battle;if(training||!b.plan)return;
 const groups=[0,1].map(side=>E.living(b,side).filter(u=>!u.exited).length);
 overlay('<div class="overlay-title"><div><span class="eyebrow">'+(b.operation?esc(b.operation.name)+' · Phase '+(b.operation.index+1)+'/'+b.operation.total:'BATTLE '+b.number+' · FIELD ORDERS')+'</span><h1>'+esc(b.kind)+'</h1></div>'+closeButton()+'</div><p class="lead">Battle of '+esc(b.place)+'</p><div class="card-grid"><div class="stat-card"><small>Battlefield</small><strong>'+esc(b.size)+'</strong><small>'+esc(b.shape)+' · '+E.width(b)+' × '+E.height(b)+'</small></div><div class="stat-card"><small>Formations</small><strong>'+groups[0]+' vs '+groups[1]+'</strong><small>Friendly / enemy</small></div><div class="stat-card"><small>Turn limit</small><strong>'+b.limit+'</strong></div></div><h3>Primary objective</h3><p>'+esc(E.objectiveText(b))+'</p><h3>Optional objectives</h3>'+E.secondaryStatus(b).map(x=>'<div class="optional-row"><span>○</span>'+esc(x.label)+'</div>').join('')+'<p class="muted">Each completed optional objective awards +3 reserves if you win.</p>'+conditionsHTML(b)+'<button id="beginBattle" class="primary" style="width:100%;margin-top:16px">'+(fresh?'Begin battle':'Return to battle')+'</button>','briefing');$('beginBattle').onclick=closeOverlay;
}
function startScreen(confirmNew=false){overlay('<div class="overlay-title"><div><span class="eyebrow">OPERATIONAL COMMAND</span><h1>FRONTLINE</h1></div>'+(confirmNew?closeButton():'')+'</div><p class="lead">Command a persistent army through a procedurally generated war. Advance, defend, retreat and fight back. Every battle changes the campaign.</p>'+(confirmNew?'<p class="danger">Starting a new campaign replaces your current local save.</p>':'')+'<button id="startTutorial" class="secondary" style="width:100%;margin-top:4px">Learn to play · Interactive tutorial</button><h3>Select difficulty</h3><div class="row"><button class="choice" data-diff="easy">Relaxed<span>More forgiving enemy</span></button><button class="choice chosen" data-diff="normal">Standard<span>Balanced challenge</span></button><button class="choice" data-diff="hard">Hard<span>Extra enemy formation</span></button></div><button class="primary" id="launch" style="width:100%;margin-top:18px">Begin campaign</button>','start',confirmNew);$('startTutorial').onclick=()=>trainingMenu(confirmNew?'start-new':'start');let diff='normal';document.querySelectorAll('[data-diff]').forEach(el=>el.onclick=()=>{diff=el.dataset.diff;document.querySelectorAll('[data-diff]').forEach(x=>x.classList.toggle('chosen',x===el))});$('launch').onclick=()=>{c=L.campaign(Date.now(),diff);selected=null;target=null;strategicSelected=null;save();closeOverlay();worldScreen();window.scrollTo(0,0)}}
function resultScreen(){
 if(c.world&&['planning','week-report','won','lost'].includes(c.phase)){worldScreen();return}let r=c.result,final=c.phase==='won'||c.phase==='lost',win=c.phase==='won';
 overlay('<div class="overlay-title"><div><span class="eyebrow">'+(final?'CAMPAIGN COMPLETE':'AFTER-ACTION REPORT · BATTLE '+r.number)+'</span><h1 class="'+(final?win?'good':'danger':r.score>0?'good':r.score<0?'danger':'')+'">'+(final?win?'War won':'War lost':outcome[r.score])+'</h1></div></div><p class="lead">'+(final?(win?'The enemy can no longer sustain the war.':'Your army can no longer sustain the war.'):(r.score>0?'Your forces have fulfilled their orders.':r.score<0?'Your army has suffered a setback. The war continues.':'Neither side has achieved a clear advantage.'))+'</p>'+trainingNote()+'<div class="card-grid"><div class="stat-card"><small>Frontline change</small><strong>'+ (r.delta>0?'+':'')+r.delta+'</strong></div><div class="stat-card"><small>Friendly strength lost</small><strong>'+r.losses[0]+'</strong></div><div class="stat-card"><small>Enemy strength lost</small><strong>'+r.losses[1]+'</strong></div></div>'+frontHTML()+comparison()+(final?'<div class="row"><button id="record">Campaign record</button><button class="primary" id="restart">New campaign</button></div>':'<h3>Prepare the army</h3><p class="muted">Surviving formations recover automatically. Allocate your reserves for the next engagement.</p><div class="row"><button class="choice chosen" data-reinforce="balanced">Balanced<span>Restore & replace</span></button><button class="choice" data-reinforce="repair">Refit<span>Restore more strength</span></button><button class="choice" data-reinforce="replacements">Replacements<span>More fresh units</span></button></div><button id="continue" class="primary" style="width:100%;margin-top:15px">'+(c.world?'Resolve remaining missions':training?'Next battle':'Continue campaign')+'</button><button id="record" class="ghost" style="width:100%;margin-top:8px">Campaign record</button>'),'result',false);
 if(r.secondary?.length){let el=$('overlay').querySelector('.card-grid');el?.insertAdjacentHTML('afterend','<div class="after-secondary"><strong>Optional objectives · '+(r.bonus||0)*3+' reserve bonus</strong>'+r.secondary.map(x=>'<div class="optional-row"><span class="'+(x.met?'good':'muted')+'">'+(x.met?'✓':'○')+'</span>'+esc(x.label)+'</div>').join('')+'</div>')}
 reinforceChoice='balanced';document.querySelectorAll('[data-reinforce]').forEach(el=>el.onclick=()=>{reinforceChoice=el.dataset.reinforce;document.querySelectorAll('[data-reinforce]').forEach(x=>x.classList.toggle('chosen',x===el))});
 $('continue')?.addEventListener('click',()=>{if(training){E.reinforce(c,reinforceChoice);selected=null;target=null;pickReady();closeOverlay();render();window.scrollTo(0,0);trainingEvent('refit');return}if(c.world){if(!L.resolveWeek(c,reinforceChoice))return;save();closeOverlay();worldScreen(true)}else{L.bootstrap(c);save();closeOverlay();worldScreen()}window.scrollTo(0,0)});
 if(training){$('record').hidden=true;$('tutorialExitOverlay')?.addEventListener('click',()=>stopTraining(false))}
 $('record').onclick=campaignScreen;$('restart')?.addEventListener('click',()=>startScreen(true));
}
$('fieldGuideBtn').onclick=()=>openFieldGuide();$('campaignBtn').onclick=campaignScreen;$('brand').onclick=campaignScreen;$('helpBtn').onclick=()=>{if(!busy)trainingMenu()};$('supplyBtn').onclick=()=>{if(!trainingAllowed('supply'))return;supplyView=!supplyView;render();trainingEvent('supply')};
function updateMapScale(){
 let b=c.battle,scroll=$('mapScroll'),mapWidth=E.width(b);
 let available=scroll.clientWidth||Math.max(300,innerWidth-28),fit=Math.min(available,Math.floor(innerHeight*.58*CW/CH));
 let min=mapWidth*(mapZoom===2?60:mapZoom===1?44:32);
 let px=mapZoom===-1?fit:Math.round(Math.max(min,fit*(mapZoom===2?1.8:mapZoom===1?1.35:1)));
 canvas.classList.remove('zoom');scroll.classList.toggle('zoomed',mapZoom>0);
 canvas.style.width=px+'px';canvas.style.maxWidth='none';canvas.style.minWidth=px+'px';
 scroll.classList.toggle('map-overflow',px>available||px*CH/CW>innerHeight*.64);
 $('zoomBtn').textContent=mapZoom===2?'−':'＋';$('zoomBtn').classList.toggle('active',mapZoom>0);
}
window.addEventListener('resize',()=>{if(c?.battle&&CW&&CH)updateMapScale()});
$('enemySpeed').onclick=()=>{enemyFast=!enemyFast;$('enemySpeed').textContent=enemyFast?'2×':'1×';$('enemySpeed').classList.toggle('active',enemyFast)};
$('zoomBtn').onclick=()=>{mapZoom=mapZoom===2?0:mapZoom+1;updateMapScale()};
$('fitBtn').onclick=()=>{mapZoom=-1;updateMapScale();$('mapScroll').scrollTo(0,0)};
$('soundBtn').onclick=()=>{sound=!sound;$('soundBtn').classList.toggle('active',sound);$('soundBtn').setAttribute('aria-pressed',String(sound));if(sound)playTone('move');toast(sound?'Sound on':'Sound off')};$('endTurn').onclick=endTurn;$('nextUnit').onclick=()=>{if(training)return;pickReady();render()};
document.addEventListener('keydown',e=>{if($('fieldGuide').open)return;if(e.key.toLowerCase()==='g'&&!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)){e.preventDefault();openFieldGuide();return}if(e.key==='Escape'&&!$('overlay').hidden&&overlayType!=='result'&&overlayType!=='start'&&overlayType!=='training-complete'){if($('closeOverlay'))$('closeOverlay').click();else closeOverlay();return}if(!$('overlay').hidden||!$('strategic').hidden||busy)return;if(e.key==='Enter'&&e.target.tagName!=='BUTTON'){e.preventDefault();endTurn()}if(e.key.toLowerCase()==='n'&&!training){pickReady();render()}});
let saved=load();c=saved||L.campaign(Date.now(),'normal');if(c.world&&c.phase!=='battle'&&c.phase!=='result'){worldScreen();if(!saved)startScreen()}else{if(c.phase==='battle')pickReady();render();if(!saved)startScreen();else if(c.phase!=='battle')resultScreen()}
