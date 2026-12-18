import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const white=0xfff3df, metal=0x6b7172, black=0x273337, amber=0xf4bb65;
const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.74,side:THREE.DoubleSide});
const assets=new Map();
function model(type) {
  if(assets.has(type)) return assets.get(type);
  const parts=[];
  function add(shape,shade,x,y,z,rotation) {
    if(shape.index) shape=shape.toNonIndexed();
    shape.deleteAttribute('uv');
    if(rotation) shape.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)));
    shape.translate(x,y,z);
    const rgb=new THREE.Color(shade),data=new Float32Array(shape.attributes.position.count*3);
    for(let i=0;i<data.length;i+=3) rgb.toArray(data,i);
    shape.setAttribute('color',new THREE.BufferAttribute(data,3));
    parts.push(shape);
  }
  function box(shade,x,y,z,w,h,d,r=0,rotation) {
    add(r ? new RoundedBoxGeometry(w,h,d,1,r) : new THREE.BoxGeometry(w,h,d),shade,x,y,z,rotation);
  }
  function rod(shade,x,y,z,r,height,taper=1,rotation) {
    add(new THREE.CylinderGeometry(r*taper,r,height,10),shade,x,y,z,rotation);
  }
  if(type==='ball-cap') {
    const dome=new THREE.SphereGeometry(.112,14,8,0,Math.PI*2,0,Math.PI*.53);
    dome.scale(.98,.76,1.11);
    add(dome,0xf6f7ef,0,.099,-.008);
    box(0xdddccf,0,.094,-.107,.163,.011,.124,.005,[.08,0,0]);
    rod(0xeae6da,0,.096,0,.113,.018,1);
  } else if(type==='hair-bun') {
    add(new THREE.SphereGeometry(.063,12,10),0xffffff,0,.08,.115,[.17,0,0]);
  } else if(type==='glasses') {
    for(const side of [-1,1])box(black,side*.034,.036,-.104,.066,.044,.019,.009);
    box(black,0,.04,-.105,.028,.012,.013);
  } else if(type==='shopping' || type==='case') {
    const bag=type==='shopping', w=bag ? .135 : .10, d=bag ? .245 : .375;
    box(bag?0xd6ab69:0x704833,0,-.208,0,w,.23,d,.013);
    for (const side of [-1,1]) {
      box(black,0,-.049,.062*side,.012,.104,.018);
      box(black,0,-.005,0,.012,.012,.13);
      const x=side*(w/2+.001);
      if (bag) {
        box(0x9b4339,x,-.262,0,.003,.058,d-.012);
        box(white,x,-.2,0,.003,.012,d-.021);
        rod(0x934535,x,-.16,0,.027,.003,1,[0,0,Math.PI/2]);
      } else {
        box(0x8c6045,x,-.149,0,.004,.098,d-.012);
        for (const z of [-.12,.12]) {
          box(0x463930,x,-.21,z,.008,.205,.022);
          box(amber,x+side*.006,-.197,z,.006,.025,.03);
        }
      }
    }
  } else if(type==='pack') {
    box(0x486975,0,-.042,.162,.308,.422,.136,.058);
    box(0x2e4d5c,0,-.225,.167,.292,.062,.127,.025);
    box(0x30505e,0,-.137,.234,.252,.172,.066,.025);
    box(0xa47242,0,-.072,.268,.226,.015,.008);
    box(0xeed8b4,0,.05,.234,.069,.043,.007);
    box(0x253336,0,.175,.153,.094,.015,.015,.006);
    box(0x9cafac,0,.059,.238,.048,.006,.003);
    box(0x9cafac,0,.046,.238,.028,.004,.003);
    for (const side of [-1,1]) {
      box(0x253336,side*.041,.157,.153,.013,.035,.015);
      box(0x293638,side*.112,.133,.009,.048,.035,.297,.013,[.15,0,0]);
      box(0x293638,side*.132,-.006,-.143,.039,.32,.04,.009,[-.074,0,side*.145]);
      box(0x293638,side*.139,-.165,.012,.036,.045,.321,.011,[.37,0,0]);
      box(0xe4ccc0,side*.151,-.12,-.128,.035,.019,.008);
      box(0x283c40,side*.155,.012,.171,.007,.205,.008);
      box(0xb28c64,side*.157,.021,.174,.012,.043,.018,.005);
      box(0x2c4655,side*.153,-.144,.167,.032,.12,.091,.015);
      box(0x344041,side*.153,-.096,.167,.034,.019,.095,.005);
    }
  } else if(type==='coffee') {
    rod(white,0,.015,0,.032,.126,1.3);
    rod(0x865037,0,.018,0,.037,.061,1.1);
    rod(0x282929,0,.083,0,.044,.018,.96);
  } else if(type==='phone') {
    box(black,0,.026,0,.071,.142,.015,.006,[.37,0,0]);
    box(0xc5dfda,0,.026,.009,.063,.127,.003,0,[.37,0,0]);
    for(let i=0;i<3;i++) box(i%2?0xffffff:0x7cb9ac,.01*(i%2?-1:1),.075-i*.026,.029-i*.010,.034,.012,.002,0,[.37,0,0]);
  } else if(type==='camera') {
    box(0x374044,0,0,0,.136,.086,.057,.01);
    box(0x697477,0,.042,0,.134,.012,.055);
    rod(black,.012,.002,-.057,.038,.078,.93,[Math.PI/2,0,0]);
    rod(0x264d58,.012,.002,-.098,.027,.005,1,[Math.PI/2,0,0]);
    rod(metal,-.045,.053,0,.013,.01);
    box(black,.002,.051,0,.044,.022,.044);
  } else if(type==='reflective') {
    for(const side of [-1,1]){
      box(0xff9931,side*.102,.006,.077,.062,.335,.024,.008,[.2,0,side*-.04]);
      box(0xffffcc,side*.102,.01,.092,.029,.315,.006,0,[.2,0,side*-.04]);
      box(0xff9830,side*.102,.007,-.139,.064,.323,.023,.008,[-.07,0,side*.02]);
      box(0xffefac,side*.102,.018,-.155,.029,.278,.006,0,[-.07,0,side*.02]);
      box(0xd77436,side*.102,.147,-.023,.062,.032,.245,.007);
    }
    box(0xff8f27,0,-.163,-.009,.362,.072,.232,.028);
    box(0xfff6c1,0,-.156,-.009,.364,.029,.234,.014);
  } else if(type==='hardhat') {
    const cap=new THREE.SphereGeometry(.124,18,8,0,Math.PI*2,0,Math.PI/2);
    cap.scale(.96,.85,1.14);
    add(cap,0xf2b42c,0,.107,-.016);
    box(0xf2b42c,0,.109,-.102,.218,.017,.172,.008);
    box(0xf9cd52,0,.185,-.024,.05,.064,.136,.022);
    rod(0xd89322,0,.104,-.016,.131,.014);
  } else if(type==='umbrella') {
    rod(0x303633,0,.034,0,.014,.174);
    rod(metal,0,.47,0,.007,.88);
    const segments=10;
    for(let i=0;i<segments;i++) {
      const a=i/segments*Math.PI*2;
      const section = new THREE.SphereGeometry(.57,3,5,a,2*Math.PI/segments,.005,Math.PI/2-.012);
      section.scale(1,.455,1);
      add(section,i%2?0xffffff:0xd7d7d7,0,.678,0);
      const x=-.285*Math.cos(a),z=.285*Math.sin(a);
      const rib=new THREE.CylinderGeometry(.004,.004,.62,5);
      const q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(2*x,-.246,2*z).normalize());
      add(rib.applyQuaternion(q),black,x,.805,z);
    }
    rod(black,0,.948,0,.012,.035);
  }
  const geometry=mergeGeometries(parts);
  for(const part of parts) part.dispose();
  assets.set(type,geometry);
  return geometry;
}

