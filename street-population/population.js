import { Frustum, Group, Matrix4, Sphere, Vector3 } from 'three';
import { createCharacter } from '../character-model.js';
import { createCasting } from '../cast.js';
import { createAccessories, socketRig } from './carry.js';
import { createStrideAtlas } from './stride-atlas.js';
import { shopCustomers, sidewalkRoutes, randomFor } from './sidewalks.js';

const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const facing=(a,b)=>Math.atan2(a.x-b.x,a.z-b.z);
const roles=['shopper','student','commuter','tourist','runner','coffee','phone','worker','neighbour'];
const normalDetail=7;
const physicsRange=32, drawRange=114;

function basePaths(district,crowd) {
  if(district) return district.walkerPaths.filter(({a,b})=>gap(a,b)>.1).map(({a,b},seed)=>({
    a,b,phase:seed*.067,speed:.65+seed%3*.09,
  }));
  // Existing delivery-stop foot traffic remains present even away from the
  // viewer. The travelling courier and the shopkeepers need to avoid it too.
  const paths=[];
  for (const [x,z,length,horizontal] of [[9.6,24,13],[-9.6,-34,18],[-50.4,82,12],[83,69.6,16,true],[129.6,-91,15]]) {
    for (let i=0;i<2;i++) {
      const side=i*(crowd ? .58 : .46), seed=paths.length;
      const point=d=>({x:x+(horizontal?d:side),z:z+(horizontal?side:d)});
      paths.push({a:point(-length/2),b:point(length/2),phase:i*.41+seed*.067,speed:.65+seed%3*.09});
    }
  }
  return paths;
}

function residents(route,index) {
  const {a,b,t,length}=route, r=randomFor(index+31);
  const phase=.05+randomFor(index+37)*.9;
  const start={x:route.x,z:route.z};
  const side=r<.5 ? -1 : 1;
  const role=roles[Math.floor(randomFor(index+52)*roles.length)];
  const speed=role==='runner' ? 2.55+randomFor(index+1)*.73 : .88+.61*randomFor(index+4);
  const pace=route.friend ? 1.1+r*.25 : speed;
  if(route.social) {
    const home=dir=>({x:route.x+t.x*dir*.69,z:route.z+t.z*dir*.69});
    return [ {a,b,home:home(-1),face:home(1),role:'neighbour',phase,speed:1.08},
      {a,b,home:home(1),face:home(-1),role:index%2?'student':'commuter',phase,speed:1.14} ];
  }
  if(route.friend) return [
    {a,b,phase,speed:pace,role:'shopper'},
    {...route.friend,phase,speed:pace,role:index%2?'student':'tourist'},
  ];
  if(length<3.25) {
    const face={x:start.x+t.z*side,z:start.z-t.x*side};
    return [{a,b,home:start,face,role:index%2?'phone':'tourist',phase,speed:1.04}];
  }
  return [{a,b,role,phase,speed}];
}

