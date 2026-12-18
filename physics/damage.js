import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

// Bodywork is shared by every car of a given make until its first dent.
// All distances in the deformation pass are world metres, even for scaled
// panel geometry or a vehicle lying on its side.
const clamp = THREE.MathUtils.clamp;
const v = new THREE.Vector3(), local = new THREE.Vector3(), delta = new THREE.Vector3();
const inverse = new THREE.Matrix4();
const trimMass = { mirror: .42, mudguard: .85, bumper: 3.7 };
const partLimit = 24;
const panelTemplates = new WeakMap();

// Subdivide both faces of a shared edge at the same points. Splitting only
// the longest edge of each triangle leaves cracks when the surface bends.
function subdividePanel(source) {
  const geometry = mergeVertices(source);
  const positions = Array.from(geometry.attributes.position.array);
  const normals = Array.from(geometry.attributes.normal.array);
  const uvs = Array.from(geometry.attributes.uv.array);
  let triangles = geometry.index.array;
  const edges = new Map();
  function midpoint(a, b) {
    const i=a*3, j=b*3;
    const x=positions[i]-positions[j], y=positions[i+1]-positions[j+1], z=positions[i+2]-positions[j+2];
    if (x*x+y*y+z*z <= .21*.21) return -1;
    const key = Math.min(a,b)*4294967296 + Math.max(a,b);
    if (edges.has(key)) return edges.get(key);
    const m = positions.length / 3;
    edges.set(key,m);
    for (let k=0;k<3;k++) {
      positions.push((positions[i+k]+positions[j+k])*.5);
      normals.push((normals[i+k]+normals[j+k])*.5);
    }
    for (let k=0;k<2;k++) uvs.push((uvs[2*a+k]+uvs[2*b+k])*.5);
    return m;
  }
  for (let pass=0;pass<5;pass++) {
    edges.clear();
    const next=[];
    for (let i=0;i<triangles.length;i+=3) {
      let a=triangles[i], b=triangles[i+1], c=triangles[i+2];
      let ab=midpoint(a,b), bc=midpoint(b,c), ca=midpoint(c,a);
      const cuts=Number(ab>=0)+Number(bc>=0)+Number(ca>=0);
      if (cuts===0) next.push(a,b,c);
      else if (cuts===3) next.push(a,ab,ca, ab,b,bc, ca,bc,c, ab,bc,ca);
      else {
        // Rotate the triangle so the split edges start at AB.
        while (ab<0 || ca>=0) {
          [a,b,c]=[b,c,a];
          [ab,bc,ca]=[bc,ca,ab];
        }
        if (cuts===1) next.push(a,ab,c, ab,b,c);
        else next.push(a,ab,c, ab,b,bc, ab,bc,c);
      }
    }
    if (!edges.size) break;
    triangles=next;
  }
  geometry.setIndex(Array.from(triangles));
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.normalizeNormals();
  return geometry;
}

function panelCopy(mesh, isCar) {
  const original = mesh.geometry;
  // Cars have long planar sections. Split their triangles only on the
  // damaged vehicle, so a crease can appear between the old corner vertices.
  if (isCar && !panelTemplates.has(original)) panelTemplates.set(original, subdividePanel(original));
  const geometry = (isCar ? panelTemplates.get(original) : original).clone();
  mesh.geometry = geometry;
  return { mesh, original, rest:geometry.attributes.position.array.slice(), normals:geometry.attributes.normal.array.slice() };
}

