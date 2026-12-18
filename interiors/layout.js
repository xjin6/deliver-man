// Each entrance keeps its real street anchor. The walkable rooms use their
// own metre-based coordinate space with the entrance always facing north.
export const roomBounds = { x: 5.25, z: 5.7, ceiling: 3.55 };
const floorNumbers = { c1:3, c2:6, c3:8, c4:2 };
export function roomPlan(place, upper = false) {
  const shop = place.type === 'restaurant';
  if (shop && upper) throw Error('Shop has no upper landing');
  const plan = {
    area: shop ? 'shop' : upper ? 'flat' : 'lobby',
    floor: upper ? floorNumbers[place.id] ?? 3 : 1,
    variant: place.variant ?? (Number(place.id.slice(-1)) || 1),
    spawn: { x:0, z:3.4 }, fixtures:[], people:[],
    lift: shop ? null : { x:0, z:upper ? 5.35 : -5.25 },
    service: shop ? { x:0, z:-1.95 } : upper ? { x:0, z:-.3 } : { x:-1.55, z:-3.5 },
  };
  function fixture(kind, x, z, w, d, height, style) {
    plan.fixtures.push({kind, x, z, w, d, height, style});
  }
  function person(role, x, z, yaw) { plan.people.push({role,x,z,yaw}); }
  if (shop) {
    fixture('counter', 0,-2.36,6.2,.86,1.08);
    fixture('pantry',0,-5.29,9.55,.78,2.22);
    fixture('fridge',4.48,-3.82,1.22,.88,2.11);
    for (const x of [-3.40,3.40]) for (const z of [.02,2.84]) {
      if(plan.variant===2) {
        const side=Math.sign(x);
        fixture('banquette',side*4.56,z,1.08,2.53,1.12,side);
        fixture('tea',side*3.19,z,.95,1.51,.62,side);
        continue;
      }
      if(plan.variant===3 && x<0) {
        fixture('bread',-3.62,z,1.57,2.1,1.53);
        continue;
      }
      fixture('table',x,z,1.48,.88,.76);
      for (const side of [-1,1]) for (const dx of [-.45,.45])
        fixture('chair',x+dx,z+side*.79,.44,.48,.91,side);
    }
    person('clerk',.49,-3.29,Math.PI);
    // Keep both customers on the public side of the counter, either side
    // of the central path to the pickup desk.
    person('civilian',-1.94,-.27,.1);
    person('civilian',1.91,.64,-1.42);
    fixture('plant',4.68,4.96,.67,.67,1.8);
    fixture('plant',-4.56,4.95,.8,.8,1.6);
  } else if (!upper) {
    fixture('lift',0,-5.31,3.24,.76,3.55,-1);
    fixture('desk',-2.94,-3.53,2.8,.84,1.13);
    fixture('mailboxes',-4.99,.65,.48,5.6,2.25);
    fixture('sofa',4.59,.45,1.14,3.78,1.06,1);
    fixture('parcels',3.44,-4.93,2.65,.99,1.86);
    fixture('plant',4.33,3.95,.86,.86,2.05);
    fixture('plant',-4.37,4.75,.82,.82,1.74);
    person('guard',-2.77,-4.37,Math.PI);
    person('civilian',-4.22,.22,Math.PI/2);
    person('civilian',3.31,-4.05,.12);
  } else {
    // A shared hall at +Z opens through a real gap into the reception room.
    fixture('lift',0,5.31,3.24,.76,3.55,1);
    for (const side of [-1,1]) fixture('partition',side*3.14,1.3,4.22,.2,3.55,side);
    fixture('sofa',4.47,-2.41,1.23,3.74,1.04,1);
    fixture('tea',2.77,-2.45,1,2.24,.48);
    fixture('console',.12,-5.31,4.76,.63,.69);
    fixture('plant',-4.32,4.42,.7,.7,1.6);
    fixture('plant',4.47,-4.98,.78,.78,1.84);
    fixture(plan.variant===3?'bookcase':'kitchen',-4.7,-2.12,1.08,5.94,2.48);
    fixture('table',-2.58,-1.96,1.42,.96,.8);
    fixture('chair',-2.56,-.99,.45,.48,.92,1);
    fixture('chair',-2.56,-2.87,.45,.48,.92,-1);
    fixture('parcels',3.33,5.06,2.49,.88,1.88);
    person('civilian',.73,-.76,Math.PI);
  }
  return plan;
}
export const near = (p, q, distance) => !!q && Math.hypot(p.x-q.x,p.z-q.z) <= distance;