export function createStreetPopulation(root,options) {
  const {crowd,district,camera}=options;
  let maxDetail=normalDetail;
  function setDetail(high){maxDetail=high?13:normalDetail;}
  const frustum=new Frustum(), clip=new Matrix4(), region=new Sphere();
  const point=new Vector3();
  const lines=basePaths(district,crowd);
  lines.push(...shopCustomers(options,lines));
  const publicSpace=options.locations.length || district;
  const routes=publicSpace ? sidewalkRoutes({...options,walkways:lines}) : [];
  const actors=[], detailCandidates=[], visible=[], retired=[];
  const casting=createCasting(district?.region??'qinghe');
  const height=(x,z)=>district ? district.groundHeight(x,z) : x>=188 ? .029 :
    Math.min(Math.abs(x-60*Math.round(x/60)),Math.abs(z-60*Math.round(z/60)))<=7.5 ? .034 : .165;
  function add(line,regular=false) {
    const {a,b,phase,speed}=line;
    const seed=actors.length;
    const role=line.role ?? roles[seed%roles.length];
    const group=new Group(), proxy=new Group();
    group.name='pedestrian-'+seed;
    group.userData.activity=role;
    proxy.name='walking-silhouette';
    group.add(proxy);
    root.add(group);
    const p=phase%1, t=p<.5 ? p*2 : (1-p)*2;
    const start=line.home ?? {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};
    const identity=casting.choose(group.name,role,start);
    const person={...line,...identity,seed,role,group,proxy,regular,start,speed,
      detail:null,joints:null,outbound:p<.5,phase,sockets:[new Vector3(),new Vector3(),new Vector3()]};
    actors.push(person);
    return person;
  }
  for(const line of lines)add(line,true);
  for (const [index,route] of routes.entries()) {
    const [first,second]=residents(route,index).map(line=>add(line));
    if(second) {first.partner=second;second.partner=first;}
  }
  const variety=casting.stats();
  const atlas=createStrideAtlas(root,actors.length);
  const gear=createAccessories(root,actors.length);
  const byId=new Map(actors.map(w=>[w.group.name,w]));

  // Keep the same person, rig and crowd id throughout an encounter. Save a
  // sparse path back to the pavement so a chase around a corner cannot make
  // the walker cut through a shop on the next distant-LOD update.
  function setFight(id,control) {
    const w=byId.get(id);
    if (!w || (control && (!w.placed || w.fight))) return false;
    if (control) {
      const {x,z}=w.group.position;
      w.trail ??= [];
      w.trail.push({x,z});
      w.speaking=w.pausing=w.canopy=false;
      w.unfold=0;
      w.watchingSince=null;
    } else {
      w.waitUntil=0;
      w.velocity=w.stride=0;
    }
    w.fight=control;
    return true;
  }

  function retire(w) {
    if(w.proxy.parent===w.group) return;
    w.detail.group.removeFromParent();
    w.group.add(w.proxy);
    if(w.regular) return;
    retired.push(w);
    if(retired.length>12) {
      const old=retired.shift();
      old.joints=null;
      old.detail.dispose();
      old.detail=null;
    }
  }
  function activate(w) {
    if (w.proxy.parent!==w.group) return;
    const i=retired.indexOf(w);
    if (i>=0) retired.splice(i,1);
    if(!w.detail) {
      w.detail=createCharacter({role:'civilian',variant:w.variant,profile:w.profile,palette:w.palette});
      w.detail.group.name='walking-civilian';
      w.joints=socketRig(w.detail);
    }
    w.proxy.removeFromParent();
    w.group.add(w.detail.group);
    w.detail.secondaryMotion?.reset();
  }
  function place(w) {
    const p=w.group.position;
    if(crowd) {
      const start=crowd.resolve(w.group.name,p,0,0);
      if(!w.regular && (gap(start,p)>.75 || !crowd.staticClear(start,start,.32) ||
        !crowd.canPlace(w.group.name,start))) return false;
      p.set(start.x,height(start.x,start.z),start.z);
      crowd.set(w.group.name,p);
    }
    w.placed=true;
    return true;
  }
  function reset() {
    for(const w of actors) {
      retire(w);
      w.fight=w.trail=null;
      crowd?.remove(w.group.name);
      const {x,z}=w.start;
      w.group.position.set(x,height(x,z),z);
      w.outbound=w.phase%1<.5;
      w.group.rotation.y=facing(w.start,w.face ?? (w.outbound?w.b:w.a));
      w.travelled=w.stride=w.waitUntil=w.stoppedSeconds=w.unfold=0;
      w.watchingSince=null;
      w.checked=false;
      w.clear=false;
      w.placed=w.inRange=false;
      w.pausing=w.speaking=w.canopy=false;
      w.group.visible=w.regular;
      if(w.regular)place(w);
    }
    visible.length=detailCandidates.length=0;
    atlas.begin();atlas.end();
    gear.begin();gear.end();
  }

  function move(w,now,dt,witness,rain) {
    const {group,role}=w, p=group.position;
    if (w.fight) {
      const {x,z,heading,speed}=w.fight;
      const previous=w.trail.at(-1);
      if(gap(w.fight,previous)>.65) {
        // Collapse clear straight sections, but preserve corners.
        if(w.trail.length>1 && crowd.staticClear(w.trail.at(-2),w.fight,.33)) w.trail.pop();
        w.trail.push({x,z});
      }
      p.set(x,height(x,z),z);
      group.rotation.y=heading;
      w.velocity=speed;
      w.travelled+=speed*dt;
      return;
    }
    while(w.trail?.length && gap(w.trail.at(-1),p)<.11) w.trail.pop();
    if(w.trail && !w.trail.length) w.trail=null;
    const ox=p.x, oz=p.z;
    const sees=witness && gap(witness,p)<(w.watchingSince===null?8:10) &&
      (crowd ? crowd.staticClear(p,witness,0) : !district || district.clearSegment(p,witness,0));
    let target=w.trail?.at(-1) ?? w.home ?? (w.outbound?w.b:w.a), yaw=group.rotation.y;
    const cover=rain>(.1+randomFor(w.seed)*.34) &&
      !['worker','runner','commuter','shopper','customer'].includes(role) && w.seed%4!==1;
    w.unfold=Math.min(1,Math.max(0,w.unfold+dt*(cover?2.3:-3.8)));
    w.canopy=w.unfold>0;
    const pace=w.speed*(rain>.35 && !cover ? 1.18 : 1);
    // Always observe current world positions when the player is nearby.
    // Movement is committed through the same swept discs as the rider.
    if(w.home && !crowd) {
      p.set(w.home.x,height(w.home.x,w.home.z),w.home.z);
    } else if(w.placed && crowd && dt>0) {
      const yielding=crowd.giveWay(group.name,p,dt*1.48);
      let next=yielding;
      if(!next && !sees && now>=w.waitUntil) {
        if(gap(target,p)<.08) {
          if(!w.home) {
            w.outbound=!w.outbound;
            if(!w.regular) w.waitUntil=now+(role==='tourist' ? 3.4 : role==='runner' ? .21 : .64+randomFor(w.seed)*1.9);
          }
        } else {
          const strolling=w.partner && gap(w.partner.group.position,p)>1.95;
          const scale=strolling && gap(w.partner.group.position,target)>gap(p,target) ? .54 : 1;
          next=crowd.stepToward(group.name,p,target,dt*pace*scale);
        }
      }
      if(next) {
        const d=gap(next,p);
        if(d>.0005) yaw=facing(p,next);
        p.set(next.x,height(next.x,next.z),next.z);
      }
    } else if(w.regular && !crowd) {
      const walkTime=(w.watchingSince??now)-w.stoppedSeconds;
      const cycle=(walkTime*w.speed/(gap(w.a,w.b)*2)+w.phase)%1;
      const factor=cycle<.5 ? cycle*2 : 2-cycle*2;
      const x=w.a.x+(w.b.x-w.a.x)*factor,z=w.a.z+(w.b.z-w.a.z)*factor;
      p.set(x,height(x,z),z);
      yaw=facing(cycle<.5?w.a:w.b,cycle<.5?w.b:w.a);
    } else if(dt>0 && !sees) {
      // Out of contact range keep the exact same uninterrupted journey.
      const d=gap(target,p);
      if (d<.08 && !w.home) w.outbound=!w.outbound;
      if(d>.001 && now>=w.waitUntil) {
        yaw=facing(p,target);
        const k=Math.min(1,dt*pace/d);
        p.x+=(target.x-p.x)*k;
        p.z+=(target.z-p.z)*k;
      }
    }
    const travelled=dt>0?Math.hypot(p.x-ox,p.z-oz):0;
    w.velocity=dt>0 ? Math.min(4,travelled/dt) : 0;
    w.travelled+=travelled;
    w.stride+=((w.velocity>.1?1:0)-w.stride)*(1-Math.exp(-dt*15));
    w.speaking=false;
    w.pausing=!sees && (!!w.home || now<w.waitUntil) && w.velocity<.1;
    if(sees) {
      w.watchingSince??=now;
      yaw=facing(p,witness);
    } else {
      if (w.watchingSince!==null) {
        w.stoppedSeconds+=now-w.watchingSince;
        w.watchingSince=null;
      }
      if(w.pausing && w.face) {
        yaw=facing(p,w.partner?.group.position ?? w.face);
        if(w.partner) w.speaking=Math.sin(now*1.65+5.3*w.phase)*(w.seed<w.partner.seed?1:-1)>.05;
        if(w.role==='customer')w.speaking=Math.sin(now*.84+w.seed)>.34;
      } else if(w.pausing) {
        yaw=facing(target,target===w.a?w.b:w.a)+(w.seed%2?1:-1)*.65;
      }
    }
    if(w.placed) crowd?.set(group.name,p,{speed:w.velocity,heading:yaw});
    group.rotation.y+=wrap(yaw-group.rotation.y)*(dt?1-Math.exp(-dt*10):1);
    w.proxy.rotation.x=Math.sin(w.travelled*6+w.phase*20)*.19*w.stride;
  }

  function update(now,position,witness,dt,rain) {
    detailCandidates.length=visible.length=0;
    if(camera) {
      clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(root.matrixWorld);
      frustum.setFromProjectionMatrix(clip);
    }
    for (const w of actors) {
      const d=position?gap(position,w.group.position):Infinity;
      if (!w.regular && d>drawRange) {
        if (w.placed) { crowd?.remove(w.group.name);w.placed=false; }
        retire(w);
        w.group.visible=w.inRange=false;
        continue;
      }
      if (!w.regular) {
        // Dynamic structures and parking racks are registered after the
        // layout pass, so validate the complete line before first use.
        if(!w.checked && crowd) {
          w.clear=crowd.staticClear(w.a,w.b,.36);
          w.checked=true;
        }
        if(w.checked && !w.clear) continue;
        if (!w.inRange) w.group.position.y=height(w.group.position.x,w.group.position.z);
        w.inRange=true;
        if(w.placed && d>physicsRange+5) { crowd?.remove(w.group.name); w.placed=false; }
        if(!w.placed && d<physicsRange && !place(w)) { w.group.visible=false;continue; }
      }
      move(w,now,dt,witness,rain);
      // The collision neighbourhood moves even when the camera looks away.
      // Keep a margin for shadows and the previous tick's camera transform.
      let inView=true;
      if (camera && d>6) {
        point.copy(w.group.position);
        point.y+=1;
        region.set(point,Math.max(4,d*.135));
        inView=frustum.intersectsSphere(region);
      }
      w.group.visible=inView && d<=drawRange;
      if(!w.group.visible) {retire(w);continue;}
      w.d=d;
      visible.push(w);
      const full=w.proxy.parent!==w.group;
      const radius=w.regular ? (full?33:26) : maxDetail>normalDetail ? (full?26:21) : (full?16:12.5);
      if(w.fight || d<radius) detailCandidates.push(w);
    }
    detailCandidates.sort((a,b)=>Number(!!b.fight)-Number(!!a.fight) ||
      a.d-(a.proxy.parent?0:2)-b.d+(b.proxy.parent?0:2));
    detailCandidates.length=Math.min(maxDetail,detailCandidates.length);
    atlas.begin();
    gear.begin();
    for(const w of visible) {
      if(detailCandidates.includes(w)) {
        activate(w);
        const motion=w.watchingSince!==null && now-w.watchingSince<.85 ? 'recoil' :
          w.velocity>2.12 ? 'run' : w.velocity>.08 ? 'walk' : w.speaking ? 'talk' : 'idle';
        w.detail.update(now+w.phase*3,{motion,intensity:w.speaking ? .98 : .8,speed:w.velocity,
          fight:w.fight?.pose,floorAt:w.fight?height:undefined,articulation:!w.fight?options.mouth?.(w.group.name):null,
          carrying:!w.fight && (w.role==='shopper'||w.role==='commuter'||w.role==='customer'||w.canopy) ? 1 : 0});
      } else {
        retire(w);
        atlas.draw(w,now);
      }
      if(!w.fight) gear.draw(w,now);
    }
    atlas.end();
    gear.end();
  }
  function stats() {
    return {
      variety:{...variety},detailBudget:maxDetail,
      residents:actors.length, visible:visible.length, articulated:detailCandidates.length,
      contactBodies:actors.filter(w=>w.placed).length,
      walking:visible.filter(w=>w.velocity>.12).length,
      talking:visible.filter(w=>w.speaking).length,
      umbrellas:visible.filter(w=>w.canopy).length,
      roles:[...new Set(visible.map(w=>w.role))],
    };
  }
  reset();
  return {reset,update,stats,setFight,setDetail};
}
