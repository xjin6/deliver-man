import { PUNCH_CONTACT } from '../character-motion/fight.js';

// Only the fixed game clock advances windups, contacts, replies and recovery.
// World transforms stay separate from the arm, spine and finger animation.
const duration = { punch:.44, hit:.40, down:2.8 };
const reach=1.26, lockRange=4.75, partySize=4;
const PI=Math.PI, turn=2*PI;
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const face=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z);
const wrap=y=>Math.atan2(Math.sin(y),Math.cos(y));
const front=(angle,from,to)=>Math.cos(angle-face(from,to));
const stepTo=(p,yaw,d)=>({x:p.x-Math.sin(yaw)*d,z:p.z-Math.cos(yaw)*d});
const person=b=>b.kind==='person' && b.id!=='player';
const idle=()=>({action:'idle',side:1,phase:0,weight:1,speed:0});
const action=(kind,now,side,target=null)=>({kind,now,side,target,contact:false});
const elapsed=(move,now)=>(now-move.now)/duration[move.kind];
function sample(move,now,side,guarding=false,speed=0) {
  if(move) return {action:move.kind,side:move.side,phase:Math.min(1,elapsed(move,now)),weight:1,speed};
  return {action:guarding?'guard':'idle',side,phase:0,weight:speed>1.9?.52:1,speed};
}

// Block contact through the broadside or either end of a car or parked bike.
// Both endpoints of a punch have already passed their own footprint checks.
function blockedByVehicle(a,b,bodies) {
  for(const body of bodies) {
    if(body.kind==='person'||body.id==='player')continue;
    const s=Math.sin(body.heading), c=Math.cos(body.heading);
    if(gap(a,body)>body.radius+body.halfSegment+reach+.3)continue;
    let start=0, end=1;
    const x=a.x-body.x, z=a.z-body.z, dx=b.x-a.x, dz=b.z-a.z;
    for (const [origin,delta,limit] of [
      [x*c-z*s,dx*c-dz*s,body.radius*.94],
      [x*s+z*c,dx*s+dz*c,body.radius*.83+body.halfSegment],
    ]) {
      if(Math.abs(delta)<1e-8) {
        if(Math.abs(origin)>limit) {end=-1;break;}
      } else {
        const near=(-limit-origin)/delta, far=(limit-origin)/delta;
        start=Math.max(start,Math.min(near,far));
        end=Math.min(end,Math.max(near,far));
      }
    }
    if(end>=start)return true;
  }
  return false;
}