function crease(record, contact, inward, radius, depth, cap) {
  const {mesh,rest}=record, geometry=mesh.geometry, points=geometry.attributes.position;
  inverse.copy(mesh.matrixWorld).invert();
  const worldScale=mesh.getWorldScale(new THREE.Vector3());
  let max=0, count=0;
  for (let i=0;i<points.count;i++) {
    local.fromBufferAttribute(points,i);
    v.copy(local).applyMatrix4(mesh.matrixWorld);
    const t=v.distanceTo(contact)/radius;
    if (t>=1) continue;
    // Equal positions share their displacement, including across UV seams.
    const ripple=Math.sin(28*v.x+18*v.y+13*v.z)*Math.sin(17*v.y-17*v.z);
    const d=depth*(1-t*t)**2*(1+.09*ripple);
    v.addScaledVector(inward,d);
    v.y+=d*.17*ripple;
    v.applyMatrix4(inverse);
    local.fromArray(rest,i*3);
    delta.subVectors(v,local).multiply(worldScale).clampLength(0,cap);
    max=Math.max(max,delta.length());
    v.copy(local).add(delta.divide(worldScale));
    points.setXYZ(i,v.x,v.y,v.z);
    count++;
  }
  if (count) {
    points.needsUpdate=true;
    geometry.computeVertexNormals();
    const normals=geometry.attributes.normal;
    // Keep factory shading everywhere the sheet has not moved.
    for (let i=0;i<points.count;i++) {
      local.fromBufferAttribute(points,i);
      delta.fromArray(rest,3*i).sub(local).multiply(worldScale);
      const blend=Math.min(1,delta.length()/.025);
      if (blend>=1) continue;
      v.fromArray(record.normals,3*i).lerp(local.fromBufferAttribute(normals,i),blend).normalize();
      normals.setXYZ(i,v.x,v.y,v.z);
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }
  return max;
}

export function createVehicleDamage({scene,physics,rider,traffic=[]}) {
  const {world,RAPIER:R}=physics;
  const changed=new Map(), lost=new Set(), parts=[];
  const damageByVehicle=new Map();
  let serial=0, deepest=0;
  const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  const extent=new THREE.Box3();
  // Refine one shared surface at a time while the browser is idle. On
  // platforms without idle callbacks the first dent builds its own template.
  const queue = new Set();
  let idle;
  if (typeof globalThis.requestIdleCallback === 'function') {
    for (const {mesh} of traffic) for (const child of mesh.children) {
      if (child.userData.crumple && !panelTemplates.has(child.geometry)) queue.add(child.geometry);
    }
    if (queue.size) idle=globalThis.requestIdleCallback(warmUp);
  }
  function warmUp() {
    const source=queue.values().next().value;
    if (!source) return;
    queue.delete(source);
    if (!panelTemplates.has(source)) panelTemplates.set(source,subdividePanel(source));
    if (queue.size) idle=globalThis.requestIdleCallback(warmUp);
  }

  function recycle(part) {
    part.untag();
    world.removeRigidBody(part.body);
    part.visual.removeFromParent();
  }

  function breakAway(node, direction, speed) {
    if (!node?.visible || lost.has(node)) return;
    if (parts.length>=partLimit) recycle(parts.shift());
    const kind=node.userData.breakaway;
    node.updateWorldMatrix(true,true);
    const orientation=node.getWorldQuaternion(new THREE.Quaternion());
    const scale=node.getWorldScale(new THREE.Vector3());
    const originalPosition=node.getWorldPosition(new THREE.Vector3());
    const model=node.clone(true);
    model.position.set(0,0,0);
    model.quaternion.identity();
    model.scale.copy(scale);
    extent.setFromObject(model,true);
    const center=extent.getCenter(new THREE.Vector3()), half=extent.getSize(new THREE.Vector3()).multiplyScalar(.5);
    model.position.copy(center).negate();
    const visual=new THREE.Group();
    visual.name='detached-'+kind;
    visual.add(model);
    const p=center.applyQuaternion(orientation).add(originalPosition);
    const q=orientation.clone();
    const velocity=direction.clone().multiplyScalar(Math.min(8,speed*.38));
    velocity.y+=.75+speed*.075;
    const body=world.createRigidBody(R.RigidBodyDesc.dynamic()
      .setTranslation(p.x,p.y,p.z).setRotation(q)
      .setLinvel(velocity.x,velocity.y,velocity.z).setAngularDamping(.52).setLinearDamping(.18).setCcdEnabled(true));
    const collider=world.createCollider(R.ColliderDesc.cuboid(Math.max(.025,half.x),Math.max(.025,half.y),Math.max(.025,half.z))
      .setMass(trimMass[kind]).setFriction(.71).setRestitution(.24),body);
    body.setAngvel({x:-.6*speed,y:direction.x*4,z:direction.z*6},true);
    const id='fitting-'+(++serial);
    const untag=physics.registerProp({ id,body,colliders:[collider] });
    visual.position.copy(p);visual.quaternion.copy(q);scene.add(visual);
    node.visible=false;
    lost.add(node);
    parts.push({id,kind,body,visual,untag,previousP:p.clone(),previousQ:q.clone(),p,q});
  }

  function dent(group,point,direction,speed,isCar) {
    group.updateWorldMatrix(true,true);
    const radius=isCar ? .94 : .35;
    const depth=Math.min(1,(speed-2)/13)*(isCar ? .28 : .095);
    if (!(depth>0)) return;
    let maximum=0;
    group.traverseVisible(mesh=>{
      if (!mesh.isMesh || !mesh.userData.crumple) return;
      if (extent.setFromObject(mesh).distanceToPoint(point)>radius) return;
      if (!changed.has(mesh)) changed.set(mesh,panelCopy(mesh,isCar));
      maximum=Math.max(maximum,crease(changed.get(mesh),point,direction,radius,depth,isCar ? .33 : .122));
    });
    if (maximum>0) {
      deepest=Math.max(deepest,maximum);
      damageByVehicle.set(group,Math.max(maximum,damageByVehicle.get(group)??0));
    }
  }

  function impact(state,speed,{side=0,hitId,reverse=false}={}) {
    if (speed<2.3) return;
    const bike=rider.group;
    bike.updateWorldMatrix(true,true);
    const chassis=bike.getObjectByName('scooter-chassis');
    const normal=new THREE.Vector3(side,0,reverse ? -1 : 1).normalize().applyQuaternion(bike.quaternion);
    const contact=chassis.localToWorld(new THREE.Vector3(-side*.18,reverse ? .64 : .83,reverse ? .63 : -.61));
    dent(bike,contact,normal,speed,false);
    if (!reverse && speed>=7.6) breakAway(bike.getObjectByName('front-mudguard'),normal,speed);
    if (speed>=8.5) {
      const name=side>0 ? 'left-mirror' : 'right-mirror';
      breakAway(bike.getObjectByName(name),normal,speed);
    }
    const index=hitId?.startsWith('traffic-') ? Number(hitId.slice(8)) : -1;
    const car=traffic[index]?.mesh;
    if (car) strikeCar(car,contact,speed);
  }

  function strikeCar(car,contact,speed) {
    const {width,length}=car.userData.vehicle;
    const p=car.worldToLocal(contact.clone());
    const front=Math.abs(p.z)-length/2 >= Math.abs(p.x)-width/2;
    const sign=Math.sign(front ? p.z : p.x) || 1;
    const inward=new THREE.Vector3(front ? 0 : -sign,0,front ? -sign : 0).applyQuaternion(car.quaternion);
    p.x=front ? clamp(p.x,-width*.44,width*.44) : sign*width/2;
    p.y=clamp(p.y,.44,.84);
    p.z=front ? sign*length/2 : clamp(p.z,-length*.44,length*.44);
    const bumperName = p.z < 0 ? 'rear-bumper' : 'front-bumper';
    const atEnd = front || Math.abs(p.z)>length*.29;
    car.localToWorld(p);
    dent(car,p,inward,speed,true);
    if (speed>=7.5 && atEnd) {
      const bumper=car.children.find(o=>o.name.endsWith(bumperName));
      breakAway(bumper,inward.clone().negate(),speed);
    }
  }

  function groundStrike(hit) {
    const bike = rider.group;
    const chassis = bike.getObjectByName('scooter-chassis');
    const point = new THREE.Vector3().copy(hit);
    const p = chassis.worldToLocal(point.clone());
    // A tyre contacting the road carries the bike without crushing the panels.
    if (p.y < .28 || Math.abs(p.x) < .12) return;
    const inward = new THREE.Vector3(-Math.sign(p.x),0,0).transformDirection(chassis.matrixWorld);
    const speed = Math.min(15,hit.impulse/24);
    dent(bike,point,inward,speed,false);
    if (speed > 7 && p.z < .08) {
      const mirror = bike.getObjectByName(p.x<0 ? 'left-mirror' : 'right-mirror');
      breakAway(mirror,inward,speed);
    }
  }

  function afterStep(contacts, syncBike) {
    for (const hit of contacts) {
      if (hit.impulse < 46) continue;
      const other = hit.a==='wreck-bike' ? hit.b : hit.b==='wreck-bike' ? hit.a : null;
      if (other==='world' && hit.impulse >= 85 && syncBike) {
        // Use this physics tick's pose even when several steps share a frame.
        syncBike();
        groundStrike(hit);
      } else if (other?.startsWith('traffic-')) {
        const car=traffic[Number(other.slice(8))]?.mesh;
        if (car) strikeCar(car,new THREE.Vector3(hit.x,hit.y,hit.z),Math.min(20,hit.impulse/15));
      }
    }
    for (const part of parts) {
      part.previousP.copy(part.p);part.previousQ.copy(part.q);
      part.p.copy(part.body.translation());part.q.copy(part.body.rotation()).normalize();
    }
  }
  function render(alpha) {
    for (const part of parts) {
      part.visual.position.copy(tmpP.lerpVectors(part.previousP,part.p,alpha));
      part.visual.quaternion.copy(tmpQ.slerpQuaternions(part.previousQ,part.q,alpha));
    }
  }
  function reset() {
    for (const part of parts) recycle(part);
    parts.length=0;
    for (const node of lost) node.visible=true;
    for (const {mesh,original} of changed.values()) {
      mesh.geometry.dispose();mesh.geometry=original;
    }
    changed.clear(); lost.clear(); damageByVehicle.clear();deepest=serial=0;
  }
  function stats() {
    return { affectedVehicles:damageByVehicle.size, maxDent:deepest, bikeDent:damageByVehicle.get(rider.group)??0,
      detached:lost.size, liveParts:parts.length, parts:parts.map(part=>({id:part.id,kind:part.kind,
        x:part.p.x,y:part.p.y,z:part.p.z,sleeping:part.body.isSleeping()})) };
  }
  function dispose() {
    if (idle !== undefined) globalThis.cancelIdleCallback?.(idle);
    queue.clear();
    reset();
  }
  return {impact,strikeCar,afterStep,render,reset,dispose,stats};
}
