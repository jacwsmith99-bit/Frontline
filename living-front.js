/* Persistent theater, mission selection and weekly strategic resolution. */
(function(root){
'use strict';
const E=typeof module==='object'?require('./engine'):root.Frontline;
const COLS=24,SECTORS=['Northern','Upper Central','Lower Central','Southern'];
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),sum=a=>a.reduce((x,y)=>x+y,0),pick=(r,a)=>a[Math.floor(r()*a.length)];
const TYPES=Object.keys(E.TYPES),LABELS={plains:'Open countryside',forest:'Woodland',mountains:'Highlands',river:'River valley',coast:'Coastal strip',city:'Urban district',supply:'Supply hub'};
const ORDER=['infantry','armor','artillery','mech','recon','engineer','infantry','armor','infantry','mech','artillery','infantry','engineer','armor','recon','infantry','mech','artillery','infantry','armor'];
const DIRECTIVES={balanced:{name:'Balanced',odds:0,loss:1,description:'Normal chance of success and losses.'},aggressive:{name:'Aggressive',odds:9,loss:1.35,description:'Higher success chance, heavier friendly losses.'},cautious:{name:'Cautious',odds:-9,loss:.65,description:'Lower success chance, lighter friendly losses; uncertain opportunities may be declined.'}};
function regionAt(c,sector,col){return c.world.regions[sector*COLS+clamp(col,0,COLS-1)]}
function forces(c,sector,side=0){return (side===0?c.roster:c.enemyRoster).filter(u=>u.hp>0&&u.sector===sector)}
function strength(a){return sum(a.map(u=>u.hp))}
function worldProgress(c){return sum(c.world.sectors.map(s=>s.front))/(SECTORS.length*COLS)}
function syncFront(c){let p=worldProgress(c);c.front=Math.round(p<.5?E.MIN+(0-E.MIN)*p*2:E.MAX*(p-.5)*2)}
function supply(c,s,side=0){let sectors=c.world.sectors,neighbor=[sectors[s.id-1],sectors[s.id+1]].filter(Boolean);let gap=neighbor.length?Math.max(...neighbor.map(n=>side===0?s.front-n.front:n.front-s.front)):0;return gap>=5?'Strained':gap>=3?'Exposed':'Secure'}
function bootstrap(c,{fresh=false}={}){
 if(c.world)return c;
 let r=E.rng(c.seed^0x67b309a1),middle=fresh?12:Math.round(c.front<0?12+12*c.front/Math.abs(E.MIN):12+12*c.front/E.MAX);
 let sectors=SECTORS.map((name,id)=>({id,name:name+' Sector',front:clamp(middle+(fresh?Math.floor(r()*3)-1:0),1,23),momentum:0,recent:[],operation:null,last:null}));
 // Preserve each existing name, experience and strength; spread by type across sector armies.
 for(let side of [0,1]){
  let roster=side===0?c.roster:c.enemyRoster;
  let index=0;for(let type of TYPES)for(let u of roster.filter(x=>x.type===type))u.sector=index++%4;
  for(let sector of sectors){
   let n=forces({roster:c.roster,enemyRoster:c.enemyRoster},sector.id,side).length;
   while(n<16){let f=E.makeFormation(c,ORDER[(n+sector.id*3)%ORDER.length],side);f.sector=sector.id;f.hp=fresh?100:85;roster.push(f);n++}
  }
 }
 let geographySeed=(c.seed^0xbe321a1c)>>>0;
 let regions=sectors.flatMap(s=>Array.from({length:COLS},(_,col)=>{
  let river=10+Math.round(Math.sin(s.id*1.75)*2),terrain=col===river?'river':(s.id===0||s.id===3)&&r()<.30?'coast':r()<.19?'mountains':r()<.23?'forest':'plains';
  if(col===0||col===23||col%7===3)terrain='city';else if(col%6===2)terrain='supply';
  let base=E.NAMES[(col*7+s.id*11+Math.floor(geographySeed%32))%E.NAMES.length],suffix=col===0||col===23?' Capital District':terrain==='river'?' Crossing':terrain==='mountains'?' Pass':terrain==='coast'?' Coast':terrain==='supply'?' Depot':terrain==='forest'?' Woods':terrain==='city'?' City':col%2?' Plain':' Ridge';
  return {id:s.id*COLS+col,sector:s.id,col,name:s.id===0&&col===0?c.factions[0]+' Capital':s.id===0&&col===23?c.factions[1]+' Capital':base+suffix,terrain,geoSeed:(geographySeed+Math.imul(s.id*COLS+col+1,49297))>>>0,importance:col===0||col===23?5:terrain==='city'?4:terrain==='supply'?4:terrain==='river'?3:2};
 }));
 let seenNames=new Set;for(let region of regions){if(seenNames.has(region.name))region.name=SECTORS[region.sector]+' '+region.name;seenNames.add(region.name)}
 c.world={version:1,week:fresh?1:Math.max(1,c.history.length+1),sectors,regions,missions:[],manualCount:fresh?0:c.number,activeMission:null,report:null,ending:null,baseline:null,operations:0};
 c.operation=null;c.phase='planning';c.battle=null;syncFront(c);generate(c);return c;
}
function campaign(seed,diff){return bootstrap(E.campaign(seed,diff),{fresh:true})}
function kindChoices(region,defend){
 let key=region.terrain;
 if(defend)return {city:['Defense','Mobile defense','Defensive counterattack'],river:['Delay action','Bridgehead','Defense'],mountains:['Delay action','Fighting retreat','Rear guard'],coast:['Mobile defense','Convoy escort','Rear guard'],supply:['Defense','Relief operation','Convoy escort'],forest:['Defense','Fighting retreat','Counteroffensive'],plains:['Mobile defense','Defense','Defensive counterattack','Fighting retreat']}[key];
 return {city:['Urban siege','Offensive','Pincer offensive'],river:['Bridgehead','Breakthrough','Reconnaissance in force'],mountains:['Breakthrough','Supply raid','Offensive'],coast:['Convoy escort','Supply raid','Meeting engagement','Reconnaissance in force'],supply:['Supply raid','Relief operation','Offensive','Pincer offensive'],forest:['Reconnaissance in force','Meeting engagement','Counteroffensive','Offensive'],plains:['Offensive','Breakthrough','Meeting engagement','Pincer offensive','Counteroffensive','Reconnaissance in force']}[key];
}
function layout(region,kind,r){
 if(['Pocket breakout','Pocket reduction'].includes(kind))return 'Encircled pocket';
 if(kind==='Capital assault'||kind==='Urban siege'||region.terrain==='city')return 'Urban district';
 if(kind==='Bridgehead'||region.terrain==='river')return 'River crossing';
 if(region.terrain==='mountains')return 'Narrow corridor';
 if(region.terrain==='coast')return 'Coastline';
 return pick(r,E.MISSIONS[kind].shapes);
}
function generate(c){
 let w=c.world,old=w.missions||[],r=E.rng((c.seed^Math.imul(w.week,200713))>>>0);
 w.activeMission=null;w.report=null;w.baseline=null;w.missions=[];
 for(let s of w.sectors){
  if(s.front===COLS||s.front===0)continue;
  let previous=old.find(m=>m.sector===s.id&&m.status==='deferred');
  if(previous&&previous.front===s.front&&previous.deadline>=w.week){
   previous.status='available';previous.age=1;previous.urgency='Critical';previous.strained=supply(c,s)==='Strained';previous.odds=odds(c,previous,'balanced');w.missions.push(previous);continue;
  }
  let strained=supply(c,s),defend=r()<clamp(.40-s.momentum*.09+(strained==='Strained'?.25:0),.22,.75),col=clamp(s.front-(defend?1:0),0,COLS-1),region=regionAt(c,s.id,col);
  if(s.front>=COLS-1){defend=false;col=COLS-1;region=regionAt(c,s.id,col)}
  let choices=kindChoices(region,defend);
  if(strained==='Strained')choices=['Pocket breakout','Relief operation','Mobile defense'];
  if(s.last?.score>=1&&s.momentum>=2&&r()<.25)choices=['Pocket reduction','Pincer offensive','Breakthrough'];
  if(s.front>=COLS-1)choices=['Capital assault'];
  if(s.front===1){defend=true;choices=['Defense','Delay action','Mobile defense']}
  if(!forces(c,s.id).some(u=>u.type==='recon'))choices=choices.filter(k=>k!=='Reconnaissance in force');
  if(!forces(c,s.id).some(u=>u.type==='infantry'))choices=choices.filter(k=>k!=='Relief operation');
  let fresh=choices.filter(k=>!s.recent.slice(-2).includes(k));let kind=pick(r,fresh.length?fresh:choices.length?choices:['Offensive']);
  let spec=E.MISSIONS[kind],importance=clamp(region.importance+(strained!=='Secure'?1:0)+(s.front<=2||s.front>=22?2:0),1,5);
  if(!s.operation&&w.week>=4&&((w.week+s.id*2)%9===4)&&s.momentum>=0){s.operation={name:'Operation '+pick(r,['Iron Lantern','Silver Ridge','Amber Falcon','Stone Dawn','Copper Horizon','Winter Star']),index:0,total:3};w.operations++}
  let operation=s.operation?{...s.operation}:null;
  let size=kind==='Capital assault'?'Major':pick(r,operation?['Standard','Large','Large','Major']:importance>=4?['Small','Standard','Standard','Large']:['Skirmish','Small','Small','Standard','Large']);
  let avail=forces(c,s.id).length;if(avail<8&&['Major','Large'].includes(size))size='Small';
  if(kind==='Reconnaissance in force'&&avail<2)kind='Meeting engagement';
  let critical=spec.posture==='defensive'&&(importance>=4||strained!=='Secure'||r()<.60)||kind==='Capital assault';
  let urgency=critical?'Critical':spec.posture==='defensive'||r()<.55?'Time-sensitive':'Opportunity';
  let m={id:'w'+w.week+'s'+s.id,week:w.week,sector:s.id,regionId:region.id,front:s.front,place:region.name,terrain:region.terrain,geoSeed:region.geoSeed,kind,shape:layout(region,kind,r),size,importance,urgency,deadline:w.week+(urgency==='Time-sensitive'?1:0),status:'available',age:0,directive:'balanced',strained:strained==='Strained',seed:Math.floor(r()*4294967296),operation};
  m.odds=odds(c,m);w.missions.push(m);
 }
 // Guarantee a choice of urgent fronts and opportunities where geography permits.
 if(w.missions.length>1&&w.missions.every(m=>m.urgency==='Opportunity'))w.missions[0].urgency='Critical';
}
function committed(c,m,side){
 let available=forces(c,m.sector,side).sort((a,b)=>b.hp-a.hp||b.xp-a.xp),spec=E.MISSIONS[m.kind],n=E.SIZES[m.size][2],cap=E.SIZES[m.size][3],difficulty=c.difficulty==='hard'?1.15:c.difficulty==='easy'?.78:1;
 let count=side===0?Math.min(n,available.length):Math.min(cap,Math.max(2,Math.round(Math.min(n,forces(c,m.sector).length)*(spec.ratio||1)*difficulty)),available.length);
 let result=[];for(let t of ['infantry','armor','artillery','mech','recon','engineer']){let u=available.find(f=>f.type===t);if(u&&result.length<count)result.push(u)}
 for(let u of available)if(result.length<count&&!result.includes(u))result.push(u);return result;
}
function odds(c,m,directive=m.directive||'balanced'){
 let a=committed(c,m,0),b=committed(c,m,1),spec=E.MISSIONS[m.kind],sector=c.world.sectors[m.sector];
 let score=units=>sum(units.map(u=>u.hp*(1+.055*u.xp)*(m.terrain==='city'&&u.type==='engineer'?1.12:m.terrain==='plains'&&u.type==='armor'?1.10:1)));
 let friendly=score(a),enemy=score(b);
 if(!friendly)return 5;if(!enemy)return 95;
 let power= Math.log((friendly+80)/(enemy+80))*29;
 let posture=spec.posture==='defensive'?12:spec.mode==='recon'||spec.mode==='raid'?5:0;
 let bias=(c.difficulty==='easy'?6:c.difficulty==='hard'?-5:0)+clamp(sector.momentum,-3,3)*2+(m.strained?-8:0)+(supply(c,sector,1)==='Strained'?6:0);
 return Math.round(clamp(50+power+posture+bias+(DIRECTIVES[directive]?.odds||0),12,88));
}
function directive(c,id,value){let m=c.world?.missions.find(x=>x.id===id);if(c.phase!=='planning'||!m||m.status!=='available'||!DIRECTIVES[value])return false;m.directive=value;m.odds=odds(c,m);return true}
function launch(c,id){
 let w=c.world,m=w?.missions.find(x=>x.id===id);
 if(c.phase!=='planning'||!m||m.status!=='available'||w.activeMission)return false;
 w.baseline={support:c.support,enemySupport:c.enemySupport,reserves:c.reserves,enemyReserves:c.enemyReserves,front:c.front,fronts:w.sectors.map(s=>s.front)};
 m.status='commanded';w.activeMission=m.id;c.number=++w.manualCount;
 E.newBattle(c,{...m,week:w.week});return true;
}
function deltaFor(m,score,manual){
 let spec=E.MISSIONS[m.kind];if(!score)return 0;
 if(score>0&&spec.posture==='defensive')return spec.mode==='evac'?-1:0;
 if(score>0&&['recon','raid','relief'].includes(spec.mode))return 1;
 if(score<0&&m.urgency==='Opportunity')return 0;
 if(!manual)return score>0?1:-1;
 return score;
}
function applyTerritory(c,m,result,manual){
 let s=c.world.sectors[m.sector],before=s.front,score=result.score;
 s.front=clamp(s.front+deltaFor(m,score,manual),0,COLS);
 result.delta=s.front-before;s.momentum=clamp(s.momentum+(score>0?1:score<0?-1:0),-3,3);
 s.recent.push(m.kind);s.recent=s.recent.slice(-5);
 if(s.operation){if(score<0||s.operation.index+1>=s.operation.total)s.operation=null;else if(score>0)s.operation.index++}
 s.last={score,delta:result.delta,kind:m.kind,week:c.world.week};m.status='resolved';return result;
}
function auto(c,m){
 let r=E.rng((m.seed^Math.imul(c.world.week,2441)^0x77e91)>>>0),chance=odds(c,m),roll=r()*100;
 if(m.urgency==='Time-sensitive'&&!m.age&&m.deadline>c.world.week&&r()<.45){m.status='deferred';return {id:m.id,place:m.place,kind:m.kind,sector:m.sector,command:'deferred',score:null,delta:0,losses:[0,0],note:'Local commander awaits a better opening. Available next week.'}}
 if(m.urgency==='Opportunity'&&((m.directive==='cautious'&&chance<54)||(chance<42&&r()<.55))){m.status='expired';return {id:m.id,place:m.place,kind:m.kind,sector:m.sector,command:'expired',score:null,delta:0,losses:[0,0],note:'Opportunity passed; no battle or territorial loss.'}}
 let score=roll<chance?(roll<chance*.2?2:1):roll<chance+12?0:roll>94?-2:-1;
 let losses=[0,0],destroyed=[0,0],spec=E.MISSIONS[m.kind];
 for(let side of [0,1]){
  let team=committed(c,m,side),wins=side===0?score>0:score<0,loses=side===0?score<0:score>0;
  let risk=(wins?.13:loses?.26:.18)*(side===0?DIRECTIVES[m.directive]?.loss||1:1);
  if(spec.mode==='evac'||spec.mode==='convoy'||spec.mode==='recon')risk*=.70;
  for(let u of team){
   let damage=Math.round((risk*(.45+r()*1.25))*100);
   if(loses&&r()<.025)damage+=30;
   damage=Math.min(u.hp,Math.max(0,damage));u.hp-=damage;losses[side]+=damage;
   u.battles++;if(u.hp>0)u.xp=Math.min(5,u.xp+.18);else destroyed[side]++;
  }
 }
 c.stats[score>0?'won':score<0?'lost':'draw']++;c.stats.friendlyDamage+=losses[0];c.stats.enemyDamage+=losses[1];
 let result={id:m.id,number:'W'+c.world.week,week:c.world.week,sector:m.sector,place:m.place,kind:m.kind,size:m.size,shape:m.shape,score,delta:0,losses,destroyed,command:'auto',odds:chance,directive:m.directive,turns:0};
 applyTerritory(c,m,result,false);c.history.push(result);return result;
}
function recover(c,choice){
 for(let side of [0,1]){
  let roster=side===0?c.roster:c.enemyRoster,key=side===0?'reserves':'enemyReserves',focus=side===0?choice:'balanced';
  for(let u of roster.filter(u=>u.hp>0))u.hp=Math.min(100,u.hp+(focus==='repair'?22:focus==='replacements'?12:17));
  for(let s of c.world.sectors){
   if(s.front===0&&side===0||s.front===COLS&&side===1)continue;
   let available=forces(c,s.id,side),goal=focus==='replacements'?17:15;
   while(available.length<goal&&c[key]>=5){let type=[...TYPES].sort((a,b)=>available.filter(u=>u.type===a).length-available.filter(u=>u.type===b).length)[0];let u=E.makeFormation(c,type,side);u.sector=s.id;u.hp=focus==='replacements'?90:78;roster.push(u);available.push(u);c[key]-=5}
   // A depleted sector may receive emergency militia; the larger war can still be lost.
   while(available.length<4){let u=E.makeFormation(c,'infantry',side);u.sector=s.id;u.hp=50;roster.push(u);available.push(u)}
  }
 }
}
function resolveWeek(c,choice='balanced'){
 let w=c.world;if(!w||!['planning','result'].includes(c.phase))return false;
 let active=w.missions.find(m=>m.id===w.activeMission),base=w.baseline||{support:c.support,enemySupport:c.enemySupport,reserves:c.reserves,enemyReserves:c.enemyReserves,front:c.front,fronts:w.sectors.map(s=>s.front)};
 if(active&&(!c.result||c.result.strategicMission!==active.id))return false;
 let results=[],manual=null;
 if(active){
  manual=c.result;applyTerritory(c,active,manual,true);manual.command='manual';let index=c.history.findIndex(x=>x.strategicMission===active.id);if(index>=0)c.history[index]=manual;results.push(manual);
 }
 // Tactical engine uses its original economy for standalone games. Weekly economics replace it here.
 c.support=base.support;c.enemySupport=base.enemySupport;c.reserves=base.reserves;c.enemyReserves=base.enemyReserves;
 for(let m of w.missions)if(m.id!==w.activeMission&&m.status==='available')results.push(auto(c,m));
 let completed=results.filter(x=>x.score!==null),loss=[sum(completed.map(x=>x.losses[0])),sum(completed.map(x=>x.losses[1]))];
 let changes=completed.map(x=>x.command==='manual'?x.score*2.4:x.score*.85),net=sum(changes);
 let cost0=Math.floor(loss[0]/270),cost1=Math.floor(loss[1]/270),territory=sum(completed.map(x=>x.delta));
 c.support=clamp(Math.round(base.support+net-cost0+1),0,100);c.enemySupport=clamp(Math.round(base.enemySupport-net-cost1+1),0,100);
 c.reserves=clamp(base.reserves+7+(manual?.bonus||0)*3-Math.floor(loss[0]/180),0,100);c.enemyReserves=clamp(base.enemyReserves+7-Math.floor(loss[1]/180),0,100);
 recover(c,choice);syncFront(c);
 let home=w.sectors.filter(s=>s.front===0).length,enemy=w.sectors.filter(s=>s.front===COLS).length;
 w.ending=(enemy>=3||c.enemySupport<=0)?'won':(home>=3||c.support<=0)?'lost':null;
 w.report={week:w.week,results,losses:loss,territory,frontsBefore:base.fronts,frontsAfter:w.sectors.map(s=>s.front),supportDelta:c.support-base.support,enemySupportDelta:c.enemySupport-base.enemySupport,reserveDelta:c.reserves-base.reserves,manual:active?.id||null,ending:w.ending};
 c.phase='week-report';w.activeMission=null;w.baseline=null;return true;
}
function nextWeek(c){if(c.phase!=='week-report')return false;let w=c.world;if(w.ending){c.phase=w.ending;return true}w.week++;c.battle=null;c.phase='planning';generate(c);return true}
const api={COLS,SECTORS,LABELS,DIRECTIVES,campaign,bootstrap,regionAt,forces,strength,worldProgress,supply,odds,directive,launch,resolveWeek,nextWeek,committed};
if(typeof module==='object')module.exports=api;else root.LivingFront=api;
})(typeof window==='object'?window:globalThis);