export function createStreetFight({crowd,street,life,extra,movement,onEvent}) {
  const owners=[street,life,...(Array.isArray(extra)?extra:[extra])].filter(Boolean);
  const rivals=new Map(), cooling=new Map();
  let now, clock, side, health, move, pose, guarding, button, queued, approach, targetId;
  let wake, fightUntil, lastDamage, nextReply, formationAt, serial, records, last, theft;
  const engaged=()=>rivals.size!==0;
  const active=()=>!!(pose||approach||engaged());
  function publish(type,source,target,point,hand=1,damage=0) {
    last={type,source,target,x:point.x,z:point.z,side:hand,damage,time:clock};
    onEvent?.({...last});
  }
  function clearInput() {
    queued=approach=null;
    button=guarding=false;
  }
  function release(id) {
    const f=rivals.get(id);
    if(!f)return;
    f.owner.setFight(id,null);
    rivals.delete(id);
    if(targetId===id)targetId=null;
  }
  function disengage() {
    clearInput();
    for (const id of rivals.keys())release(id);
    if(move?.kind==='down')health=100;
    fightUntil=0;
    theft=pose=move=targetId=null;
  }
  function reset() {
    disengage();
    cooling.clear();
    now=clock=wake=serial=nextReply=formationAt=0;
    lastDamage=-100;
    last=null;side=-1;health=100;
    records={punches:0,hits:0,taken:0,blocks:0,knockdowns:0,defeats:0};
  }
  function punch(id,heading) {
    if (move?.kind==='down' || queued || approach) return false;
    // A single buffered follow-up is enough even under a rapid stream of clicks.
    if(move && elapsed(move,now)<.34)return false;
    queued={id,heading};
    return true;
  }
  function guard(value) {
    button=!!value;
    if(button)queued=approach=null;
  }
  function provoke(id) {
    theft={id};
    return true;
  }
  function claim(body,wait) {
    if(!body || !person(body) || (cooling.get(body.id)??0)>now)return;
    if(rivals.has(body.id))return rivals.get(body.id);
    const command={x:body.x,z:body.z,heading:body.heading||0,speed:0,pose:idle()};
    for(const owner of owners) {
      if(!owner.setFight?.(body.id,command))continue;
      const f={id:body.id,owner,body:command,move:null,health:100,hand:serial%2?-1:1,
        index:serial++,ready:now+wait,next:now+wait+.31,limit:now+12,slot:null};
      rivals.set(f.id,f);
      return f;
    }
  }
  function rally(center,people,wanted) {
    const helpers=people.filter(b=>!rivals.has(b.id) && gap(center,b)<15 &&
      crowd.staticClear(center,b,.02));
    const score=b=>gap(center,b)-(b.id.startsWith('guard-')?2.2:0);
    helpers.sort((a,b)=>score(a)-score(b));
    for (const b of helpers) {
      if (rivals.size>=wanted) break;
      claim(b,.27+.16*rivals.size);
    }
  }
  function challenge(player,people) {
    const victim=people.find(b=>b.id===theft.id && gap(player,b)<22);
    if(victim)claim(victim,.1);
    rally(victim??player,people,3);
    theft=null;
    if(!rivals.size)return;
    targetId=victim?.id??rivals.keys().next().value;
    publish('provoke',targetId,'player',player);
  }
  function canTouch(a,b,bodies) {
    return gap(a,b)<=reach && crowd.staticClear(a,b,.025) && !blockedByVehicle(a,b,bodies);
  }
  function movePlayer(player,dx,dz) {
    const p=movement?.walk(player,dx,dz) ?? crowd.resolve('player',player,dx,dz);
    if(!crowd.staticClear(player,p,.31))return 0;
    const distance=gap(player,p);
    player.x=p.x;player.z=p.z;
    crowd.set('player',player,{heading:player.heading});
    return distance;
  }
  // The normal walking fan covers gentle deviations. A parked vehicle can
  // block every one of those directions. In that case follow its tangent
  // toward the nearer free end, keeping a consistent side past its corner.
  function detour(f,goal,amount,obstacle) {
    const p=f.body, yaw=face(p,goal);
    if (now>=(f.followUntil??0)) {
      f.turn=f.index%2?1:-1;
      if(obstacle?.halfSegment) {
        const sin=Math.sin(obstacle.heading), cos=Math.cos(obstacle.heading);
        const end=Math.sign((p.x+goal.x-2*obstacle.x)*sin+(p.z+goal.z-2*obstacle.z)*cos)||1;
        f.turn=end*Math.sign(Math.sin(yaw-obstacle.heading)) || f.turn;
      }
    }
    for(const side of [f.turn,-f.turn]) {
      for(const offset of [1.33,1.59,1.85,2.21]) {
        const to=stepTo(p,yaw+offset*side,amount);
        const q=crowd.resolve(f.id,p,to.x-p.x,to.z-p.z);
        if(gap(p,q)<amount*.74||!crowd.staticClear(p,q,.32))continue;
        f.turn=side; f.followUntil=now+.7;
        return q;
      }
    }
    return p;
  }
  function step(f,goal,amount,bodies) {
    const p=f.body, d=gap(p,goal);
    if(d<.006||amount<=0)return 0;
    const k=Math.min(1,amount/d);
    const dx=(goal.x-p.x)*k, dz=(goal.z-p.z)*k;
    let next=crowd.resolve(f.id,p,dx,dz);
    if (bodies && d>.45 && next.hitId && gap(next,p)<amount*.84)
      next=detour(f,goal,amount,bodies.find(b=>b.id===next.hitId));
    else if(gap(next,p)<amount*.25 || !crowd.staticClear(p,next,.32))
      next=crowd.stepToward(f.id,p,goal,amount);
    if(!crowd.staticClear(p,next,.32))return 0;
    const distance=gap(p,next);
    p.x=next.x;p.z=next.z;
    return distance;
  }
  function swing(player,id,yaw) {
    targetId=id??null;
    approach=null;
    player.heading=yaw;
    side=-side;
    move=action('punch',now,side,targetId);
    fightUntil=now+1.25;
    records.punches++;
    publish('swing','player',targetId,player,side);
  }
  function prepare(player,people,heading) {
    const {id,heading:aim}=queued;
    queued=null;
    const yaw=Number.isFinite(aim)?aim:heading;
    const goal=id===undefined ? people.filter(b=>gap(player,b)<2.1 &&
      front(yaw,player,b)>.34 && crowd.staticClear(player,b,.03))
      .sort((a,b)=>gap(a,player)-gap(b,player))[0] : people.find(b=>b.id===id);
    if(goal && gap(player,goal)<lockRange && crowd.staticClear(player,goal,.03) &&
      rivals.get(goal.id)?.move?.kind!=='down') {
      targetId=goal.id;
      approach={id:goal.id,expires:now+1.84};
    } else swing(player,null,yaw);
  }
  function closeIn(player,people,moving,dt) {
    const goal=people.find(b=>b.id===approach.id);
    if(!goal || gap(goal,player)>lockRange+.5 || !crowd.staticClear(player,goal,.025)) {
      approach=targetId=null;
      return 0;
    }
    const yaw=face(player,goal), d=gap(goal,player);
    if(d<1.02 || now>=approach.expires) {swing(player,goal.id,yaw);return 0;}
    if(moving) {
      if(d<=reach) swing(player,goal.id,yaw);
      else approach=targetId=null;
      return 0;
    }
    player.heading+=wrap(yaw-player.heading)*(1-Math.exp(-17*dt));
    const goalStep=stepTo(player,yaw,Math.min(dt*3.26,d-.96));
    let advanced=movePlayer(player,goalStep.x-player.x,goalStep.z-player.z);
    if (advanced<.002 && d>reach) {
      const around=crowd.stepToward('player',player,goal,dt*2.45);
      advanced+=movePlayer(player,around.x-player.x,around.z-player.z);
    }
    if(advanced<.002 && d<=reach)swing(player,goal.id,yaw);
    return advanced/dt;
  }
  function hitOpponent(player,bodies,people) {
    const target=people.filter(b=>rivals.get(b.id)?.move?.kind!=='down' &&
      front(player.heading,player,b)>.67 && canTouch(player,b,bodies))
      .sort((a,b)=>gap(player,a)-gap(player,b)).at(0);
    if (!target)return;
    // Never redirect an aimed click around a corner or into a neighbouring person.
    if(move.target && target.id!==move.target)return;
    if(!rivals.has(target.id) && rivals.size>=partySize) {
      const distant=[...rivals.values()].filter(f=>f.move?.kind!=='down')
        .sort((a,b)=>gap(b.body,player)-gap(a.body,player))[0];
      if(!distant)return;
      release(distant.id);
    }
    const f=claim(target,.14);
    if(!f)return;
    targetId=f.id;
    const p=f.body;
    p.heading=face(p,player);
    const damage=34;
    f.health=Math.max(0,f.health-damage);
    f.move=action(f.health?'hit':'down',now,move.side);
    f.next=Math.max(f.next,now+.47);
    records.hits++;
    if(!f.health)records.knockdowns++;
    // Move through the same swept discs and static obstacles as walkers.
    const recoil=stepTo(p,p.heading,-.16);
    step(f,recoil,.16);
    crowd.set(f.id,p);
    publish('hit','player',f.id,p,move.side,damage);
    if(!f.health)publish('down','player',f.id,p,move.side);
    for (const rival of rivals.values()) rival.limit=now+12;
    rally(p,people,records.hits===1?3:partySize);
  }
  function hitPlayer(player,f,bodies) {
    const p=f.body;
    if(move?.kind==='down'||now<wake || !canTouch(p,player,bodies) || front(p.heading,p,player)<.57)return;
    const blocked=guarding && front(player.heading,player,p)>.08;
    if(blocked) {
      records.blocks++;
      publish('block',f.id,'player',player,f.hand);
      wake=now+.28;
      return;
    }
    const damage=12+(f.index%3);
    health=Math.max(0,health-damage);
    targetId=f.id;approach=null;
    if(!health) {
      records.defeats++;
      clearInput();
    }
    player.heading=face(player,p);
    move=action(health?'hit':'down',now,f.hand);
    lastDamage=now;wake=now+.53;
    records.taken++;
    const end=stepTo(player,player.heading,-.137);
    movePlayer(player,end.x-player.x,end.z-player.z);
    publish('hit',f.id,'player',player,f.hand,damage);
    if(!health)publish('down',f.id,'player',player,f.hand);
  }

  // Assign free standing points around the rider instead of steering every
  // responder at one centre. Require a full shoulder of clearance from walls.
  function form(player) {
    const taken=[];
    for(const f of rivals.values()) {
      if(f.move?.kind==='down')continue;
      let best=Infinity, chosen=null;
      for(let i=0;i<16;i++) {
        const yaw=i*turn/16;
        if(taken.some(a=>Math.abs(wrap(a-yaw))<.95))continue;
        const q=stepTo(player,yaw,1.04);
        if(!crowd.staticClear(player,q,.12) || !crowd.staticClear(q,q,.32))continue;
        const score=gap(f.body,q)+(f.slot===yaw?-.43:0)+(crowd.canPlace(f.id,q)?0:1.26);
        if(score<best){best=score;chosen=yaw;}
      }
      f.slot=chosen;
      if(chosen!==null)taken.push(chosen);
    }
  }
  function act(f,player,bodies,dt,driving) {
    const p=f.body, d=gap(p,player);
    p.speed=0;
    if(f.move && elapsed(f.move,now)>=1) {
      if(f.move.kind==='down') {
        cooling.set(f.id,now+13);
        release(f.id);
        return;
      }
      f.move=null;
    }
    if(f.move?.kind!=='down' && (d>19 || now>f.limit)) {
      release(f.id);return;
    }
    if(f.move?.kind==='punch' && !f.move.contact && elapsed(f.move,now)>=PUNCH_CONTACT) {
      f.move.contact=true;
      if(!driving)hitPlayer(player,f,bodies);
    }
    if(!f.move && now>=f.ready && move?.kind!=='down') {
      const yaw=face(p,player);
      const goal=driving || f.slot===null ? player : stepTo(player,f.slot,1.04);
      const angle=d>1.84 && !driving ? face(p,goal) : yaw;
      p.heading+=wrap(angle-p.heading)*(1-Math.exp(-16*dt));
      const inPosition=!driving && d<1.18 && canTouch(p,player,bodies);
      if(inPosition && now>=nextReply && now>=f.next && front(p.heading,p,player)>.81) {
        f.hand=-f.hand;
        f.move=action('punch',now,f.hand,'player');
        nextReply=now+.68;
        f.next=now+1.65+(f.index%3)*.08;
        publish('swing',f.id,'player',p,f.hand);
      } else if(!inPosition || gap(goal,p)>.46) {
        const yielding=driving ? crowd.giveWay(f.id,p,dt*1.9) : null;
        const advance=Math.min(2.85,1.6+d*.76)*dt;
        const next=yielding ?? goal;
        p.speed=step(f,next,advance,driving ? null : bodies)/dt;
      }
    }
    p.pose=sample(f.move,now,f.hand,false,p.speed);
    crowd.set(f.id,p);
  }
  function update(player,dt,{enabled=true,driving=false,heading=player.heading,moving=false}={}) {
    if(!(dt>0) || !Number.isFinite(dt))return;
    now+=dt;clock=Number.isFinite(player.time)?player.time:now;
    if(!engaged() && now-lastDamage>3)health=Math.min(100,health+dt*12);
    if(!enabled&&!driving) {disengage();return;}
    if(driving) {
      clearInput();move=pose=null;fightUntil=0;
    }
    if(!engaged()&&!queued&&!theft&&!button&&!approach&&!move&&now>=fightUntil) {
      pose=null;targetId=null;return;
    }
    const bodies=crowd.snapshot(),people=bodies.filter(person);
    if(theft)challenge(player,people);
    if(move && elapsed(move,now)>=1) {
      if(move.kind==='down') {
        disengage();health=100;
        publish('recover','player',null,player);
        return;
      }
      move=null;
    }
    if(queued&&!move&&!driving)prepare(player,people,heading);
    const speed=approach?closeIn(player,people,moving,dt):0;
    if(move?.kind==='punch' && !move.contact && elapsed(move,now)>=PUNCH_CONTACT) {
      move.contact=true;
      hitOpponent(player,bodies,people);
    }
    guarding=button&&!move&&!approach&&!driving;
    if(guarding && !moving) player.heading+=wrap(heading-player.heading)*(1-Math.exp(-22*dt));
    if(engaged()) {
      if(!driving&&now>=formationAt) {form(player);formationAt=now+.31;}
      for(const f of rivals.values())act(f,player,bodies,dt,driving);
      if(!engaged())publish('escape','player',null,player);
    }
    pose=driving || (!engaged()&&!approach&&!move&&!guarding&&now>=fightUntil) ? null :
      sample(move,now,side,guarding,speed);
  }
  function stats() {
    return {active:active(),down:move?.kind==='down',guarding,health,pose:pose&&{...pose},targetId,
      opponents:[...rivals.values()].map(({body,id,health})=>({id,health,...body,pose:{...body.pose}})),
      ...records,last:last&&{...last}};
  }
  reset();
  return {update,reset,clearInput,disengage,punch,guard,provoke,stats,
    get active(){return active();},get engaged(){return engaged();},
    get locked(){return !!(move||approach);},get down(){return move?.kind==='down';},
    get pose(){return pose;},get guarding(){return guarding;},get health(){return health;}};
}
