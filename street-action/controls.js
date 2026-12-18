import { Vector3, MathUtils } from 'three';
import { createStreetFight } from './fight.js';
import { createCarControl } from './cars.js';

// Project the occupied cylinder, including its apparent width. Use camera
// depth as a tiebreaker when two people overlap. Reach is tested again by
// the simulation at contact, so crossing a screen outline never does damage.
export function screenPeople(camera, player, bodies, floorAt, width, height) {
  const result=[];
  const top=new Vector3(), feet=new Vector3();
  camera.updateMatrixWorld();
  for (const body of bodies) {
    if(body.id==='player'||body.kind!=='person'||body.id.startsWith('fallen-'))continue;
    const distance=Math.hypot(player.x-body.x,player.z-body.z);
    if(distance>4.75)continue;
    const floor=floorAt(body.x,body.z);
    top.set(body.x,floor+1.82,body.z).project(camera);
    feet.set(body.x,floor,body.z).project(camera);
    if(top.z>1||top.z<0||feet.z>1||feet.z<0)continue;
    const x=width*(1+(top.x+feet.x)*.5)*.5;
    const y=height*(1-(top.y+feet.y)*.5)*.5;
    const h=height*(top.y-feet.y)*.5;
    const w=Math.max(25,h*.39+Math.abs(feet.x-top.x)*width*.5);
    if(h<=0||x+w<0||y+h<0||x-w>width||y-h>height)continue;
    result.push({id:body.id,x,y,w,h,distance,angle:Math.atan2(player.x-body.x,player.z-body.z)});
  }
  return result.sort((a,b)=>a.distance-b.distance);
}

export function pickPerson(people,x,y) {
  return people.find(p=>Math.abs(x-p.x)<p.w*.54 && Math.abs(y-p.y)<p.h*.53)??null;
}

