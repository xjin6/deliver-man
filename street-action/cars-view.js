import * as T from 'three';
import { poseOf } from './cars-motion.js';
import { createFollowRig } from '../motion-view.js';

// Reuse a single interior between cars. In driver view the camera is inside
// the full collision envelope. The low-detail exterior shell is opaque, so
// only that shell is hidden; its physical proxy remains in the scene.
export function createCarView({scene,runtime}) {
  const dash=new T.Group(), door=new T.Group(), steering=new T.Group();
  dash.name='car-cockpit';door.name='opening-driver-door';
  dash.visible=door.visible=false;
  scene.add(dash,door); dash.add(steering);
  steering.position.set(-.34,1.059,-.176);
  steering.rotation.x=-.3;
  const resources=new Set();
  function hold(o){resources.add(o);return o;}
  const finish=(color,metalness=.12)=>hold(new T.MeshStandardMaterial({color,roughness:.55,metalness}));
  const black=finish(0x242c34), trim=finish(0xa6a793,.53), body=finish(0xe0a02f,.43);
  const enamel=finish(0x3b4d55), glove=finish(0x213639), sleeve=finish(0x234d50);
  const pip=hold(new T.MeshBasicMaterial({color:0xffc568}));
  const glass=hold(new T.MeshStandardMaterial({color:0x6e98af,transparent:true,opacity:.4,depthWrite:false}));
  const box=hold(new T.BoxGeometry());
  function part(parent,mat,x,y,z,w,h,d,geo=box){
    const o=new T.Mesh(geo,mat);
    o.position.set(x,y,z);o.scale.set(w,h,d);
    parent.add(o);return o;
  }
  part(door,body,0,.64,.44,.08,.58,.91);
  part(door,glass,0,1.14,.44,.038,.46,.88);
  for (const y of [.924,1.389])part(door,black,0,y,.44,.054,.046,.93);
  for(const z of [.013,.89])part(door,black,0,1.145,z,.054,.49,.044);
  part(door,trim,0,.81,.71,.12,.029,.145);
  part(dash,black,0,.755,-.58,2.12,.49,.56);
  part(dash,enamel,0,1.002,-.595,2,.012,.53);
  part(dash,trim,0,.986,-.297,2.07,.018,.016);
  part(dash,black,-.34,1.052,-.47,.562,.14,.265).rotation.x=-.24;
  part(dash,pip,0,.966,-.298,2,.004,.008);
  // Narrow ribs across the demister and the vents near each door.
  const vents=hold(new T.InstancedMesh(box,black,45));
  const stamp=new T.Object3D();
  for(let i=0;i<45;i++){
    stamp.position.set(-.70+i*.032,1.012,-.739);stamp.scale.set(.016,.008,.064);
    stamp.updateMatrix();vents.setMatrixAt(i,stamp.matrix);
  }
  dash.add(vents);
  for(const side of [-1,1]) {
    part(dash,enamel,.79*side,1.4,-.52,.065,1.19,.091).rotation.x=.54;
    part(dash,black,.795*side,1.4,-.519,.052,1.18,.1).rotation.x=.54;
    part(dash,black,.80*side,.76,0,.107,.48,1.88);
    part(dash,trim,.753*side,.979,.18,.018,.047,.83);
  }
  const oval=hold(new T.SphereGeometry(.5,22,15));
  part(steering,black,0,0,0,1,1,1,hold(new T.TorusGeometry(.19,.019,16,64)));
  part(steering,enamel,0,0,0,1,1,1,hold(new T.TorusGeometry(.171,.002,6,64)));
  part(steering,pip,0,.191,0,.013,.037,.039).rotation.x=.045;
  part(steering,trim,0,0,.012,.178,.11,.07,oval);
  part(steering,black,0,0,.021,.177,.103,.065,oval);
  part(steering,trim,0,.006,.054,.041,.021,.004,oval);
  part(steering,trim,0,-.114,0,.047,.132,.024);
  part(steering,trim,0,0,0,.346,.037,.016);
  part(steering,enamel,0,.008,.012,.346,.025,.016);
  for(const side of [-1,1]) {
    const wrist=new T.Group();
    wrist.position.set(side*.186,.024,.008);
    wrist.rotation.z=side*-.115;
    steering.add(wrist);
    part(wrist,sleeve,.019*side,-.09,.084,.095,.112,.197,oval).rotation.x=.67;
    part(wrist,glove,.015*side,-.033,.041,.083,.085,.09,oval);
    part(wrist,glove,0,0,0,.081,.106,.085,oval);
    for(let i=0;i<4;i++)
      part(wrist,enamel,-.003*side,.04-.022*i,-.011,.082,.028,.051,oval).rotation.z=.09*side;
    part(wrist,glove,-.034*side,.011,.024,.039,.063,.042,oval).rotation.z=-.55*side;
    part(wrist,trim,0,-.004,.042,.037,.007,.003).rotation.z=.13*side;
  }
  let readout,last='';
  if(typeof document!=='undefined'){
    const canvas=document.createElement('canvas'); canvas.width=384;canvas.height=102;
    readout=canvas.getContext('2d');
    if(readout) {
      const map=hold(new T.CanvasTexture(canvas));map.colorSpace=T.SRGBColorSpace;
      part(dash,hold(new T.MeshBasicMaterial({map})),-.34,1.065,-.315,.478,.103,.01).rotation.x=-.245;
      readout.refresh=()=>{map.needsUpdate=true};
    }
  }
  let active=null, opened=0, doorSide=1, originalTail=null, brakeTail=null, cut=false;
  let manualYaw=0;
  const desired=new T.Vector3(), focus=new T.Vector3(), position=new T.Vector3();
  const follow=createFollowRig();
  function exterior() { if(active)active.car.mesh.visible=true; }
  function leave() {
    if(!active)return;
    exterior();
    if(originalTail) {
      originalTail.material=brakeTail.source;
      brakeTail.material.dispose();
    }
    originalTail=brakeTail=null;
    active=null;dash.visible=door.visible=false;
  }
  function mount(record,side,occupied) {
    active=record;opened=occupied?.84:.5;doorSide=side;
    manualYaw=poseOf(record).heading;cut=true;
    const mesh=record.car.mesh;
    body.color.copy(mesh.children.find(m=>m.name.endsWith('-paint')).material.color);
    originalTail=mesh.children.find(m=>m.name.endsWith('-tail'));
    if(originalTail){
      brakeTail={source:originalTail.material,material:originalTail.material.clone()};
      originalTail.material=brakeTail.material;
    }
  }
  function drive(state,{brakes,steering:angle},dt) {
    if (brakeTail) brakeTail.material.emissiveIntensity=brakes?4:.68;
    steering.rotation.z=angle*2.1;
    const kmh=Math.round(Math.abs(state.speed)*3.6);
    const digits=(state.speed<-.04?'R':'D')+'   '+String(kmh).padStart(2,'0')+' km/h';
    if(readout && digits!==last) {
      last=digits;
      readout.fillStyle='#101f21'; readout.fillRect(0,0,384,102);
      readout.textAlign='center';readout.font='bold 49px monospace';
      readout.fillStyle='#82fce3';readout.fillText(digits,192,61);
      readout.fillStyle='#ffc58c';readout.fillRect(18,78,Math.min(342,342*kmh/86),6);
      readout.refresh();
    }
    if(opened>0) {
      opened=Math.max(0,opened-dt*(1+Math.abs(state.speed)));
      const s=Math.sin(state.heading), c=Math.cos(state.heading);
      const side=doorSide*(active.spec.width/2+.018), forward=.74;
      door.position.set(state.x+c*side-s*forward,active.car.mesh.position.y,state.z-s*side-c*forward);
      door.rotation.y=state.heading+doorSide*1.06*Math.sin(Math.min(1,opened/.72)*Math.PI*.63);
      door.visible=opened>.02&&!dash.visible;
    }
  }
  function cameraShot(camera,dt,orbit=0,zoom=1,first=false,pitch=0,sample){
    if(!active)return;
    const {car,spec}=active;
    const p=sample?position.set(sample.x,sample.heave,sample.z):car.mesh.position;
    const angle=sample?.heading??car.mesh.rotation.y-Math.PI;
    if (first!==dash.visible)cut=true;
    dash.visible=first;
    car.mesh.visible=!first;
    door.visible=opened>.02&&!first;
    if(first) {
      follow.reset();
      dash.position.copy(p);dash.rotation.y=angle;
      camera.position.set(-.34,1.31,.123).applyQuaternion(dash.quaternion).add(p);
      camera.rotation.set(T.MathUtils.clamp(-.122-pitch*.34,-1.08,.62),angle+orbit,0,'YXZ');
    } else {
      const speed=Math.abs(car.actual||0);
      const delta=angle-manualYaw;
      manualYaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*8));
      const heading=manualYaw+orbit;
      const range=(spec.length*.63+4.83+speed*.061)*T.MathUtils.clamp(zoom,.68,1.62);
      focus.set(p.x,p.y+spec.height*.81,p.z);
      desired.set(p.x+Math.sin(heading)*range,p.y+spec.height+2.37+pitch+.033*speed,p.z+Math.cos(heading)*range);
      if(cut || sample?.cut)follow.reset();
      follow.place(camera,focus,desired,car,dt,runtime.clipCamera);
      const lead=1.5*T.MathUtils.smoothstep(sample?.speed??car.actual,-3,0);
      focus.x-=Math.sin(angle)*lead;focus.z-=Math.cos(angle)*lead;
      camera.lookAt(focus);
    }
    const fov=first?78:57+Math.abs(car.actual||0)*.34;
    camera.fov=cut?fov:T.MathUtils.damp(camera.fov,fov,5,dt);
    camera.updateProjectionMatrix();cut=false;
  }
  function dispose(){
    leave();dash.removeFromParent();door.removeFromParent();
    for(const o of resources)o.dispose();
    resources.clear();
  }
  return {mount,drive,leave,cameraShot,exterior,dispose};
}
