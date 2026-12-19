/* Campaign map renderer: permanent provinces, clickable orders, weekly report. */
(function(root){
'use strict';
const W=1080,H=530,LEFT=40,TOP=66,CW=1000/24,RH=107;
const colors={plain:'#9baf92',friendly:'#668fa6',enemy:'#b18a78',sea:'#526d7a',line:'#e9dab2'};
function h(s){return String(s??'').replace(/[&<>"']/g,a=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[a]))}
const scoreNames={2:'Decisive victory',1:'Minor victory',0:'Stalemate','-1':'Minor defeat','-2':'Decisive defeat'};
function point(c,row,col){
 let xx=LEFT+col*CW,yy=TOP+row*RH;
 if(col>0&&col<24)xx+=Math.sin((c.seed%101)+row*1.43+col*1.25)*9;
 if(row>0&&row<4)yy+=Math.sin((c.seed%79)+col*.55+row*1.4)*13;
 return [xx,yy];
}
function center(c,region){let verts=[point(c,region.sector,region.col),point(c,region.sector,region.col+1),point(c,region.sector+1,region.col+1),point(c,region.sector+1,region.col)];return [verts.reduce((a,p)=>a+p[0],0)/4,verts.reduce((a,p)=>a+p[1],0)/4]}
function draw(c,canvas,fronts=c.world.sectors.map(s=>s.front)){
 let dpr=Math.min(devicePixelRatio||1,2),ctx=canvas.getContext('2d');canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);
 let path=(points,fill,stroke,width=1)=>{ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));if(fill){ctx.closePath();ctx.fillStyle=fill;ctx.fill()}if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}};
 let label=(text,x,y,fill='#e9e7d8',font='600 13px system-ui',align='center')=>{ctx.fillStyle=fill;ctx.font=font;ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(text,x,y)};
 ctx.fillStyle='#334a4d';ctx.fillRect(0,0,W,H);
 // A cartographic field, with geometric province boundaries and regional topography.
 ctx.fillStyle='#2c3b37';ctx.fillRect(0,0,W,53);
 label(c.factions[0].toUpperCase(),LEFT,27,'#b9d6e6','800 17px system-ui','left');
 label(c.factions[1].toUpperCase(),W-LEFT,27,'#e4b3a3','800 17px system-ui','right');
 for(let region of c.world.regions){
  let s=region.sector,col=region.col,p=[point(c,s,col),point(c,s,col+1),point(c,s+1,col+1),point(c,s+1,col)];
  path(p,col+.5<fronts[s]?colors.friendly:colors.enemy,'#34484080',1.1);
  let [x,y]=center(c,region);ctx.save();ctx.globalAlpha=.36;
  if(region.terrain==='forest'){for(let k=0;k<3;k++){let xx=x+(k-1)*10,yy=y+7*(k%2);path([[xx,yy-9],[xx-5,yy+5],[xx+5,yy+5]],'#284c43',null)}}
  if(region.terrain==='mountains'){path([[x-15,y+9],[x-4,y-14],[x+7,y+9],[x+15,y-4],[x+23,y+9]],null,'#4d5345',2)}
  if(region.terrain==='coast'){for(let k=0;k<2;k++)path([[x-14,y+k*8],[x-6,y+k*8-3],[x+3,y+k*8],[x+13,y+k*8-3]],null,'#31566a',2)}
  ctx.restore();
  if(region.terrain==='city'||region.terrain==='supply'){ctx.fillStyle='#283a38';ctx.fillRect(x-4,y-4,8,8);ctx.strokeStyle='#e1d9bf';ctx.lineWidth=1.4;ctx.strokeRect(x-4,y-4,8,8);if(region.terrain==='supply')label('+',x,y,'#eee5c8','800 9px system-ui')}
 }
 // Stable road and river courses connecting districts.
 ctx.save();ctx.setLineDash([5,6]);for(let row=0;row<4;row++)path(Array.from({length:24},(_,col)=>center(c,{sector:row,col})),null,'#ede1bd65',1.4);ctx.restore();
 let rivers=c.world.regions.filter(r=>r.terrain==='river').map(r=>center(c,r));if(rivers.length>=2){path([[rivers[0][0],TOP],...rivers,[rivers.at(-1)[0],TOP+4*RH]],null,'#416e88',7);path([[rivers[0][0],TOP],...rivers,[rivers.at(-1)[0],TOP+4*RH]],null,'#a8c8cf',2)}
 for(let s=0;s<4;s++){
  let front=fronts[s],lo=Math.floor(front),fraction=front-lo,a=point(c,s,lo),b=point(c,s,Math.min(24,lo+1)),d=point(c,s+1,lo),e=point(c,s+1,Math.min(24,lo+1));
  let top=[a[0]+(b[0]-a[0])*fraction,a[1]+(b[1]-a[1])*fraction],bottom=[d[0]+(e[0]-d[0])*fraction,d[1]+(e[1]-d[1])*fraction];
  path([top,bottom],null,'#25352f',8);path([top,bottom],null,colors.line,4);
  if(s<3){let n=fronts[s+1],x1=point(c,s+1,Math.floor(n)),x2=point(c,s+1,Math.min(24,Math.ceil(n))),p=[x1[0]+(x2[0]-x1[0])*(n-Math.floor(n)),x1[1]+(x2[1]-x1[1])*(n-Math.floor(n))];path([bottom,p],null,'#25352f',8);path([bottom,p],null,colors.line,4)}
  let y=TOP+s*RH+15;
  ctx.fillStyle='#263b3bd9';ctx.fillRect(LEFT+7,y,Math.min(190,Math.max(110,front*CW-15)),23);
  label(c.world.sectors[s].name.toUpperCase(),LEFT+15,y+11,'#f4efdb','700 12px system-ui','left');
 }
 let marked=c.world.missions.map(m=>m.regionId);for(let region of c.world.regions.filter(r=>(r.col===0||r.col===23||r.terrain==='city'||r.terrain==='supply')&&!marked.includes(r.id))){
  let [x,y]=center(c,region);let text=region.col===0||region.col===23?(region.col===0?'HOME':'ENEMY')+' CAPITAL':region.name.split(' ')[0];label(text,x,y+15,'#263b36','700 10px system-ui');
 }
 return {width:W,height:H};
}
function mapHTML(){return '<div class="lf-map-scroll"><div class="lf-map-stage"><canvas id="worldMap" aria-label="Strategic map showing 96 regions, sector frontlines and mission markers"></canvas><div id="missionPins" aria-label="Map missions"></div></div></div><div class="lf-map-legend"><span><i class="lf-swatch friendly"></i> Friendly territory</span><span><i class="lf-swatch hostile"></i> Enemy territory</span><span><i class="lf-swatch front"></i> Frontline</span><span>▣ City / depot</span></div>'}
function status(c,L){
 return '<div class="lf-war-status"><div><span>Friendly territory</span><strong>'+Math.round(L.worldProgress(c)*100)+'%</strong><div class="lf-bar"><i style="width:'+L.worldProgress(c)*100+'%"></i></div></div><div><span>Your war support</span><strong>'+c.support+'%</strong><div class="lf-bar"><i style="width:'+c.support+'%"></i></div></div><div><span>Enemy war support</span><strong>'+c.enemySupport+'%</strong><div class="lf-bar enemy"><i style="width:'+c.enemySupport+'%"></i></div></div><div><span>Reserves</span><strong>'+c.reserves+'</strong><div class="lf-bar gold"><i style="width:'+c.reserves+'%"></i></div></div></div>';
}
function missionIcon(m){return m.urgency==='Critical'?'!':m.urgency==='Time-sensitive'?'◷':'◆'}
function missionList(c,L,selected,canCommand){
 return c.world.missions.map(m=>{let active=m.id===selected,odds=L.odds(c,m),s=c.world.sectors[m.sector];return '<button class="lf-mission '+(active?'chosen':'')+'" data-mission="'+h(m.id)+'" aria-pressed="'+active+'"><span class="lf-mission-icon '+m.urgency.toLowerCase().replace(' ','-')+'">'+missionIcon(m)+'</span><span class="lf-mission-copy"><strong>'+h(m.kind)+'</strong><span>'+h(m.place)+' · '+h(m.size)+'</span><small>'+h(s.name)+' · '+h(m.urgency)+'</small></span><span class="lf-odds '+(odds>=65?'good':odds<=40?'danger':'')+'"><b>'+odds+'%</b><small>AI odds</small></span></button>'}).join('');
}
function detail(c,L,m,canCommand){
 if(!m)return '<div class="lf-detail-empty">Select a mission marker or order to inspect its briefing.</div>';
 let s=c.world.sectors[m.sector],a=L.committed(c,m,0),b=L.committed(c,m,1),odds=L.odds(c,m),terrain=L.LABELS[m.terrain];
 return '<div class="lf-detail-heading"><span class="eyebrow">'+h(s.name)+' · '+h(m.urgency)+'</span><h2>'+h(m.kind)+'</h2><p>'+h(m.place)+'</p></div>'+(m.operation?'<div class="lf-operation">'+h(m.operation.name)+' · Phase '+(m.operation.index+1)+' / '+m.operation.total+'</div>':'')+'<div class="lf-detail-grid"><div><span>Battlefield</span><strong>'+h(m.size)+'</strong><small>'+h(m.shape)+' · '+h(terrain)+'</small></div><div><span>Estimated forces</span><strong>'+a.length+' vs '+b.length+'</strong><small>Friendly / enemy</small></div><div><span>Strategic importance</span><strong>'+m.importance+' / 5</strong><small>Local supply: '+h(L.supply(c,s))+'</small></div><div><span>Deadline</span><strong>Week '+m.deadline+'</strong><small>'+ (m.urgency==='Critical'?'Resolves this week':m.urgency==='Opportunity'?'May pass if not pursued':'May carry over')+'</small></div></div><h3>Delegated command</h3><div class="lf-odds-row"><span>Estimated AI victory</span><strong>'+odds+'%</strong></div><div class="lf-bar odds"><i style="width:'+odds+'%"></i></div><div class="lf-directives">'+Object.entries(L.DIRECTIVES).map(([k,v])=>'<button class="choice '+(m.directive===k?'chosen':'')+'" data-directive="'+k+'" '+(!canCommand?'disabled':'')+'>'+h(v.name)+'</button>').join('')+'</div><p class="muted">'+h(L.DIRECTIVES[m.directive].description)+'</p><button class="primary lf-command" id="takeCommand" '+(!canCommand?'disabled':'')+'>'+(m.status==='commanded'?'You are commanding this battle':canCommand?'Take command':'Week already committed')+'</button><p class="muted">One personal engagement per week. Other armies resolve when you finish.</p>';
}
function sectorCards(c,L){return c.world.sectors.map(s=>{let own=L.forces(c,s.id),enemy=L.forces(c,s.id,1),momentum=s.momentum>0?'Advancing':s.momentum<0?'Under pressure':'Stable',status=L.supply(c,s);return '<div class="lf-sector"><div><b>'+h(s.name)+'</b><span class="'+(status==='Strained'?'danger':s.momentum>0?'good':'muted')+'">'+h(status==='Secure'?momentum:status+' supply')+'</span></div><div class="lf-sector-bar"><i style="width:'+s.front/24*100+'%"></i></div><div class="lf-sector-meta"><span>'+s.front+' / 24 regions</span><span>'+own.length+' vs '+enemy.length+' formations</span></div></div>'}).join('')}
function history(c){let list=c.history.slice(-30).reverse();return '<div class="lf-history">'+(list.length?list.map(r=>'<div class="history-row"><span>'+h(r.place)+'<small>'+(r.week?'Week '+r.week+' · ':'Battle '+r.number+' · ')+h(r.kind)+' · '+(r.command==='auto'?'Delegated':'Personal')+'</small></span><b class="'+(r.score>0?'good':r.score<0?'danger':'')+'">'+h(scoreNames[r.score])+'</b></div>').join(''):'<p class="muted">No engagements completed yet.</p>')+'</div>'}
function reportHTML(c,L){
 let r=c.world.report,completed=r.results.filter(x=>x.score!==null),won=completed.filter(x=>x.score>0).length,lost=completed.filter(x=>x.score<0).length;
 return '<div class="lf-report"><div class="lf-report-heading"><div><span class="eyebrow">WEEK '+r.week+' · WAR REPORT</span><h1>'+(r.ending==='won'?'War won':r.ending==='lost'?'War lost':won>lost?'Frontline gains':lost>won?'Setbacks across the front':'Mixed results')+'</h1><p>'+won+' victories · '+lost+' defeats · '+(completed.length-won-lost)+' stalemates</p></div><button class="primary" id="advanceWeek">'+(r.ending?'View final theater':'Begin week '+(r.week+1))+'</button></div><div class="lf-report-stats"><div><small>Territory change</small><strong class="'+(r.territory>0?'good':r.territory<0?'danger':'')+'">'+(r.territory>0?'+':'')+r.territory+'</strong><small>Regions</small></div><div><small>Your war support</small><strong>'+(r.supportDelta>0?'+':'')+r.supportDelta+'%</strong></div><div><small>Friendly strength lost</small><strong>'+r.losses[0]+'</strong></div><div><small>Enemy strength lost</small><strong>'+r.losses[1]+'</strong></div></div><div class="lf-report-list">'+r.results.map(m=>'<div class="lf-report-row"><div class="lf-result-icon '+(m.score>0?'good':m.score<0?'danger':'muted')+'">'+(m.score>0?'✓':m.score<0?'×':'–')+'</div><div><strong>'+h(m.kind)+' · '+h(m.place)+'</strong><small>'+h(c.world.sectors[m.sector].name)+' · '+(m.command==='manual'?'Personally commanded':m.command==='auto'?'Auto-resolved':m.command==='deferred'?'Carried over':'Opportunity passed')+(m.command==='auto'?' · '+h(L.DIRECTIVES[m.directive]?.name||'Balanced'):'')+'</small><p>'+h(m.note||(m.delta>0?'Advanced '+m.delta+' region'+(m.delta===1?'':'s'):m.delta<0?'Lost '+Math.abs(m.delta)+' region'+(m.delta===-1?'':'s'):'Frontline unchanged')+' · Strength lost '+m.losses[0]+' / '+m.losses[1])+'</p></div><b class="'+(m.score>0?'good':m.score<0?'danger':'muted')+'">'+h(m.score===null?m.command==='deferred'?'Deferred':'Expired':scoreNames[m.score])+'</b></div>').join('')+'</div></div>';
}
function render(c,L,container,selected,handlers){
 let phase=c.phase,planning=phase==='planning',report=phase==='week-report',terminal=phase==='won'||phase==='lost',canCommand=planning;
 let w=c.world,m=w.missions.find(x=>x.id===selected)||w.missions[0];
 selected=m?.id||null;
 container.innerHTML='<div class="lf-header"><div><span class="eyebrow">'+h(c.theater)+' · LIVING FRONT</span><h1>'+(report?'War report':terminal?(phase==='won'?'Campaign won':'Campaign lost'):'Campaign map')+'</h1><p>'+h(c.factions[0])+' <span>vs.</span> '+h(c.factions[1])+' · Week '+w.week+'</p></div><div class="lf-header-actions"><button class="ghost" id="strategicGuide">Guide</button><button class="ghost" id="strategicRoster">Army & record</button>'+(!planning&&!report&&!terminal?'<button class="primary" id="returnTactical">'+(phase==='result'?'Return to battle report':'Return to battle')+'</button>':'')+'</div></div>'+status(c,L)+'<div class="lf-layout"><section class="lf-map-panel"><div class="lf-panel-heading"><span class="eyebrow">THEATER OF WAR</span><span class="muted">'+(planning?w.missions.length+' available engagements':report?'End of week '+w.week:'Frontline overview')+'</span></div>'+mapHTML()+'<div class="lf-sectors">'+sectorCards(c,L)+'</div></section><aside class="lf-side">'+(report?reportHTML(c,L):terminal?'<div class="lf-terminal"><h2>'+(phase==='won'?'Victory':'Defeat')+'</h2><p>'+(phase==='won'?'Your forces overcame the opposing war effort.':'Your army can no longer sustain the war.')+'</p><button class="primary" id="strategicNew">New campaign</button></div>':'<section class="lf-missions-panel"><div class="lf-panel-heading"><h2>Available missions</h2><span class="muted">Week '+w.week+'</span></div><div class="lf-missions">'+missionList(c,L,selected,canCommand)+'</div></section><section class="lf-detail">'+detail(c,L,m,canCommand)+'</section>')+'</aside></div>'+(planning?'<div class="lf-footer"><span class="muted">The war advances only when this week is resolved.</span><button class="ghost" id="delegateWeek">Delegate entire week</button><button class="ghost" id="strategicNew">New campaign</button></div>':'');
 const map=container.querySelector('#worldMap'),pins=container.querySelector('#missionPins');draw(c,map);
 if(!report&&!terminal){for(let order of w.missions){let [x,y]=center(c,w.regions[order.regionId]);let btn=document.createElement('button');btn.className='lf-pin '+(order.id===selected?'selected ':'')+order.urgency.toLowerCase().replace(' ','-');btn.style.left=(x/W*100)+'%';btn.style.top=(y/H*100)+'%';btn.textContent=missionIcon(order);btn.dataset.mission=order.id;btn.title=order.kind+' · '+order.place;btn.setAttribute('aria-label','Select '+order.kind+' at '+order.place);pins.append(btn)}}
 if(report&&handlers.animate){let start=performance.now(),before=w.report.frontsBefore,after=w.report.frontsAfter;function frame(t){if(!map.isConnected)return;let p=Math.min(1,(t-start)/650),ease=1-(1-p)**3;draw(c,map,before.map((v,i)=>v+(after[i]-v)*ease));if(p<1)requestAnimationFrame(frame)}requestAnimationFrame(frame)}
 container.querySelectorAll('[data-mission]').forEach(b=>b.onclick=()=>handlers.select(b.dataset.mission));
 container.querySelectorAll('[data-directive]').forEach(b=>b.onclick=()=>handlers.directive(m.id,b.dataset.directive));
 for(let [id,fn] of Object.entries({takeCommand:()=>handlers.launch(m.id),returnTactical:handlers.return,strategicGuide:handlers.guide,strategicRoster:handlers.roster,strategicNew:handlers.newCampaign,delegateWeek:handlers.delegate,advanceWeek:handlers.advance}))container.querySelector('#'+id)?.addEventListener('click',fn);
 return selected;
}
root.LivingFrontUI={render,history,scoreNames};
})(window);
