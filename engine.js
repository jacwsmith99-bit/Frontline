(function(root){
'use strict';
const W=11,H=9,MAX=32,MIN=-14;
const TYPES={
 infantry:{name:'Infantry',atk:6,def:7,move:3,range:1},
 armor:{name:'Armor',atk:9,def:6,move:4,range:1},
 mech:{name:'Mechanized',atk:7,def:6,move:4,range:1},
 artillery:{name:'Artillery',atk:7,def:3,move:2,range:3},
 recon:{name:'Recon',atk:4,def:4,move:5,range:1},
 engineer:{name:'Engineers',atk:5,def:6,move:3,range:1}
};
const TERRAIN={plain:{name:'Open ground',cost:1,def:1},forest:{name:'Forest',cost:2,def:1.28},hill:{name:'High ground',cost:2,def:1.2},town:{name:'Town',cost:1,def:1.40},river:{name:'River',cost:3,def:.82},mountain:{name:'Mountains',cost:3,def:1.43},road:{name:'Road',cost:1,def:.97}};
const NAMES=['Alden','Westbridge','Bracken','Havenport','Vesper','Dunmoor','Karsvik','Eastmere','Rookhaven','Norwick','Iver','Fallow','Ashford','Grenton','Linden','Eldermere','Halden','Marrow','Vorden','Briar','Redwick','Stonemere','Kestrel','Frostholm','Orlen','Grayfen','Ravenna','Norr','Vale','Blackwater','Sable','Oakhurst'];
const FACTIONS=[['Aster Republic','Veyran State'],['Northmere Union','Darsen Federation'],['Orlan Republic','Kestovan Dominion'],['Valen Commonwealth','Dravik Republic']];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const width=b=>b?.width||W,height=b=>b?.height||H;
const id=(x,y,b)=>y*width(b)+x;
const pos=(i,b)=>({x:i%width(b),y:Math.floor(i/width(b))});
const playable=(b,i)=>i>=0&&i<b.tiles.length&&!b.tiles[i].blocked;
function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function random(c){c.random=(c.random+0x6D2B79F5)>>>0;let t=Math.imul(c.random^c.random>>>15,1|c.random);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}
const pick=(r,a)=>a[Math.floor(r()*a.length)];
function neighbors(i,board){let {x,y}=pos(i,board);return [[x-1,y],[x+1,y],[x+(y%2?0:-1),y-1],[x+(y%2?1:0),y-1],[x+(y%2?0:-1),y+1],[x+(y%2?1:0),y+1]].filter(([a,b])=>a>=0&&a<width(board)&&b>=0&&b<height(board)).map(([a,b])=>id(a,b,board)).filter(i=>!board||playable(board,i))}
function distance(a,b,board){let A=pos(a,board),B=pos(b,board);let q=A.x-(A.y-(A.y&1))/2,Q=B.x-(B.y-(B.y&1))/2;return (Math.abs(q-Q)+Math.abs(A.y-B.y)+Math.abs(q+A.y-Q-B.y))/2}
const living=(b,side)=>b.units.filter(u=>u.hp>0&&(side===undefined||u.side===side));
const at=(b,i)=>b.units.find(u=>u.hp>0&&u.tile===i);
const ordinal=n=>n+(['th','st','nd','rd'][n%100>10&&n%100<14?0:n%10>3?0:n%10]||'th');
function makeFormation(c,type,side=0){let index=++c.serial;return {id:'f'+index,type,side,name:ordinal(index)+' '+TYPES[type].name,hp:100,xp:0,battles:0,kills:0}}
function campaign(seed=Date.now(),difficulty='normal'){
 let r=rng(seed), factions=pick(r,FACTIONS);
 let c={version:1,dynamic:true,seed:seed>>>0,random:seed>>>0,difficulty,factions,number:1,front:0,support:100,enemySupport:100,reserves:80,enemyReserves:80,history:[],roster:[],enemyRoster:[],serial:0,phase:'battle',stats:{won:0,lost:0,draw:0,enemyDamage:0,friendlyDamage:0},theater:pick(r,['Northern Corridor','Western Marches','Central Highlands','Eastern Lowlands'])};
 let order=['infantry','infantry','armor','artillery','mech','recon','engineer','infantry','armor','infantry','mech','artillery','infantry','armor','mech','artillery','infantry','engineer','recon','infantry','armor','mech','infantry','artillery'];
 for(let t of order)c.roster.push(makeFormation(c,t,0));
 for(let t of order)c.enemyRoster.push(makeFormation(c,t,1));
 newBattle(c);return c;
}
function location(c,front=c.front){let r=rng((c.seed+Math.imul(front+80,97129))>>>0);return pick(r,NAMES)+(front===MAX?' Capital':pick(r,['',' Ridge',' Crossing',' District',' Valley',' Heights',' Plain','','']))}
// Dynamic Warfare: scenario profiles define objectives, geography and deployment together.
const SIZES={
 Skirmish:[7,7,4,6,7],Small:[10,10,6,10,9],Standard:[14,12,9,14,12],Large:[20,16,14,21,16],Major:[28,20,20,26,21]
};
const SHAPES=['Open field','Narrow corridor','Wide frontline','Salient','Coastline','Encircled pocket','River crossing','Urban district'];
const MISSIONS={
 'Offensive':{mode:'capture',shapes:['Open field','Coastline','Salient'],posture:'attack'},
 'Defense':{mode:'hold',shapes:['Wide frontline','Salient','Urban district'],posture:'defensive',ratio:1.45},
 'Breakthrough':{mode:'capture',shapes:['Narrow corridor','Open field'],posture:'attack',ratio:.75},
 'Counteroffensive':{mode:'counter',shapes:['Wide frontline','Open field'],posture:'attack'},
 'Meeting engagement':{mode:'capture',shapes:['Open field','Wide frontline','Coastline'],posture:'attack',neutral:true},
 'Fighting retreat':{mode:'evac',shapes:['Narrow corridor','Coastline','Salient'],posture:'defensive',ratio:1.35},
 'Relief operation':{mode:'relief',shapes:['Salient','Wide frontline'],posture:'attack'},
 'Pincer offensive':{mode:'capture',shapes:['Wide frontline','Salient'],posture:'attack',deploy:'pincer',ratio:.9},
 'Pocket breakout':{mode:'evac',shapes:['Encircled pocket'],posture:'defensive',deploy:'pocket',ratio:1.5},
 'Pocket reduction':{mode:'reduce',shapes:['Encircled pocket'],posture:'attack',deploy:'ring',ratio:.65},
 'Bridgehead':{mode:'bridge',shapes:['River crossing'],posture:'attack'},
 'Delay action':{mode:'hold',shapes:['Narrow corridor','River crossing','Salient'],posture:'defensive',ratio:1.5},
 'Convoy escort':{mode:'convoy',shapes:['Narrow corridor','Coastline','Open field'],posture:'defensive',ratio:.85},
 'Supply raid':{mode:'raid',shapes:['Open field','Coastline'],posture:'attack',ratio:.8},
 'Urban siege':{mode:'capture',shapes:['Urban district'],posture:'attack',ratio:.95},
 'Mobile defense':{mode:'hold',shapes:['Wide frontline','Urban district'],posture:'defensive',deploy:'spread',ratio:1.25},
 'Reconnaissance in force':{mode:'recon',shapes:['Open field','Coastline','Wide frontline'],posture:'attack',ratio:.65},
 'Rear guard':{mode:'convoy',shapes:['Narrow corridor','Salient'],posture:'defensive',ratio:1.15},
 'Defensive counterattack':{mode:'counter',shapes:['Salient','Wide frontline'],posture:'attack',ratio:1.1},
 'Capital assault':{mode:'capture',shapes:['Urban district'],posture:'attack',ratio:1.05}
};
const CONDITIONS={
 'Heavy rain':'Off-road movement costs one extra point (engineers exempt).',
 'Winter':'All formations have one fewer movement point.',
 'Fog':'Enemy counters beyond friendly observation range are concealed; recon sees farther.',
 'Night operation':'All attacks are 12% weaker.',
 'Prepared defenses':'Enemy formations begin entrenched.',
 'Supply shortage':'Several western supply depots are unavailable.',
 'Exhausted army':'Deployed friendly formations begin at reduced strength.',
 'Surprise offensive':'The first enemy response is delayed by one turn.',
 'Incoming reinforcements':'A reserve wave arrives on the turn shown below.',
 'Damaged infrastructure':'Some road hexes are replaced by rough terrain.',
 'Experienced defenders':'Enemy formations begin with additional experience.',
 'Time pressure':'The mission turn limit is shortened.'
};
function weighted(r,items,weight){let total=items.reduce((n,x)=>n+weight(x),0),roll=r()*total;for(let x of items){roll-=weight(x);if(roll<0)return x}return items.at(-1)}
function director(c,r){
 let last=c.history.at(-1),recent=c.history.slice(-4);
 if(!c.operation&&c.number>=5&&c.number%9===5&&c.front>MIN+4&&c.front<MAX-2&&last?.score>=0){
  c.operation={name:'Operation '+pick(r,['Iron Lantern','Northern Dawn','Silver Spear','Stone Falcon','Amber Shield','Copper Horizon']),index:0,missions:pick(r,[['Bridgehead','Breakthrough','Defensive counterattack','Urban siege'],['Reconnaissance in force','Pincer offensive','Pocket reduction','Offensive'],['Meeting engagement','Mobile defense','Relief operation','Breakthrough']])};
 }
 let kind=c.operation?.missions[c.operation.index];
 if(c.front>=MAX-1)kind='Capital assault';
 else if(c.front<=MIN+2)kind=pick(r,['Defense','Mobile defense','Delay action','Pocket breakout']);
 if(!kind){
  let keys=Object.keys(MISSIONS).filter(k=>k!=='Capital assault'&&(c.number>1||['Offensive','Meeting engagement','Reconnaissance in force','Defense','Breakthrough','Bridgehead'].includes(k)));
  if(!c.roster.some(u=>u.hp>0&&u.type==='recon'))keys=keys.filter(k=>k!=='Reconnaissance in force');
  kind=weighted(r,keys,k=>{
   let p=MISSIONS[k],n=recent.filter(x=>x.kind===k).length;
   let bias=last?.score<0?(p.posture==='defensive'?3.4:0.65):last?.score>0?(p.posture==='attack'?1.8:1):1;
   if(c.support<40&&p.posture==='defensive')bias*=1.5;
   return bias/(1+n*5)*(last?.kind===k ? 0.1 : 1);
  });
 }
 if(kind==='Reconnaissance in force'&&!c.roster.some(u=>u.hp>0&&u.type==='recon'))kind='Meeting engagement';
 let spec=MISSIONS[kind],shape=weighted(r,spec.shapes,x=>1/(1+recent.filter(h=>h.shape===x).length*4));
 let sizes=Object.keys(SIZES).filter(x=>c.number>=3||!['Major','Large'].includes(x));
 if(['Pincer offensive','Pocket breakout','Pocket reduction','Urban siege','Mobile defense','Relief operation'].includes(kind))sizes=sizes.filter(x=>!['Skirmish'].includes(x));
 if(kind==='Capital assault')sizes=['Major'];
 let size=weighted(r,sizes,x=>({Skirmish:22,Small:31,Standard:32,Large:12,Major:3}[x])/(1+recent.filter(h=>h.size===x).length*.55)*(c.operation&&['Large','Major'].includes(x)?3:1));
 if(c.number<=2&&size==='Major')size='Standard';
 if(kind!=='Capital assault'&&c.roster.filter(u=>u.hp>0).length<8&&['Major','Large'].includes(size))size='Small';
 return {kind,spec,shape,size};
}
function boardPath(b,start,goal){
 let queue=[start],prev=new Map([[start,-1]]);
 for(let k=0;k<queue.length;k++){let i=queue[k];if(i===goal){let p=[];while(i>=0){p.push(i);i=prev.get(i)}return p.reverse()}for(let n of neighbors(i,b))if(!prev.has(n)){prev.set(n,i);queue.push(n)}}
 return [];
}
function newBattle(c,config=null){
 let r=rng(config?.seed??((c.seed+Math.imul(c.number,6151)+Math.imul(c.front+50,761))>>>0));
 let geo=config?rng(config.geoSeed):r;
 let d=config?{kind:config.kind,spec:MISSIONS[config.kind],shape:config.shape,size:config.size}:director(c,r);
 const {kind,spec,shape,size}=d;
 const friendlyRoster=config?c.roster.filter(u=>u.sector===config.sector):c.roster,enemyRoster=config?c.enemyRoster.filter(u=>u.sector===config.sector):c.enemyRoster;
 const [ww,hh,nominal,large,baseLimit]=SIZES[size];let w=shape==='Wide frontline'?hh:ww,h=shape==='Wide frontline'?ww:hh;
 // Long corridors are elongated; their impassable margins remain visible on the board.
 if(shape==='Narrow corridor'){w=ww+2;h=Math.max(6,hh-2)}
 let b={width:w,height:h,number:c.number,place:config?.place||location(c),kind,shape,size,strategicMission:config?.id,sector:config?.sector,week:config?.week,geography:config?.terrain,turn:1,limit:baseLimit,tiles:[],units:[],objectives:[],objectiveNames:[],log:[],mode:'player',hold:0,initial:[0,0],exited:0,visited:[],exitTiles:[],supplySources:[[],[]],modifiers:[],events:[],plan:{...spec,target:2},secondary:['preserve','control'],operation:config?.operation||(!config&&c.operation?{name:c.operation.name,index:c.operation.index,total:c.operation.missions.length}:null)};
 let mode=spec.mode,cy=(h-1)/2,cx=(w-1)/2,riverX=Math.floor(w*.52);
 let patches=Array.from({length:Math.ceil(w*h/18)},()=>({x:geo()*w,y:geo()*h,type:pick(geo,config?.terrain==='mountains'?['hill','mountain','mountain','forest']:config?.terrain==='forest'?['forest','forest','hill']:['forest','hill','mountain','forest','town']),radius:.8+geo()*2.1}));
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let nx=x/(w-1),ny=y/(h-1),blocked=false;
  if(shape==='Narrow corridor')blocked=Math.abs(y-cy-Math.sin(nx*Math.PI*2)*Math.min(1.4,h*.12))>Math.max(1.6,h*.25);
  if(shape==='Coastline')blocked=y<h*.15+Math.sin(nx*5)*h*.10&&y<cy-1;
  if(shape==='Salient')blocked=nx>.58&&Math.abs(y-cy)>h*(.40-(nx-.58)*.32);
  if(shape==='Encircled pocket')blocked=((x-cx)/(w*.54))**2+((y-cy)/(h*.55))**2>1;
  let terrain='plain';for(let p of patches)if(Math.hypot(x-p.x,y-p.y)<p.radius)terrain=p.type;
  if(shape==='Urban district')terrain=(x%3===0||y%3===0)?'road':geo()<.77?'town':terrain;
  if((shape==='River crossing'||config?.terrain==='river')&&x===riverX+(y>cy+1?1:0))terrain='river';
  if(y===Math.round(cy)||y===Math.round(h*.24)&&shape==='River crossing')terrain='road';
  let owner=spec.neutral?-1:nx<.36?0:nx>.64?1:-1;
  if(spec.deploy==='pocket'||spec.deploy==='ring'){let inside=Math.hypot((x-cx)/w,(y-cy)/h)<.25;owner=inside?(spec.deploy==='pocket'?0:1):(spec.deploy==='pocket'?1:0)}
  b.tiles.push({terrain,owner:blocked?-1:owner,objective:false,depot:false,blocked});
 }
 let active=b.tiles.map((t,i)=>i).filter(i=>playable(b,i));
 // Remove any disconnected fragments caused by clipping, preserving the largest connected region.
 let remaining=new Set(active),parts=[];
 while(remaining.size){let first=remaining.values().next().value,q=[first];remaining.delete(first);for(let k=0;k<q.length;k++)for(let n of neighbors(q[k],b))if(remaining.delete(n))q.push(n);parts.push(q)}
 let main=parts.sort((a,z)=>z.length-a.length)[0];let valid=new Set(main);for(let i of active)if(!valid.has(i)){b.tiles[i].blocked=true;b.tiles[i].owner=-1}active=main;
 const coord=(i)=>pos(i,b),distTo=(i,x,y)=>Math.hypot(coord(i).x-x,coord(i).y-y);
 function nearest(x,y,exclude=new Set(),predicate=()=>true){return active.filter(i=>!exclude.has(i)&&predicate(i)).sort((a,z)=>distTo(a,x,y)-distTo(z,x,y)||a-z)[0]}
 let usedObj=new Set;
 function obj(x,y,name,owner=-1,terrain='town'){
  let i=nearest(x,y,usedObj);usedObj.add(i);b.objectives.push(i);b.objectiveNames.push(name);Object.assign(b.tiles[i],{objective:true,owner,terrain});return i;
 }
 // Distinct goals, with map-specific placement rather than three fixed towns.
 let target= size==='Skirmish'?2:size==='Major'?4:3;
 if(mode==='hold'||mode==='counter')target=Math.max(3,target);
 if(['evac','convoy'].includes(mode))target=2;
 for(let k=0;k<target;k++){
  let f=target===1?.5:(k+1)/(target+1),y=h*f-.5,x=w*(mode==='hold'?.38:mode==='counter'?(k===0?.32:.65):mode==='evac'||mode==='raid'?.60:mode==='convoy'?.72:mode==='bridge'?.68:mode==='recon'?.50:mode==='relief'?.65:kind==='Breakthrough'?.76:spec.neutral?.5:.65);
  if(spec.deploy==='ring'){x=cx+Math.cos(k*Math.PI*2/target)*w*.12;y=cy+Math.sin(k*Math.PI*2/target)*h*.15}
  if(mode==='bridge')x=Math.max(x,riverX+1.5);
  let name=mode==='recon'?'Observation '+(k+1):mode==='raid'?'Depot '+(k+1):mode==='hold'?'Strongpoint '+(k+1):mode==='bridge'?'Bridgehead '+(k+1):mode==='evac'||mode==='convoy'?'Transit '+(k+1):mode==='relief'?'Relief point '+(k+1):'Position '+(k+1);
  let owner=mode==='hold'||mode==='counter'&&k===0?0:spec.neutral||['recon','convoy','evac'].includes(mode)?-1:1;
  obj(x,y,name,owner, ['recon','evac','convoy'].includes(mode)?'road':mode==='recon'?'hill':'town');
 }
 b.plan.target=Math.max(1,Math.ceil(b.objectives.length*.66));
 if(mode==='recon')b.plan.target=Math.min(2,b.objectives.length);
 if(mode==='raid')b.plan.target=Math.min(2,b.objectives.length);
 if(mode==='hold')b.plan.target=Math.ceil(b.objectives.length*.60);
 if(mode==='bridge')b.plan.target=Math.min(2,b.objectives.length);
 let edge=[[],[]];
 for(let y=0;y<h;y++){let row=active.filter(i=>coord(i).y===y).sort((a,z)=>coord(a).x-coord(z).x);if(row.length){edge[0].push(row[0]);edge[1].push(row.at(-1))}}
 b.supplySources=edge.map(a=>a.filter((_,k)=>k%2===0));
 if(spec.deploy==='pocket')b.supplySources[0]=[nearest(cx,cy)];
 if(spec.deploy==='ring')b.supplySources[1]=[nearest(cx,cy)];
 for(let [side,arr] of b.supplySources.entries())for(let i of arr){b.tiles[i].depot=true;b.tiles[i].owner=side}
 if(mode==='raid')for(let i of b.objectives)b.tiles[i].depot=true;
 if(['evac','convoy','raid'].includes(mode)){let side=mode==='convoy'&&kind!=='Rear guard'||kind==='Pocket breakout'?1:0;b.exitTiles=edge[side];for(let i of b.exitTiles)b.tiles[i].exit=true}
 // Connect spawn regions, roads and mission targets using guaranteed traversable routes.
 let hub=nearest(cx,cy),left=nearest(w*.15,cy),right=nearest(w*.85,cy);
 for(let end of [left,right,...b.objectives,...b.exitTiles.filter((_,k)=>k%3===0)])for(let i of boardPath(b,hub,end))if(!b.tiles[i].objective)b.tiles[i].terrain='road';
 // Mission-appropriate, non-overlapping deployment zones.
 let difficulty=c.difficulty==='hard'?1.15:c.difficulty==='easy'?.78:1;
 let friendlyCount=Math.min(nominal,friendlyRoster.filter(u=>u.hp>0).length);
 let enemyCount=Math.max(2,Math.min(large,Math.round(friendlyCount*(spec.ratio||1)*difficulty),enemyRoster.filter(u=>u.hp>0).length));
 let used=new Set;
 function deploy(roster,side,count){
  let sorted=roster.filter(u=>u.hp>0).sort((a,z)=>z.hp-a.hp||z.xp-a.xp),picked=[];
  let priority=mode==='recon'&&side===0?['recon','mech','infantry','armor','engineer','artillery']:shape==='River crossing'&&side===0?['engineer','infantry','mech','armor','artillery','recon']:['infantry','armor','artillery','mech','recon','engineer'];
  for(let t of priority){let f=sorted.find(u=>u.type===t);if(f&&picked.length<count)picked.push(f)}
  for(let f of sorted)if(picked.length<count&&!picked.includes(f))picked.push(f);
  picked.forEach((f,k)=>{
   let y=h*(k+.5)/Math.max(1,picked.length),x=w*(side===0?.18:.81);
   if(f.type==='artillery')x=w*(side===0?.10:.90);
   if(mode==='hold'&&side===0){x=w*.33;y=pos(b.objectives[k%b.objectives.length],b).y+(Math.floor(k/b.objectives.length)%2?1:-1)}
   if(spec.deploy==='pincer'&&side===0){x=w*.37;y=k%2?h*.82:h*.16}
   if(spec.deploy==='spread'&&side===0)x=w*(k%2?.30:.43);
   if(spec.deploy==='pocket'||spec.deploy==='ring'){
    let inside=(spec.deploy==='pocket'&&side===0)||(spec.deploy==='ring'&&side===1),angle=k*Math.PI*2/picked.length;
    x=cx+Math.cos(angle)*w*(inside?.14:.39);y=cy+Math.sin(angle)*h*(inside?.14:.39);
   }
   if(mode==='convoy'&&side===1&&kind!=='Rear guard'){x=w*.52;y=k%2?h*.2:h*.8}
   if(mode==='evac'&&kind!=='Pocket breakout'&&side===0)x=w*.45;
   if(spec.neutral)x=w*(side===0?.24:.76);
   let tile=nearest(x,y,used,i=>!b.tiles[i].objective)||nearest(x,y,used);if(tile===undefined)return;
   used.add(tile);let t=b.tiles[tile];t.owner=side;if(['mountain','river'].includes(t.terrain))t.terrain='plain';
   b.units.push({...f,tile,moved:false,attacked:false,entrenched:false,supply:2,exited:false});
  });
 }
 deploy(friendlyRoster,0,friendlyCount);deploy(enemyRoster,1,enemyCount);
 if(mode==='relief'){
  let unit=b.units.find(u=>u.side===0&&u.type==='infantry');
  if(unit){used.delete(unit.tile);unit.tile=nearest(w*.73,h*.75,used,i=>!b.tiles[i].objective);used.add(unit.tile);b.tiles[unit.tile].owner=0;unit.role='relief';unit.name+=' · Isolated';b.reliefId=unit.id;}
 }
 if(mode==='convoy'){
  b.plan.target=2;
  for(let k=0;k<2;k++){let tile=nearest(w*(kind==='Rear guard'?.51:.12),h*(.40+k*.15),used,i=>!b.tiles[i].objective);used.add(tile);b.tiles[tile].owner=0;b.units.push({id:'convoy-'+k,type:'mech',role:'convoy',name:'Supply convoy '+(k+1),side:0,hp:80,xp:0,battles:0,kills:0,tile,moved:false,attacked:false,entrenched:false,supply:2,exited:false})}
 }
 if(mode==='evac')b.plan.target=Math.max(1,Math.ceil(friendlyCount*.60));
 if(mode==='raid')b.plan.evacuate=Math.max(1,Math.ceil(friendlyCount*.35));
 if(mode==='counter')b.plan.unlock=3;
 // Give each battle a readable set of conditions; special missions may force one.
 let eligible=Object.keys(CONDITIONS).filter(x=>!['Incoming reinforcements'].includes(x)&&!(mode==='recon'&&x==='Winter')&&!(mode==='convoy'&&x==='Time pressure')&&!(size==='Skirmish'&&x==='Time pressure'));
 let mods=r()<.24?0:r()<.7?1:2;
 for(let k=0;k<mods&&eligible.length;k++){let s=pick(r,eligible);eligible=eligible.filter(x=>x!==s);b.modifiers.push(s)}
 if(mode==='recon'&&!b.modifiers.includes('Fog'))b.modifiers.push('Fog');
 if(config?.strained&&!b.modifiers.includes('Supply shortage'))b.modifiers.unshift('Supply shortage');
 if(b.modifiers.includes('Supply shortage')){let old=b.supplySources[0];b.supplySources[0]=old.filter((_,k)=>k%2===0);for(let i of old)if(!b.supplySources[0].includes(i)&&!b.tiles[i].objective)b.tiles[i].depot=false}
 if(b.modifiers.includes('Time pressure'))b.limit=Math.max(6,b.limit-2);
 if(b.modifiers.includes('Damaged infrastructure'))for(let i of active)if(b.tiles[i].terrain==='road'&&!b.tiles[i].objective&&r()<.09)b.tiles[i].terrain='hill';
 for(let u of b.units){if(b.modifiers.includes('Prepared defenses')&&u.side===1)u.entrenched=true;if(b.modifiers.includes('Exhausted army')&&u.side===0&&u.role!=='convoy')u.hp=Math.max(35,Math.round(u.hp*.85));if(b.modifiers.includes('Experienced defenders')&&u.side===1)u.xp=Math.min(5,u.xp+1.5)}
 // Reserve waves are composed of real persistent formations not already committed.
 let spawnWave=spec.neutral||r()<.32;
 if(spawnWave){
  let side=spec.neutral?0:r()<.53?1:0,roster=side===0?friendlyRoster:enemyRoster,available=roster.filter(u=>u.hp>0&&!b.units.some(v=>v.id===u.id));
  if(available.length){let turn=spec.neutral?2:Math.min(b.limit-1,3+Math.floor(r()*3));b.events.push({turn,type:'wave',side,ids:available.slice(0,size==='Major'?4:2).map(u=>u.id),done:false,text:(side===0?'Friendly':'Enemy')+' reserve wave on turn '+turn});b.modifiers.push('Incoming reinforcements')}
 }else if(r()<.40){let turn=Math.min(b.limit-1,4);let condition=pick(r,['Heavy rain','Fog','Night operation']);if(!b.modifiers.includes(condition))b.events.push({turn,type:'weather',condition,done:false,text:condition+' forecast for turn '+turn})}
 b.modifiers=[...new Set(b.modifiers)];if(mode==='recon'&&b.modifiers.indexOf('Fog')>=3){b.modifiers.splice(b.modifiers.indexOf('Fog'),1);b.modifiers.unshift('Fog')}b.modifiers=b.modifiers.slice(0,3);
 b.initial=[0,1].map(side=>living(b,side).reduce((a,u)=>a+u.hp,0));
 b.initialUnits=[0,1].map(side=>living(b,side).filter(u=>!u.role).length);
 b.log.push({turn:1,side:0,text:'Orders received. '+objectiveText(b)});
 c.battle=b;c.phase='battle';c.dynamic=true;updateSupply(b);refreshIntel(b);
 let errors=validateBattle(b);if(errors.length)throw Error('Invalid mission: '+errors.join(', '));
}
function visible(b,u,side=0){
 return u.side===side||observed(b,u.tile,side);
}
function observed(b,tile,side=0){
 if(!b.modifiers?.includes('Fog'))return true;
 return playable(b,tile)&&living(b,side).some(v=>!v.exited&&distance(v.tile,tile,b)<=(v.type==='recon'?5:Math.max(3,TYPES[v.type].range)));
}
function refreshIntel(b){
 if(!b.modifiers?.includes('Fog')){b.intel=b.tiles.map(t=>t.owner);return}
 b.intel??=b.tiles.map(()=>-1);
 for(let i=0;i<b.tiles.length;i++)if(observed(b,i))b.intel[i]=b.tiles[i].owner;
}
function knownOwner(b,i){return !b.modifiers?.includes('Fog')||observed(b,i)?b.tiles[i].owner:b.intel?.[i]??-1}
function validateBattle(b){
 let errors=[],units=living(b).filter(u=>!u.exited),active=b.tiles.map((_,i)=>i).filter(i=>playable(b,i));
 if(new Set(units.map(u=>u.tile)).size!==units.length)errors.push('overlap');
 if(units.some(u=>!playable(b,u.tile)))errors.push('deployment outside map');
 if(!b.objectives.length||b.objectives.some(i=>!playable(b,i)))errors.push('objective outside map');
 if(active.length&&boardPath(b,active[0],b.objectives[0]).length===0)errors.push('disconnected map');
 let friendly=units.filter(u=>u.side===0);
 if(friendly.length&&[...b.objectives,...b.exitTiles].some(i=>!boardPath(b,friendly[0].tile,i).length))errors.push('unreachable goal');
 if(['raid','evac','convoy'].includes(b.plan.mode)&&!b.exitTiles.length)errors.push('missing exit');
 return errors;
}
function aiGoals(b,u){
 let mode=b.plan.mode;
 if(['evac','convoy','raid'].includes(mode))return b.exitTiles.length?b.exitTiles:b.objectives;
 if(mode==='recon')return b.objectives.filter(i=>!b.visited.includes(i)).length?b.objectives.filter(i=>!b.visited.includes(i)):b.objectives;
 if(mode==='relief'){let v=b.units.find(v=>v.id===b.reliefId&&v.hp>0&&!v.exited);if(v)return [v.tile,...b.objectives]}
 if(mode==='reduce')return b.objectives;
 let points=b.objectives.filter(i=>b.tiles[i].owner!==1);return points.length?points:b.objectives;
}
function missionStatus(b){
 let n=countObjectives(b,0),p=b.plan;
 if(!p)return {label:b.kind==='Fighting retreat'?b.exited+'/6':n+'/'+b.objectives.length,met:false};
 let evacuated=living(b,0).filter(u=>u.exited&&!u.role).length,convoys=living(b,0).filter(u=>u.role==='convoy'&&u.exited).length,relief=b.units.find(u=>u.id===b.reliefId);
 let alive=living(b,0).filter(u=>!u.exited).length,enemy=living(b,1).reduce((s,u)=>s+u.hp,0),k=p.target;
 switch(p.mode){
 case 'evac':return {label:evacuated+'/'+k+' evacuated',met:evacuated>=k,progress:evacuated,target:k};
 case 'convoy':return {label:convoys+'/'+k+' delivered',met:convoys>=k,progress:convoys,target:k};
 case 'raid':return {label:b.visited.length+'/'+k+' sites · '+evacuated+'/'+p.evacuate+' out',met:b.visited.length>=k&&evacuated>=p.evacuate,progress:b.visited.length,target:k};
 case 'recon':return {label:b.visited.length+'/'+k+' observed',met:b.visited.length>=k&&living(b,0).some(u=>u.type==='recon'&&u.hp>0),progress:b.visited.length,target:k};
 case 'relief':return {label:n+'/'+k+' held · '+(relief?.hp>0&&relief.supply===2?'Relieved':'Isolated'),met:n>=k&&relief?.hp>0&&relief.supply===2,progress:n,target:k};
 case 'reduce':{let threshold=b.initial[1]*.5;return {label:n+'/'+k+' held · '+Math.round(100*enemy/Math.max(1,b.initial[1]))+'% enemy strength',met:n>=k&&enemy<=threshold,progress:n,target:k}}
 case 'bridge':return {label:n+'/'+k+' held · '+b.hold+'/2 rounds',met:n>=k&&b.hold>=2,progress:n,target:k};
 case 'counter':return {label:n+'/'+k+' held'+(b.turn<p.unlock?' · Counterattack T'+p.unlock:''),met:n>=k&&b.turn>=p.unlock,progress:n,target:k};
 default:return {label:n+'/'+k+' held',met:n>=k&&alive>0,progress:n,target:k}
 }
}
function secondaryStatus(b){
 if(!b.plan)return [];
 let mode=b.plan.mode,met,label;
 if(mode==='evac'){let needed=Math.ceil(b.initialUnits[0]*.8);label='Evacuate '+needed+' initial fighting formations';met=living(b,0).filter(u=>u.exited&&!u.role).length>=needed}
 else if(mode==='convoy'){label='Deliver both convoys at 60+ strength';met=living(b,0).filter(u=>u.role==='convoy'&&u.exited&&u.hp>=60).length===2}
 else if(['raid','recon'].includes(mode)){label='Visit every marked site';met=b.visited.length===b.objectives.length}
 else {label='Control every marked position';met=countObjectives(b,0)===b.objectives.length}
 return [{label:'Preserve 75% of committed friendly strength',met:living(b,0).reduce((s,u)=>s+u.hp,0)>=b.initial[0]*.75},{label,met}]
}
function updateMission(b){let count=countObjectives(b,0);b.hold=count>=b.plan.target?b.hold+1:0}
function missionDone(b){
 let p=b.plan,s=missionStatus(b),friends=living(b,0).filter(u=>!u.exited),enemy=living(b,1);
 if(b.turn>=b.limit||!friends.length)return true;
 if(p.mode==='hold')return !enemy.length&&s.met;
 if(['evac','convoy','raid','recon','bridge','relief','reduce'].includes(p.mode))return s.met;
 return s.met&&countObjectives(b,0)===b.objectives.length&&b.hold>=2;
}
function missionScore(b){
 let p=b.plan,s=missionStatus(b),friends=living(b,0),n=countObjectives(b,0);
 if(!friends.length)return -2;
 if(s.met){
  if(p.mode==='evac')return s.progress>=Math.ceil(b.initialUnits[0]*.8)?2:1;
  if(p.mode==='convoy')return friends.filter(u=>u.role==='convoy'&&u.exited).every(u=>u.hp>=60)?2:1;
  if(['raid','recon'].includes(p.mode))return b.visited.length===b.objectives.length?2:1;
  return n===b.objectives.length?2:1;
 }
 if(p.mode==='raid')return b.visited.length>=p.target?0:b.visited.length>0?-1:-2;
 if(s.progress>=Math.ceil(s.target/2))return 0;
 if(s.progress>0||(!['evac','convoy','recon'].includes(p.mode)&&n>0))return -1;
 return -2;
}
function processEvents(c){
 let b=c.battle;for(let event of b.events||[]){
  if(event.done||event.turn>b.turn)continue;event.done=true;
  if(event.type==='weather'){if(!b.modifiers.includes(event.condition))b.modifiers.push(event.condition);log(b,0,event.condition+' has arrived. '+CONDITIONS[event.condition]);continue}
  let side=event.side,roster=side===0?c.roster:c.enemyRoster,count=0;
  for(let fid of event.ids){let f=roster.find(u=>u.id===fid&&u.hp>0);if(!f||b.units.some(u=>u.id===fid))continue;let edge=b.supplySources[side].filter(i=>playable(b,i)&&!at(b,i)&&b.tiles[i].owner===side),near=edge.flatMap(i=>neighbors(i,b)).filter(i=>!at(b,i)&&b.tiles[i].owner===side);let tile=[...edge,...near][0];if(tile===undefined)continue;b.units.push({...f,tile,moved:false,attacked:false,entrenched:false,supply:2,exited:false});b.initial[side]+=f.hp;b.initialUnits[side]++;count++}
  log(b,side,count?count+' '+(side===0?'friendly':'enemy')+' reserve formations arrived.':'Reserve wave could not enter: entry area blocked.');
 }
}
function objectiveText(b){if(b.plan){let p=b.plan,k=p.target;switch(p.mode){
 case 'evac':return 'Move '+k+' formations onto marked exit hexes and tap Withdraw before the turn limit.';
 case 'convoy':return 'Protect both supply convoys. Move them to marked exit hexes and tap Deliver.';
 case 'raid':return 'Visit '+k+' depots, then withdraw '+p.evacuate+' formations through marked exits.';
 case 'recon':return 'Use recon to enter '+k+' observation sites and keep at least one recon formation alive.';
 case 'relief':return 'Hold '+k+' relief points and restore full supply to the marked isolated formation.';
 case 'reduce':return 'Hold '+k+' positions and reduce enemy committed strength to 50% or less.';
 case 'bridge':return 'Capture '+k+' bridgehead positions and hold them for two enemy responses.';
 case 'hold':return 'Defend at least '+k+' marked positions until the turn limit.';
 case 'counter':return 'Survive the opening turns and hold '+k+' positions from turn '+p.unlock+' onward.';
 default:return 'Capture and hold at least '+k+' marked positions; control all positions for two rounds to end early.';
 }}switch(b.kind){case'Defense':return 'Hold at least two positions until the turn limit.';case'Fighting retreat':return 'Withdraw at least six formations through any western edge hex.';case'Breakthrough':return 'Seize at least two eastern objectives and hold them.';case'Relief operation':return 'Capture at least two objectives and reconnect isolated units.';default:return 'Capture and hold at least two objectives until the turn limit.'}}
function updateSupply(b){
 b.supplyZones=[[],[]];
 for(let side of [0,1]){
  let enemies=living(b,1-side).filter(u=>!u.exited),friendly=living(b,side).filter(u=>!u.exited);
  let enemyAt=new Set(enemies.map(u=>u.tile)),friendAt=new Set(friendly.map(u=>u.tile));
  let zone=new Set(enemies.flatMap(u=>neighbors(u.tile,b)));
  let seen=new Set,front=[];
  let sources=b.supplySources?.[side]||Array.from({length:height(b)},(_,y)=>id(side===0?0:width(b)-1,y,b));
  for(let i of sources)if(playable(b,i)&&!enemyAt.has(i)&&b.tiles[i].owner!==1-side){seen.add(i);front.push(i)}
  for(let k=0;k<front.length;k++)for(let n of neighbors(front[k],b))if(!seen.has(n)&&!enemyAt.has(n)&&(b.tiles[n].owner!==1-side||friendAt.has(n))&&(!zone.has(n)||friendAt.has(n))){seen.add(n);front.push(n)}
  b.supplyZones[side]=[...seen];
  for(let u of friendly)u.supply=u.exited?2:seen.has(u.tile)?2:neighbors(u.tile,b).some(i=>seen.has(i))?1:0
 }
}
function reachable(b,u){
 const res=new Map;
 if(!u||u.hp<=0||u.moved||u.attacked||u.exited)return res;
 let budget=Math.max(1,TYPES[u.type].move-(u.supply===0?1:0)-(b.modifiers?.includes('Winter')?1:0)),q=[{i:u.tile,cost:0,path:[]}],best=new Map([[u.tile,0]]);
 const enemyZone=new Set(living(b,1-u.side).filter(e=>!e.exited).flatMap(e=>neighbors(e.tile,b)));
 while(q.length){
  q.sort((a,b)=>a.cost-b.cost);let cur=q.shift();
  if(cur.cost!==best.get(cur.i))continue;
  if(cur.i!==u.tile){res.set(cur.i,cur.path);if(enemyZone.has(cur.i))continue}
  for(let n of neighbors(cur.i,b)){
   if(at(b,n))continue;
   let terrain=b.tiles[n].terrain;let cost=TERRAIN[terrain].cost;
   if(u.type==='engineer'&&terrain==='river')cost=1;
   if((u.type==='armor'||u.type==='mech')&&terrain==='forest')cost++;
   if(b.modifiers?.includes('Heavy rain')&&terrain!=='road'&&terrain!=='town'&&u.type!=='engineer')cost++;
   let next=cur.cost+cost;if(next<=budget&&next<(best.get(n)??Infinity)){best.set(n,next);q.push({i:n,cost:next,path:[...cur.path,n]});}
  }
 }
 return res;
}
function move(b,u,to){let path=reachable(b,u).get(to);if(!path)return false;for(let i of path)b.tiles[i].owner=u.side;u.tile=to;u.moved=true;u.entrenched=false;if(b.plan&&u.side===0&&!u.role){for(let i of path)if(b.objectives.includes(i)&&(!b.visited.includes(i))&&(b.plan.mode!=='recon'||u.type==='recon'))b.visited.push(i)}updateSupply(b);return true}
function canAttack(b,u,v){return !!(u&&v&&u.hp>0&&v.hp>0&&!u.exited&&!v.exited&&u.side!==v.side&&!u.attacked&&u.role!=='convoy'&&visible(b,v,u.side)&&distance(u.tile,v.tile,b)<=TYPES[u.type].range)}
function combatValues(b,u,v){
 let t=TYPES[u.type],d=TYPES[v.type],ter=b.tiles[v.tile].terrain;
 let support=neighbors(v.tile,b).map(i=>at(b,i)).filter(x=>x&&x.side===u.side&&x.id!==u.id).length;
 let attack=t.atk*(.52+.48*u.hp/100)*(u.supply===2?1:u.supply===1?.83:.64)*(1+Math.min(3,support)*.12)*(1+Math.min(5,u.xp)*.045);
 if(b.modifiers?.includes('Night operation'))attack*=.88;
 if(u.type==='armor'&&['plain','road'].includes(ter))attack*=1.15;
 if(u.type==='engineer'&&['town','river'].includes(ter))attack*=1.2;
 let defense=d.def*(.55+.45*v.hp/100)*TERRAIN[ter].def*(v.entrenched?1.24:1)*(v.supply===0?.77:v.supply===1?.9:1)*(1+Math.min(5,v.xp)*.03);
 if(v.role==='convoy')defense*=.72;
 let ratio=attack/defense;
 let damage=clamp(Math.round(22*ratio**.72),9,55);
 let retaliation=distance(u.tile,v.tile,b)>1?0:clamp(Math.round(11/ratio**.55*(v.hp/100+.38)),3,28);
 return {damage,retaliation,ratio,support,terrain:ter,entrenched:v.entrenched};
}
function log(b,side,text){b.log.unshift({turn:b.turn,side,text});b.log=b.log.slice(0,100)}
function attack(c,u,v){
 let b=c.battle;if(!canAttack(b,u,v))return false;let wasSeen=visible(b,u,0);
 let p=combatValues(b,u,v),damage=Math.min(v.hp,Math.max(1,Math.round(p.damage*(.84+random(c)*.32)))),back=Math.min(u.hp,Math.round(p.retaliation*(.82+random(c)*.36)));
 v.hp-=damage;u.hp-=back;u.attacked=true;u.entrenched=false;v.entrenched=false;
 c.stats[u.side===0?'enemyDamage':'friendlyDamage']+=damage;c.stats[u.side===0?'friendlyDamage':'enemyDamage']+=back;
 if(v.hp<=0){u.kills++;u.xp=Math.min(5,u.xp+.5)}
 let ret=false;
 if(v.hp>0&&v.hp<34&&damage>=18&&random(c)<.58){
  let choices=neighbors(v.tile,b).filter(i=>!at(b,i)&&b.tiles[i].owner!==u.side).sort((a,z)=>distance(z,u.tile,b)-distance(a,u.tile,b));
  if(choices.length){v.tile=choices[0];b.tiles[v.tile].owner=v.side;ret=true}
 }
 log(b,u.side,(u.side===1&&!wasSeen?'Unidentified enemy fire':u.name)+' hit '+v.name+' (−'+damage+(back?', −'+back+' return':'')+')'+(v.hp<=0?' · destroyed':ret?' · retreated':''));
 updateSupply(b);refreshIntel(b);return {damage,back,ret};
}
function entrench(b,u){if(!u||u.role==='convoy'||u.exited||u.attacked||u.moved||u.entrenched)return false;u.entrenched=true;u.moved=true;u.attacked=true;return true}
function canWithdraw(b,u){return !!(u&&u.side===0&&!u.exited&&u.hp>0&&(b.plan?b.exitTiles?.includes(u.tile)&&(b.plan.mode==='evac'||b.plan.mode==='convoy'&&u.role==='convoy'||b.plan.mode==='raid'&&b.visited.length>=b.plan.target):b.kind==='Fighting retreat'&&pos(u.tile,b).x===0))}
function withdraw(b,u){if(!canWithdraw(b,u))return false;u.exited=true;u.tile=-100-b.exited;u.moved=true;u.attacked=true;b.exited++;log(b,0,u.name+' withdrew safely.');updateSupply(b);return true}
function countObjectives(b,side){return b.objectives.filter(i=>b.tiles[i].owner===side).length}
function reset(b,side){
 for(let u of living(b,side)){
  if(u.exited)continue;
  if(u.supply===0){u.hp=Math.max(1,u.hp-3)}
  u.moved=false;u.attacked=false;
 }
}
function* aiActions(c){
 let b=c.battle;reset(b,1);updateSupply(b);
 let enemies=living(b,1).sort((a,z)=>TYPES[z.type].range-TYPES[a.type].range);
 for(let u of enemies){
  if(u.hp<=0)continue;
  let player=living(b,0).filter(v=>!v.exited&&visible(b,v,1));
  if(!living(b,0).some(v=>!v.exited))break;
  let evaluate=v=>{let val=combatValues(b,u,v);return val.damage-val.retaliation*.85+(v.hp<=val.damage?24:0)+(b.tiles[v.tile].objective?14:0)+(v.role==='convoy'||v.role==='relief'?16:0)};
  let targets=player.filter(v=>canAttack(b,u,v)).sort((a,z)=>evaluate(z)-evaluate(a));
  if(targets.length&&(evaluate(targets[0])>5||u.type==='artillery')){let action=enemyAttack(c,u,targets[0]);if(action)yield action;continue}
  let points=b.plan?aiGoals(b,u):b.objectives.filter(i=>b.tiles[i].owner!==1);if(!points.length)points=b.objectives;
  let options=[u.tile,...reachable(b,u).keys()];
  let scoring=i=>{
   let near=player.length?Math.min(...player.map(v=>distance(i,v.tile,b))):4,goal=Math.min(...points.map(v=>distance(i,v,b)));
   let tile=b.tiles[i],danger=player.filter(v=>distance(i,v.tile,b)<=TYPES[v.type].range).length;
   let score=-goal*6-near*1.6+TERRAIN[tile.terrain].def*7+(tile.objective&&tile.owner!==1?26:0)+(tile.owner!==1?2:0);
   if(u.type==='artillery')score+=near>=2&&near<=3?11:-Math.abs(near-3)*5;
   if(u.hp<30)score+=near*2-danger*7;
   else score-=danger*1.7;
   if(c.difficulty==='easy')score+=random(c)*6;
   return score;
  };
  let best=options.map(i=>[i,scoring(i)]).sort((a,z)=>z[1]-a[1])[0][0];
  if(best!==u.tile){
   let from=u.tile,path=[from,...reachable(b,u).get(best)],seen=path.map(i=>observed(b,i));
   if(move(b,u,best)){
    refreshIntel(b);
    // Public trace consists of observed runs only; never connect across hidden hexes.
    let runs=[],run=[];for(let k=0;k<path.length;k++){if(seen[k])run.push(path[k]);else if(run.length){runs.push(run);run=[]}}if(run.length)runs.push(run);
    if(runs.length){let action={kind:'move',name:u.name,unitId:u.id,runs,visibleDestination:seen.at(-1),text:u.name+' moved'+(seen.at(-1)?'':' out of sight')+'.'};log(b,1,action.text);yield action}
   }
  }
  targets=player.filter(v=>canAttack(b,u,v)).sort((a,z)=>evaluate(z)-evaluate(a));
  if(targets.length&&evaluate(targets[0])>1){let action=enemyAttack(c,u,targets[0]);if(action)yield action}
  else if(!u.moved&&entrench(b,u)&&visible(b,u)){yield {kind:'entrench',name:u.name,tile:u.tile,text:u.name+' entrenched.'}}
 }
 updateSupply(b);
}
function enemyAttack(c,u,v){
 let b=c.battle,seen=visible(b,u),from=seen?u.tile:null,to=v.tile,result=attack(c,u,v);
 if(!result)return null;
 return {kind:'attack',from,to,name:seen?u.name:'Unidentified enemy fire',text:(seen?u.name:'Unidentified enemy fire')+' hit '+v.name+' (−'+result.damage+').'};
}
function* enemyTurn(c){
 let b=c.battle;if(c.phase!=='battle')return false;
 for(let u of living(b,0))if(!u.moved&&!u.attacked&&!u.exited)entrench(b,u);
 refreshIntel(b);if(!b.modifiers?.includes('Surprise offensive')||b.turn!==1)yield* aiActions(c);else log(b,0,'Surprise offensive: enemy response delayed.');
 refreshIntel(b);
 let friends=living(b,0).filter(u=>!u.exited),foes=living(b,1),count=countObjectives(b,0);
 if(b.plan){updateMission(b);let done=missionDone(b);if(done){finish(c);return true}b.turn++;processEvents(c);reset(b,0);updateSupply(b);refreshIntel(b);return false}
 if(count>=2)b.hold++;else b.hold=0;
 let done=b.turn>=b.limit||!friends.length||!foes.length||(b.kind==='Fighting retreat'&&b.exited>=6)||(b.kind!=='Defense'&&b.kind!=='Fighting retreat'&&count===3&&b.hold>=2);
 if(done){finish(c);return true}
 b.turn++;reset(b,0);updateSupply(b);refreshIntel(b);return false;
}
function endTurn(c){let turn=enemyTurn(c),next=turn.next();while(!next.done)next=turn.next();return next.value}
function finish(c,forfeit=false){
 if(c.phase!=='battle')return;
 let b=c.battle, count=countObjectives(b,0),friends=living(b,0),enemy=living(b,1);
 let score=0;
 if(forfeit)score=-2;
 else if(b.plan)score=missionScore(b);
 else if(b.kind==='Fighting retreat')score=b.exited>=7?2:b.exited>=6?1:b.exited>=4?0:b.exited>=2?-1:-2;
 else if(!friends.length)score=-2;
 else if(!enemy.length)score=2;
 else if(b.kind==='Relief operation'&&count>=2&&friends.some(u=>u.supply===0))score=0;
 else score=count===3?2:count===2?1:count===1&&countObjectives(b,1)===1?0:count===1?-1:-2;
 if(!forfeit&&score>0&&friends.reduce((s,u)=>s+u.hp,0)<b.initial[0]*.40)score=Math.min(score,1);
 // Defense and evacuation preserve ground, successful offensives advance it.
 let delta=score;
 if((b.plan?.posture==='defensive'||b.kind==='Defense')&&score>0)delta=0;
 if((b.plan?.mode==='evac'||b.kind==='Fighting retreat')&&score>=0)delta=-1;
 if((b.plan?.mode==='relief'||b.kind==='Relief operation')&&score>0)delta=1;
 if(b.plan?.mode==='raid'&&score>0)delta=1;
 c.front=clamp(c.front+delta,MIN,MAX);
 let losses=[0,1].map(s=>Math.max(0,b.initial[s]-living(b,s).reduce((a,u)=>a+u.hp,0)));
 let bonus=b.plan&&score>0?secondaryStatus(b).filter(x=>x.met).length:0;
 c.support=clamp(c.support+(score>0?(score===2?3:2):score===0?-1:score*6)-Math.floor(losses[0]/230),0,100);
 c.enemySupport=clamp(c.enemySupport+(score<0?2:score===0?0:-score)-Math.floor(losses[1]/340),0,100);
 c.reserves=clamp(c.reserves+2+bonus*3-Math.floor(losses[0]/100),0,100);c.enemyReserves=clamp(c.enemyReserves+2-Math.floor(losses[1]/100),0,100);
 for(let [roster,side] of [[c.roster,0],[c.enemyRoster,1]])for(let u of b.units.filter(v=>v.side===side)){let f=roster.find(v=>v.id===u.id);if(!f)continue;f.hp=u.hp;f.xp=Math.min(5,u.xp+(u.hp>0?.25:0));f.kills=u.kills;f.battles++; }
 c.stats[score>0?'won':score<0?'lost':'draw']++;
 let result={number:c.number,place:b.place,kind:b.kind,score,delta,front:c.front,losses,turns:b.turn,objectives:count,exited:b.exited,shape:b.shape,size:b.size,operation:b.operation?.name,bonus,secondary:b.plan?secondaryStatus(b):[],week:b.week,sector:b.sector,strategicMission:b.strategicMission,command:'manual'};
 if(c.operation){if(score<0||c.operation.index>=c.operation.missions.length-1){c.operation=null}else c.operation.index++;}
 c.history.push(result); c.result=result;
 c.phase=b.strategicMission?'result':(c.front>=MAX||c.enemySupport<=0)?'won':(c.front<=MIN||c.support<=0||(!c.roster.some(u=>u.hp>0)&&c.reserves<8))?'lost':'result';
}
function reinforce(c,choice='balanced'){
 if(c.phase!=='result')return;
 let key='reserves';
 function recover(roster,side,key,focus){
  let available=roster.filter(u=>u.hp>0);
  for(let u of roster.filter(u=>u.hp>0))u.hp=Math.min(100,u.hp+(focus==='repair'?30:focus==='replacements'?15:23)+(u.battles===0?7:0));
  let desired=c.dynamic===false?11:focus==='replacements'?22:20;
  if(c.roster.length<16&&c.number<3)desired=Math.min(desired,14);
  let missing=desired-available.length;
  while(missing>0&&c[key]>=5){let types=Object.keys(TYPES),type=types.sort((a,z)=>available.filter(u=>u.type===a).length-available.filter(u=>u.type===z).length)[0];let f=makeFormation(c,type,side);f.hp=focus==='replacements'?90:78;roster.push(f);available.push(f);c[key]-=5;missing--}
  if(available.length<5&&c[key]<5){while(available.length<5){let f=makeFormation(c,'infantry',side);f.hp=55;roster.push(f);available.push(f)}}
 }
 recover(c.roster,0,'reserves',choice);recover(c.enemyRoster,1,'enemyReserves','balanced');
 c.number++;newBattle(c);
}
const api={W,H,MAX,MIN,TYPES,TERRAIN,MISSIONS,SIZES,SHAPES,NAMES,width,height,playable,id,pos,neighbors,distance,at,living,missionStatus,secondaryStatus,canWithdraw,visible,observed,refreshIntel,knownOwner,validateBattle,CONDITIONS,campaign,newBattle,makeFormation,rng,location,objectiveText,updateSupply,reachable,move,canAttack,combatValues,attack,entrench,withdraw,countObjectives,enemyTurn,endTurn,finish,reinforce};
if(typeof module==='object')module.exports=api;else root.Frontline=api;
})(typeof window==='object'?window:globalThis);
