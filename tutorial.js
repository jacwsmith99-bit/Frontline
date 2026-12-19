/* Guided training uses the production engine with repeatable isolated scenarios. */
(function(root){
'use strict';
const steps=[
 {scene:'basics',title:'Read the battlefield',body:'You command the blue counters; red counters are the enemy. The gold diamonds are objectives. Each counter shows its unit symbol and remaining strength from 0–100.',task:'Tap the highlighted blue infantry counter.',action:'select',unit:'inf'},
 {scene:'basics',title:'Move a formation',body:'Green hexes are legal destinations. Every formation can move once, spending movement points on each hex along the path. Terrain and enemy zones of control can stop movement.',task:'Tap the glowing green road hex next to your infantry.',action:'move',unit:'inf',tile:[3,4]},
 {scene:'basics',title:'Preview a fight',body:'A red outline marks an enemy in attack range. Your infantry has moved, but can still attack this turn. An attack preview shows expected damage, return damage and the factors affecting combat.',task:'Tap the highlighted red infantry to open the combat preview.',action:'preview',unit:'inf',enemy:'enemy'},
 {scene:'basics',title:'Resolve the attack',body:'Compare expected damage and return damage. Attacks are not guaranteed: strength, terrain, supply, experience, supporting units and a little randomness affect the result. You can cancel a preview without spending an action.',task:'Press Attack in the selected-unit panel.',action:'attack',unit:'inf',enemy:'enemy',button:'attack'},
 {scene:'basics',title:'Read the combat result',body:'The battle log records damage and return damage. A damaged formation has lower fighting strength, and a destroyed formation is gone permanently. After an attack, the formation cannot move or attack again until its next turn.',task:'Inspect the infantry strength and field report, then continue.',action:'read',unit:'inf'},
 {scene:'artillery',title:'Fight with artillery',body:'Artillery can attack up to three hexes away. At distances greater than one hex, its target cannot return damage. Keep artillery behind your stronger formations; it is weak in defense.',task:'Tap the marked red unit, then confirm Attack.',action:'ranged',unit:'gun',enemy:'enemy'},
 {scene:'artillery',title:'Recognize ranged advantage',body:'Your artillery fired three hexes away and received no return damage. Combining artillery with infantry and armor lets you wear down defenders before a close-range attack. Artillery cannot attack twice in one turn.',task:'Continue when ready.',action:'read',unit:'gun'},
 {scene:'terrain',title:'Use the terrain',body:'Roads and open ground cost 1 movement point, forests and hills cost 2, and rivers and mountains cost 3. Armor and mechanized units slow down in forests. Engineers cross rivers for just 1 point.',task:'Move the selected engineers onto the highlighted river hex.',action:'move',unit:'eng',tile:[3,5]},
 {scene:'defense',title:'Dig in',body:'Towns, forests, hills and mountains help defenders. Entrenching makes a stationary formation harder to dislodge, but spends both its movement and attack for the turn. Unused formations automatically entrench when you end a turn.',task:'Tap Entrench below the map.',action:'entrench',unit:'inf',button:'entrench'},
 {scene:'defense',title:'Read defensive status',body:'The selected infantry is now entrenched and its actions are spent. Notice the defensive marker on its counter. An entrenched defender gains a defense multiplier until it moves or attacks, or is struck by an enemy.',task:'Continue when ready.',action:'read',unit:'inf'},
 {scene:'supply',title:'Read the supply overlay',body:'Supply travels through friendly and neutral ground from your western map edge. Enemy control, enemy units and their nearby zones can cut a route. Green shows your supply network; red shows the enemy’s.',task:'Turn on Supply above the battlefield.',action:'supply',button:'supplyBtn'},
 {scene:'supply',title:'Recognize isolation',body:'A yellow or orange dot on a counter warns of reduced supply. Supplied units fight normally, low supply reduces combat effectiveness, and isolated units fight and move less effectively and gradually lose strength.',task:'Tap the marked blue reconnaissance unit behind enemy lines. Notice its Isolated status.',action:'select',unit:'scout'},
 {scene:'supply',title:'Inspect the isolated formation',body:'Your scout is marked Isolated. No connected supply path reaches it, and its combat and movement are reduced. The orange supply warning appears on its counter.',task:'Continue to bring supplies back to the scout.',action:'read',unit:'scout'},
 {scene:'supply',title:'Reconnect a cut-off unit',body:'The red hex between your formations blocks supply. Capture it with your engineers to connect the blue reconnaissance unit to the western edge. This is the same way relief operations restore isolated formations.',task:'Move the selected engineers into the marked gap.',action:'move',unit:'eng',tile:[4,4]},
 {scene:'supply',title:'Supply restored',body:'The captured gap now connects the scout to the western board edge. Supply is recalculated after every move or attack. This lets you rescue friendly formations or isolate enemy ones without managing trucks or fuel manually.',task:'Continue to learn how to win the battle.',action:'read',unit:'scout'},
 {scene:'objectives',title:'Capture objectives',body:'In most battles, capture at least two of the three gold diamonds by the turn limit. Move onto an empty objective to claim it; if an enemy occupies it, defeat or dislodge them first. You already hold Objective A.',task:'Move the highlighted infantry onto Objective B.',action:'move',unit:'inf',tile:[3,4]},
 {scene:'objectives',title:'End your turn',body:'You can command every friendly unit each turn. The Next ready button cycles formations that can still act. Ending a turn gives the enemy its move and attack, and resets your formations for the following turn.',task:'Press End turn and observe the enemy response.',action:'turn',button:'endTurn'},
 {scene:'objectives',title:'Finish the engagement',body:'You hold two objectives. In an offensive, holding two when time runs out produces a minor victory; holding three gives a decisive victory. Protect your forces: serious losses persist into future battles.',task:'Press End turn again to complete the training battle.',action:'finish',button:'endTurn'},
 {scene:'result',title:'Recover between battles',body:'The after-action report shows frontline movement, strength lost and campaign results. Balanced is a good default. Refit restores more strength; Replacements favors new formations, which cost reserves.',task:'Choose a reinforcement option and press Next battle.',action:'refit'},
 {scene:'campaign',title:'Follow the war',body:'The yellow marker on the campaign map shows the frontline. War support and reserves determine how long each side can fight. Surviving formations retain strength, experience and history. The next battle is generated from the evolving war.',task:'Open Campaign, inspect the roster and history, then choose Demonstrate defeat.',action:'campaign',button:'campaignBtn'},
 {scene:'defeat',title:'Recover from a defeat',body:'This simulated defeat pushes the frontline backward and reduces war support. You are not eliminated automatically. Only losing your capital, your war support, or your ability to field an army ends the war. A fighting retreat can preserve formations.',task:'Choose a reinforcement option and press Next battle to demonstrate recovery.',action:'refit'}
];
function scenario(E,key){
 const c=E.campaign(48213,'normal');
 c.theater='Training grounds';c.factions=['Blue Training Force','Red Training Force'];c.front=0;
 c.roster=[];c.enemyRoster=[];c.serial=100;
 const b=c.battle={number:1,place:'Training Grounds',kind:'Offensive',turn:1,limit:8,tiles:[],units:[],objectives:[],log:[{turn:1,side:0,text:'Training exercise. Your real campaign is safe.'}],mode:'player',hold:0,initial:[0,0],exited:0};
 for(let y=0;y<E.H;y++)for(let x=0;x<E.W;x++){
  let terrain=y===4?'road':(x===7&&y<4||x===1&&y>5)?'forest':x===4&&y<2?'hill':'plain';
  b.tiles.push({terrain,owner:x<=3?0:x>=6?1:-1,objective:false,depot:x===0||x===E.W-1});
 }
 const unit=(id,type,side,x,y,hp=100,entrenched=false)=>{
  const f={id,type,side,name:(side===0?'Training ':'Opposing ')+E.TYPES[type].name,hp,xp:0,battles:0,kills:0};
  (side===0?c.roster:c.enemyRoster).push(f);const tile=E.id(x,y);
  b.units.push({...f,tile,moved:false,attacked:false,entrenched,supply:2,exited:false});b.tiles[tile].owner=side;
  return f;
 };
 const objective=(x,y,owner)=>{let i=E.id(x,y);b.tiles[i].objective=true;b.tiles[i].terrain='town';b.tiles[i].owner=owner;b.objectives.push(i)};
 if(key==='basics'){
  unit('inf','infantry',0,2,4);unit('tank','armor',0,2,2);unit('mech','mech',0,2,6);
  unit('enemy','infantry',1,4,4,80);unit('red','armor',1,8,2);unit('red2','infantry',1,8,6);
  objective(6,2,1);objective(7,4,1);objective(7,6,1);
 }else if(key==='artillery'){
  unit('gun','artillery',0,2,2);unit('inf','infantry',0,3,4);unit('enemy','infantry',1,5,2,80,true);unit('red','armor',1,8,5);
  objective(6,2,1);objective(7,4,1);objective(7,6,1);
 }else if(key==='terrain'){
  unit('eng','engineer',0,2,5);unit('tank','armor',0,2,3);unit('enemy','infantry',1,7,4);
  for(let y=0;y<E.H;y++)b.tiles[E.id(3,y)].terrain=y===4?'road':'river';
  b.tiles[E.id(4,2)].terrain='mountain';b.tiles[E.id(5,3)].terrain='forest';
  objective(6,2,1);objective(7,4,1);objective(7,6,1);
 }else if(key==='defense'){
  b.kind='Defense';unit('inf','infantry',0,3,4);unit('tank','armor',0,2,2);unit('enemy','armor',1,6,4);
  objective(3,4,0);objective(4,2,0);objective(3,6,0);
 }else if(key==='supply'){
  for(let t=0;t<b.tiles.length;t++)b.tiles[t].owner=E.pos(t).x<4?0:1;
  unit('eng','engineer',0,3,4);unit('scout','recon',0,5,4,82);unit('enemy','infantry',1,8,2);unit('red','armor',1,8,6);
  objective(2,2,0);objective(7,4,1);objective(7,6,1);
 }else if(key==='objectives'){
  b.limit=2;unit('inf','infantry',0,2,4);unit('hold','infantry',0,2,2);unit('tank','armor',0,2,6);
  unit('enemy','infantry',1,9,1,40);unit('red','artillery',1,9,7,50);
  objective(2,2,0);objective(3,4,1);objective(9,4,1);
 }
 b.initial=[E.living(b,0).reduce((a,u)=>a+u.hp,0),E.living(b,1).reduce((a,u)=>a+u.hp,0)];E.updateSupply(b);return c;
}
const api={steps,scenario};
if(typeof module==='object')module.exports=api;else root.FrontlineTraining=api;
})(typeof window==='object'?window:globalThis);