export function createRoomPhysics(R, plan) {
  const world = new R.World({x:0,y:-9.81,z:0});
  const {x:w,z:d,ceiling:h} = roomBounds;
  function block(x,z,width,depth,height) {
    world.createCollider(R.ColliderDesc.cuboid(width/2,height/2,depth/2).setTranslation(x,height/2,z));
  }
  for (const side of [-1,1]) {
    block(side*(w+.1),0,.2,2*d+.2,h);
    block(0,side*(d+.1),2*w+.2,.2,h);
  }
  for (const f of plan.fixtures) block(f.x,f.z,f.w,f.d,f.height);
  const occupants=plan.people.map(p=>{
    const body=world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x,.91,p.z));
    world.createCollider(R.ColliderDesc.cylinder(.91,.34),body);
    return {body,x:p.x,z:p.z};
  });
  world.step();
  const body = new R.Capsule(.55,.335), lens=new R.Ball(.13);
  const identity={x:0,y:0,z:0,w:1};
  function syncPeople(people) {
    let moved=false;
    for (let i=0;i<occupants.length;i++) {
      const actor=occupants[i], {x,z}=people[i];
      if (actor.x===x && actor.z===z) continue;
      actor.x=x;actor.z=z;
      actor.body.setNextKinematicTranslation({x,y:.91,z});
      moved=true;
    }
    if (moved) world.step();
  }
  // Clearance queries include low benches and display cases as well as
  // full-height walls. Other people are resolved by the local crowd layer.
  const probes=new Map();
  function clear(from,to,r=.025) {
    if (!Number.isFinite(from.x+from.z+to.x+to.z+r)) return false;
    if (Math.abs(to.x)+r>w||Math.abs(to.z)+r>d) return false;
    const radius= Math.max(.001,r);
    if(!probes.has(radius)) probes.set(radius,new R.Capsule(.825-radius,radius));
    const shape=probes.get(radius);
    const flags=R.QueryFilterFlags.EXCLUDE_KINEMATIC;
    const start={x:from.x,y:.9,z:from.z};
    if (from.x===to.x && from.z===to.z)
      return !world.intersectionWithShape(start,identity,shape,flags);
    const delta={x:to.x-from.x,y:0,z:to.z-from.z};
    return !world.castShape(start,identity,delta,shape,0,1,true,flags);
  }
  function walk(p, dx, dz) {
    const start={x:p.x,y:.90,z:p.z};
    for (let i=0;i<3;i++) {
      const length=Math.hypot(dx,dz);
      if (length<1e-7) break;
      const hit=world.castShape(start,identity,{x:dx,y:0,z:dz},body,0,1,false);
      const t=hit ? Math.max(0,hit.time_of_impact-.002/length) : 1;
      start.x+=dx*t; start.z+=dz*t;
      if (!hit) break;
      const {x,z}=hit.normal1;
      const along=(dx*x+dz*z)/Math.max(1e-7,x*x+z*z);
      dx=(dx-along*x)*(1-t); dz=(dz-along*z)*(1-t);
    }
    return {x:start.x,z:start.z};
  }
  function clip(from,to) {
    const delta={x:to.x-from.x,y:to.y-from.y,z:to.z-from.z};
    const hit=world.castShape(from,identity,delta,lens,0,1,false);
    if (hit) to.lerpVectors(from,to,Math.max(0,hit.time_of_impact-.015));
  }
  return {walk,clip,clear,syncPeople,dispose:()=>world.free()};
}