const from = new THREE.Vector3(), target = new THREE.Vector3();
const rot = new THREE.Quaternion(), frame = new THREE.Quaternion();
function pointBone(bone,tip,group,x,y,z) {
  // Change the animated orientation only, never stretch the arm segment.
  bone.updateWorldMatrix(true,false);
  from.copy(tip.position).normalize().applyQuaternion(bone.getWorldQuaternion(frame));
  target.set(x,y,z).transformDirection(group.matrixWorld);
  rot.setFromUnitVectors(from,target).multiply(frame);
  bone.quaternion.copy(bone.parent.getWorldQuaternion(frame)).invert().multiply(rot);
}
export function socketRig(actor) {
  const group=actor.group, bone=name=>group.getObjectByName(name);
  return { group, upper:bone('upperarm01.L'), lower:bone('lowerarm01.L'),
    wrist:bone('wrist.L'), fingers:bone('finger3-1.L'), spine:bone('spine01'), head:bone('head') };
}

const pos = new THREE.Vector3(), euler = new THREE.Euler();
const world = new THREE.Matrix4(), local = new THREE.Matrix4();
const tint = new THREE.Color(), unit = new THREE.Vector3(1,1,1);
const umbrellas=[0xd29a51,0x456680,0x793a38,0x385952,0x9a6a82,0xf5ede1];
function socketsFromActor(walker, hold) {
  const {group,upper,lower,wrist,fingers,spine,head}=walker.joints;
  if(hold) {
    const phone=hold==='phone', camera=hold==='camera';
    pointBone(upper,lower,group,-.18,-.95,-.32);
    pointBone(lower,wrist,group,(phone||camera) ? .46 : -.02,camera ? 1.18 : phone ? .74 : .4,-.94);
    pointBone(wrist,fingers,group,.31,.44,-.69);
    if(phone)head.rotateX(-.26);
  }
  for(const [i,bone] of [fingers,spine,head].entries()) {
    walker.group.worldToLocal(bone.getWorldPosition(walker.sockets[i]));
  }
}

