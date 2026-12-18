import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, PerspectiveCamera, Vector3, DirectionalLight } from 'three';
import { createMotionView, createMovingParts, createFrameBudget, createSunTracker, createFollowRig } from '../motion-view.js';
import { createSimulationClock } from '../physics/clock.js';

const dt = 1/60;
const close = (v,target,tolerance=1e-6)=>assert.ok(Math.abs(v-target)<tolerance,v+' != '+target);

for (const mode of ['foot','scooter','car','room']) {
  test(mode+' and camera remain locked together at uneven render rates with no feedback into physics',()=>{
    const clock=createSimulationClock(dt), view=createMotionView(), rig=createFollowRig();
    const group=new Group(), camera=new PerspectiveCamera();
    const p={x:4,z:9,heading:0,speed:12,time:0};
    const suspension={heave:.031,lean:0};
    function step(delta) {
      p.time+=delta;
      p.z-=p.speed*delta;
      group.position.set(p.x,.12,p.z);
      group.rotation.y=mode==='car'?Math.PI:0;
      view.commit(mode,group,p,suspension);
    }
    step(0);
    let elapsed=0,last=-1;
    for(let i=0;i<400;i++) {
      const frameDuration=1/[60,120,90,44,100,50,80,144][i%8];
      elapsed+=frameDuration;
      const anchor=group.position;
      const alpha=clock.advance(frameDuration,step);
      const original=anchor.clone();
      const shown=view.sample(alpha,frameDuration);
      view.apply();
      const origin=new Vector3(shown.x,1.5,shown.z);
      const desired=new Vector3(shown.x,3.2,shown.z+5.7);
      rig.place(camera,origin,desired,mode,frameDuration,()=>{});
      close(shown.z,9-(elapsed-dt)*12);
      close(camera.position.z-group.position.z,5.7);
      if(i)close(last-group.position.z,frameDuration*12);
      last=group.position.z;
      view.restore();
      assert.ok(original.equals(anchor));
      close(p.z,anchor.z);
    }
  });
}
test('root changes and teleports cut cleanly while ordinary angles cross the wrap boundary',()=>{
  const view=createMotionView(),g=new Group();
  const p={x:0,z:0,heading:Math.PI-.01,speed:4};
  view.commit('scooter',g,p,{heave:0,lean:.15});
  view.sample(.1,dt);
  p.heading=-Math.PI+.01;
  view.commit('scooter',g,p,{heave:.15,lean:-.15});
  const normal=view.sample(.5,dt);
  close(normal.heading,Math.PI);
  assert.ok(normal.heave>0&&normal.heave<.04);
  assert.ok(!normal.cut);
  p.x=80;
  view.commit('scooter',g,p,{heave:-.2,lean:0});
  const jumped=view.sample(.1,dt);
  assert.ok(jumped.cut);
  close(jumped.x,80);
  close(jumped.heave,-.2);
  const other=new Group();
  other.position.set(1,2,3);
  view.commit('foot',other,p);
  const changed=view.sample(.1,dt);
  assert.ok(changed.cut);
  close(changed.x,1);close(changed.heave,2);
});
test('camera retracts before the wall, then returns smoothly and never overshoots',()=>{
  const camera=new PerspectiveCamera(), rig=createFollowRig(),from=new Vector3(),to=new Vector3(0,0,6);
  rig.place(camera,from,to,'walk',dt,()=>{});
  rig.place(camera,from,to,'walk',dt,(_,v)=>{v.z=1;});
  close(camera.position.z,1);
  for(let i=0;i<50;i++) {
    const z=camera.position.z;
    rig.place(camera,from,to,'walk',dt,()=>{});
    assert.ok(camera.position.z>z && camera.position.z<6);
  }
  close(camera.position.z,6,.001);
});
test('directional light target is aligned to real shadow texels on both axes',()=>{
  const sun=new DirectionalLight();
  sun.shadow.mapSize.set(2048,2048);
  const track=createSunTracker(sun);
  for(let i=1;i<30;i++) {
    track(190.2+i/60,32.1-i/73,false);
    const dir=sun.position.clone().sub(sun.target.position);
    const right=new Vector3().crossVectors(sun.up,dir).normalize();
    const up=new Vector3().crossVectors(dir,right).normalize();
    for(const v of [right,up]) {
      const u=sun.target.position.dot(v)*2048/10;
      close(u,Math.round(u));
    }
  }
});
test('resolution changes only for sustained pressure and does not react to one stall',()=>{
  const budget=createFrameBudget();
  for(let i=0;i<300;i++)budget.update(i===186?.6:dt);
  assert.equal(budget.factor,1);
  for(let i=0;i<145;i++)budget.update(1/32);
  assert.ok(budget.factor<1);
  for(let i=0;i<1800;i++)budget.update(dt);
  assert.equal(budget.factor,1);
});
test('wheel spin unwraps at a revolution, then the physics transform is restored exactly',()=>{
  const parts=createMovingParts(),wheel=new Group(), car=new Group();
  wheel.rotation.x=-Math.PI*2+.18;
  parts.commit(wheel);parts.commit(car);
  wheel.rotation.x=-.1;car.position.z=.35;
  parts.commit(wheel);parts.commit(car);
  parts.sample(.5);parts.apply();
  close(wheel.rotation.x,.04);
  close(car.position.z,.175);
  parts.restore();
  close(wheel.rotation.x,-.1);
  close(car.position.z,.35);
  parts.reset();
  car.position.z=30;
  parts.apply();parts.restore();
  close(car.position.z,30);
});