export function createStreetAction(options) {
  const {streetPlay,street,crowd,life,scooters,movement,physics,camera,runtime,
    notify,english,element,state,resetView,phone,tour,getIncidents,audio}=options;
  const say=(cn,en)=>english?en:cn;
  const $=id=>document.getElementById(id);
  const carNames=english?{taxi:'Taxi',bus:'Bus',sedan:'Sedan',suv:'SUV',van:'Van'}:
    {taxi:'出租车',bus:'公交车',sedan:'轿车',suv:'SUV',van:'面包车'};
  const bikeNames=english?{home:'Alley Delivery',bay:'Bay Express',market:'Rush',loop:'Flash'}:
    {home:'青禾快送',bay:'海湾速递',market:'飞驰配送',loop:'闪送骑手'};
  const cars=createCarControl({...options,
    onDamage:(car,point,speed)=>getIncidents().strikeCar(car,point,speed),
    onTakeover:({driver,id})=>{
      streetPlay.reportIncident(driver??id,'vehicle');
      fight.provoke(driver);
    },
  });
  const outdoors=createStreetFight({crowd,street,life,movement,extra:cars,onEvent});
  const indoors=createStreetFight({crowd:tour.combat.crowd, street:tour.combat, movement:tour.combat.movement,onEvent});
  let fight=outdoors;
  function changeSpace(inside) {
    fight.disengage();
    indoors.reset();
    fight=inside?indoors:outdoors;
    damageAt=contactAt=-10;combo=0;feedback='';lock=null;
  }
  const actor=()=>tour.active?tour.player:state();
  const occupied=()=>tour.active?tour.combat.crowd:crowd;
  const ground=(x,z)=>tour.active?0:physics.floorAt(x,z);
  let damageAt=-10,contactAt=-10,combo=0,feedback='',lastSide=1,lock=null,reported=false;
  const nodes=[];
  for(let i=0;i<4;i++) {
    const bar=document.createElement('div');
    bar.className='rival-meter';bar.hidden=true;
    bar.append(document.createElement('i'));
    $('street-meters').append(bar);nodes.push(bar);
  }
  function fx(type) {
    const ctx=audio();
    if(!ctx || ctx.state!=='running')return;
    const osc=ctx.createOscillator(),gain=ctx.createGain();
    const swing=type==='swing', block=type==='block',t=ctx.currentTime;
    osc.type=swing?'triangle':block?'square':'sine';
    osc.frequency.setValueAtTime(swing?320:block?165:122,t);
    osc.frequency.exponentialRampToValueAtTime(swing?124:block?65:32,t+.102);
    gain.gain.setValueAtTime(.0001,t);
    gain.gain.exponentialRampToValueAtTime(swing?.017:block?.028:.159,t+.009);
    gain.gain.exponentialRampToValueAtTime(.0001,t+.15);
    osc.connect(gain).connect(ctx.destination);osc.start(t);osc.stop(t+.162);
    osc.onended=()=>{osc.disconnect();gain.disconnect();};
  }
  function onEvent(e) {
    const p=state();
    if(e.type==='swing') {fx('swing');return;}
    if(e.type==='hit'||e.type==='block') {
      const incoming=e.target==='player';
      if(e.type==='block') {
        feedback=say('格挡','BLOCK');combo=0;
      } else if(incoming) {
        damageAt=p.time;lastSide=e.side;
        feedback=say('受击','HIT');combo=0;
      } else {
        if(!reported) {
          streetPlay.reportIncident(tour.active?tour.place.id+'/'+e.target:e.target,'fight');
          reported=true;
        }
        combo=p.time-contactAt<1.12?combo+1:1;
        feedback=combo>1?combo+say(' 连击',' HIT COMBO'):say('命中','CONTACT');
      }
      contactAt=p.time;
      fx(e.type);
      if(e.type==='hit')runtime.impact('clash',p,{point:{x:e.x,y:ground(e.x,e.z)+1.36,z:e.z}});
      $('toast').classList.remove('show');
    } else if(e.type==='down') {
      feedback=e.target==='player'?say('倒地 · 正在起身','Getting back up'):say('对方倒地','Knockdown');
      contactAt=p.time;
    } else if(e.type==='recover') {
      notify(say('已起身','Back up'),say('可以继续行动，订单和车辆都保留了。','Your shift and vehicles are still here.'),2.4);
    }
  }
  function available() {
    return state()?.mode==='playing'&&!phone.isOpen&&!streetPlay.active&&!getIncidents()?.active;
  }
  function targets() {
    if(!available()||cars.active)return [];
    const rect=element.getBoundingClientRect();
    const people=occupied().snapshot().filter(b=>b.kind==='person'&&occupied().staticClear(actor(),b,.025));
    return screenPeople(camera,actor(),people,ground,rect.width,rect.height);
  }
  function punchAt(x,y,angle) {
    if (!available()||cars.active||fight.down)return false;
    const rect=element.getBoundingClientRect();
    const target=pickPerson(targets(),x-rect.left,y-rect.top);
    const p=state();
    if(!streetPlay.onFoot) {
      if(!target||Math.abs(p.speed)>2.4||p.cruise)return false;
      if(!streetPlay.stand())return false;
    }
    if(target)lock=target.id;
    return fight.punch(target?.id,target?.angle??angle);
  }
  function guard(held) {
    if(!held || (available()&&streetPlay.onFoot&&!cars.active)) fight.guard(held);
  }
  function vehicle(kind) {
    if (!available()||tour.active||fight.locked)return false;
    const p=state();
    if(!streetPlay.onFoot) {
      notify(say('先下车','Dismount first'),say('停稳后按 G，再走到另一辆车旁。','Stop, press G and walk over to the vehicle.'),2);
      return false;
    }
    if(kind==='car') {
      const driving=cars.active, candidate=cars.nearby(p);
      if(!cars.toggle(p)) {
        if(!driving)notify(say('靠近车门','Get closer'),say('走到停稳或慢行的汽车侧面，按 X。','Press X beside a stopped or slow-moving car.'),2);
        return false;
      }
      if(!driving)notify(carNames[cars.variant],candidate?.occupied?
        say('司机下车了。WASD 驾驶，空格刹车，X 下车。','Driver displaced. WASD drive · Space brake · X exit.'):
        say('已上车，按 X 可下车。','Back in the car. Press X to exit.'),2.7);
    } else {
      if(cars.active)return false;
      const bike=scooters.switchTo(p,streetPlay,street.mobile,movement);
      if(!bike) {
        notify(say('无法上车','Scooter unavailable'),say('靠近同行的车，等车旁空出来后按 Z。','Move close to a courier scooter with room beside it. Press Z.'),2.6);
        return false;
      }
      if(bike.first) {
        streetPlay.reportIncident(bike.owner,'vehicle');
        fight.provoke(bike.owner);
      }
      notify(bikeNames[bike.id],bike.first?say('你抢走了同行的车。原车还在停车处。','Scooter taken. Your previous ride is still parked.'):
        say('换车成功。','Switched scooters.'),2.5);
    }
    resetView(p.heading);return true;
  }
  function update(dt,heading,moving) {
    const p=actor(), driving=cars.active||!streetPlay.onFoot;
    if(tour.active)p.time=state().time;
    const playing=available();
    fight.update(p,dt,{enabled:playing&&!driving,driving:driving&&playing,heading,moving});
    if(!fight.active){lock=null;reported=false;}
  }
  const point=new Vector3();
  function frame() {
    const p=actor(), show=available(), live=show&&fight.active;
    if(cars.active) {
      const speed=String(Math.round(Math.abs(p.speed)*3.6)).padStart(2,'0');
      if($('speed').textContent!==speed)$('speed').textContent=speed;
    }
    document.body.classList.toggle('in-fight',fight.active);
    const onFoot=streetPlay.onFoot&&!cars.active;
    const foot=show&&onFoot;
    const time=state().time;
    const status=live?fight.stats():null;
    const opponents=status?.opponents??[];
    $('street-bout-hud').hidden=!live;
    $('fight-hint').hidden=!foot||fight.engaged||tour.active;
    $('damage-pulse').style.opacity=show?String(.68*MathUtils.clamp(1-(time-damageAt)*2.7,0,1)):'0';
    if(live) {
      const label=fight.down?say('倒地 · 正在起身','Getting up'):fight.guarding?say('防守中','Guarding'):
        time-contactAt<.88?feedback:!onFoot?say('有人追你','In pursuit'):say('街头冲突','Street fight');
      $('fight-instruction').textContent=onFoot?
        say('左键出拳　右键按住格挡　Shift 跑开','Click to punch · Hold right button to guard · Shift to run'):
        cars.active?say('WASD 驾驶　空格刹车　X 下车','WASD drive · Space brake · X exit'):
          say('WASD 骑行　空格刹车　G 下车','WASD ride · Space brake · G dismount');
      $('fight-result').textContent=label;
      $('fight-health').style.transform='scaleX('+(fight.health/100)+')';
      $('fight-count').textContent=opponents.filter(o=>o.health>0).length+say(' 人',' nearby');
      $('fight-vital').textContent=Math.ceil(fight.health);
      $('damage-pulse').classList.toggle('from-left',lastSide<0);
      $('street-bout-hud').classList.toggle('defending',fight.guarding);
    }
    for(let i=0;i<nodes.length;i++) {
      const foe=opponents[i],node=nodes[i];
      node.hidden=true;
      if(!foe || !foe.health || !onFoot || Math.hypot(foe.x-p.x,foe.z-p.z)>13)continue;
      if(!occupied().staticClear(p,foe,.012))continue;
      point.set(foe.x,ground(foe.x,foe.z)+1.99,foe.z).project(camera);
      if(point.z<=0||point.z>=1||Math.abs(point.x)>.99||Math.abs(point.y)>.94)continue;
      node.hidden=false;
      node.style.left=(50+50*point.x)+'%';node.style.top=(50-50*point.y)+'%';
      node.classList.toggle('selected',foe.id===(status.targetId??lock));
      node.classList.toggle('swing',foe.pose?.action==='punch');
      node.firstChild.style.transform='scaleX('+(foe.health/100)+')';
    }
  }
  function refresh() {
    const p=state(), ready=available()&&!tour.active&&streetPlay.onFoot&&!fight.down;
    const car=ready?cars.nearby(p):null;
    const scooter=ready&&!cars.active?scooters.nearby(p,street.mobile):null;
    $('use-car').hidden=!(ready&&(cars.active||car));
    $('use-bike').hidden=!scooter;
    $('car-action').textContent=cars.active?say('下车','Exit car'):car?
      (car.occupied?say('抢','Take '):say('上','Drive '))+carNames[car.variant]:'';
    $('bike-action').textContent=scooter?(scooter.claimed?say('换乘','Ride '):say('抢','Take '))+bikeNames[scooter.id]:'';
    document.body.classList.toggle('in-car',cars.active);
    document.body.classList.toggle('in-fight',fight.active);
    if(cars.active){
      $('ride-status').textContent=carNames[cars.variant]+say(' · 手动驾驶',' · Manual drive');
      $('mount-label').textContent=say('下车','Get out');
    }
  }
  function reset() {
    outdoors.reset();indoors.reset();fight=outdoors;cars.reset();
    lock=null;combo=0;damageAt=contactAt=-10;feedback='';reported=false;
  }
  function dispose(){fight.disengage();cars.dispose();}
  return {get fight(){return fight;},cars,punchAt,guard,targets,vehicle,update,refresh,frame,changeSpace,available,reset,dispose};
}