export function createAccessories(parent, capacity) {
  const batches=new Map();
  function show(type,at,offsetX,offsetY,offsetZ,rx=0,ry=0,rz=0,shade=0xffffff) {
    if(!batches.has(type)) {
      const mesh=new THREE.InstancedMesh(model(type),material,capacity);
      mesh.name='crowd-'+type;
      mesh.castShadow=mesh.receiveShadow=true;
      mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count=0;
      parent.add(mesh);
      batches.set(type,mesh);
    }
    const mesh=batches.get(type), i=mesh.count++;
    pos.copy(at);
    pos.x+=offsetX;pos.y+=offsetY;pos.z+=offsetZ;
    rot.setFromEuler(euler.set(rx,ry,rz));
    local.compose(pos,rot,unit).premultiply(world);
    mesh.setMatrixAt(i,local);
    mesh.setColorAt(i,tint.set(shade));
  }
  function begin() {
    for(const mesh of batches.values()) mesh.count=0;
  }
  function draw(walker,time) {
    const {role,group,proxy,canopy,seed,sockets,profile,variant}=walker;
    const close=proxy.parent!==group;
    const hold=canopy ? 'umbrella' : role==='coffee' || role==='phone' ? role :
      role==='tourist' && walker.pausing ? 'camera' : null;
    if(close) socketsFromActor(walker,hold);
    const [hand,chest,head]=sockets;
    world.makeRotationY(group.rotation.y).setPosition(group.position);
    const bagDyes=[0xffffff,0xbbb7d7,0xe37866,0x90be90,0xa6a095,0x685e66,0xeec288];
    const dye=bagDyes[variant%bagDyes.length];
    if(!close && role!=='worker') {
      if(profile.hair===6)show('ball-cap',head,0,0,0,0,0,0,
        [0x273644,0xb55942,0x284d45,0x806647,0x3a3651,0xaf9364][(profile.face+variant)%6]);
      if(profile.hair===5)show('hair-bun',head,0,0,0,0,0,0,walker.palette.hair);
      if(profile.accessory===3)show('glasses',head,0,0,0);
    }
    if(role==='student') show('pack',chest,0,0,0,0,0,0,dye);
    if(role==='worker') { show('hardhat',head,0,0,0);show('reflective',chest,0,0,0); }
    if(canopy) {
      if(!close) hand.set(-.165,chest.y+.042,-.20);
      const opening=walker.unfold*walker.unfold*(3-2*walker.unfold);
      unit.set(.06+.94*opening,.82+.18*opening,.06+.94*opening);
      show('umbrella',hand,0,-.008,0,.28,0,-.13,umbrellas[seed%umbrellas.length]);
      unit.setScalar(1);
    } else if(hold) {
      if(!close) hand.set(-.105,chest.y+.012,-.26);
      show(hold,hand,.018,.012,0);
    } else if(role==='tourist') show('camera',chest,0,-.032,-.153,.07);
    else if(role==='shopper' || role==='commuter' || role==='customer') {
      show(role==='commuter'?'case':'shopping',hand,-.008,.014,0,proxy.rotation.x,0,0,dye);
    }
  }
  function end() {
    for(const mesh of batches.values()) {
      mesh.visible=mesh.count>0;
      if(!mesh.count) continue;
      mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor.needsUpdate=true;
    }
  }
  return {draw,begin,end};
}
