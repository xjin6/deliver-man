import * as T from 'three';
import { defaultLook } from '../cast.js';
import { painter } from './workshop.js';
import { cat } from './cat.js';
import { medicine, recorder, radio, relay, umbrella, photo } from './props.js';

const designs = new Map(Object.entries({medicine, cat, recorder, radio, relay, umbrella, photo}));

// Named neighbours should look the same even if a different district or
// floor plan has seeded the crowd. Hand out fresh values for the actor pool.
export function xiaohuaCharacterOptions() {
  const profile = {
    ...defaultLook, face:4, hair:4, hairTone:1, accessory:1, build:0,
    mandible:15, fullness:38, alae:6, lipBow:-18, nasalBridge:-13, contour:12,
    style:9, pattern:7, bottom:5,
    shirt:0xd78276, accent:0xffebc7, pants:0xcac2ac, shoe:0x547975, skin:0xeab798,
  };
  const {shirt, pants, shoe, skin} = profile;
  return {role:'civilian', variant:218, profile, palette:{shirt,pants,shoe,skin,hair:0x362522,height:1.62}};
}

// Point +Z out to the street. Leave the line from the door to the road open
// and favour the side opposite the guard's patrol, desk and pickup shelves.
function placeProp(group, point, yaw, physics, player) {
  const nx=Math.sin(yaw), nz=Math.cos(yaw);
  const radius=group.name==='story-umbrella' ? .64 : .42;
  const lane=radius>.5 ? 1.45 : 1.35;
  const slots=[[lane,-.44],[-lane,-.44],[lane,.14],[-lane,.14],[1.62,.48],[-1.62,.48]];
  for (const [side, out] of slots) {
    const p={x:point.x+nx*out+nz*side, z:point.z+nz*out-nx*side};
    if (player && Math.hypot(player.x-p.x,player.z-p.z)<radius+.35) continue;
    if (physics.queryPath?.(point,p,radius,2.04).blocked) continue;
    if (physics.clearOfProps && !physics.clearOfProps(p.x,p.z,radius,2.04)) continue;
    const floor=physics.floorAt(p.x,p.z);
    if (!Number.isFinite(floor)) continue;
    // The Qinghe door mat is drawn on top of the pavement slab.
    const mat=point.front && Math.hypot(point.x-point.front.x,point.z-point.front.z)<1.7;
    group.position.set(p.x,mat?Math.max(floor,.21):floor,p.z);
    group.rotation.y=yaw-Math.sign(side)*.22;
    return true;
  }
  return false;
}

export function createStoryScene({scene,physics,english=false}) {
  const cache = new Map();
  let current=null, lastX, lastZ, lastYaw, disposed=false;
  function reset() {
    current?.group.removeFromParent();
    current=null;
  }
  function update(frame) {
    if (disposed) return;
    const {stage,point,player,indoors}=frame;
    const design=designs.get(stage);
    if (!design || indoors || !Number.isFinite(point?.x) || !Number.isFinite(point?.z)) {
      reset();
      return;
    }
    if (player && (player.x-point.x)**2+(player.z-point.z)**2>64**2) {
      if (current) current.group.visible=false;
      return;
    }
    const yaw=point.approach ? Math.atan2(point.approach.x,point.approach.z) : 0;
    if (current?.stage!==stage || lastX!==point.x || lastZ!==point.z || lastYaw!==yaw) {
      reset();
      if (!cache.has(stage)) {
        const group = new T.Group();
        group.name='story-'+stage;
        const animate = design(group,painter(),english);
        cache.set(stage,{stage,group,animate});
      }
      const entry=cache.get(stage);
      if (!placeProp(entry.group,point,yaw,physics,player)) return;
      scene.add(entry.group);
      current=entry;
      lastX=point.x; lastZ=point.z; lastYaw=yaw;
    }
    current.group.visible=true;
    current.animate?.(frame);
  }
  // The parked bike and the rider can otherwise hide a small prop in the
  // default chase camera. This shot lasts only during the quiet activity.
  function detailShot(camera,focus,player,seconds) {
    if(!current?.group.visible||!['cat','recorder'].includes(current.stage))return false;
    const {group,stage}=current;
    const kitten=stage==='cat';
    const yaw=group.rotation.y,dx=player.x-group.position.x,dz=player.z-group.position.z;
    const side=dx*Math.cos(yaw)-dz*Math.sin(yaw)>0?-1:1;
    const offset=side*(Math.hypot(dx,dz)<1.9?.84:.34);
    const range=(kitten?1.34:1.49)-.13*T.MathUtils.smoothstep(seconds,0,3);
    focus.copy(group.position);
    focus.y+=kitten?.59:1.07;
    camera.position.set(focus.x+Math.sin(yaw)*range+Math.cos(yaw)*offset,
      focus.y+(kitten?.32:.18),focus.z+Math.cos(yaw)*range-Math.sin(yaw)*offset);
    camera.fov=37;
    camera.updateProjectionMatrix();
    return true;
  }
  function dispose() {
    reset();
    const resources=new Set();
    for (const {group} of cache.values()) group.traverse(o=>{
      if (!o.isMesh) return;
      resources.add(o.geometry);resources.add(o.material);
      if (o.material.map) resources.add(o.material.map);
    });
    for (const resource of resources) resource.dispose();
    cache.clear();
    disposed=true;
  }
  return {update,reset,dispose,detailShot};
}
