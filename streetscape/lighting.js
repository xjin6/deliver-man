import * as THREE from 'three';

function falloff(inner) {
  if(typeof document==='undefined')return null;
  const c=document.createElement('canvas');c.width=c.height=128;
  const g=c.getContext('2d');
  if(!g)return null;
  const grad=g.createRadialGradient(64,64,0,64,64,63);
  grad.addColorStop(0,'rgba(255,255,255,1)');
  grad.addColorStop(.36,'rgba(255,255,255,'+inner+')');
  grad.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=grad;g.fillRect(0,0,128,128);
  return new THREE.CanvasTexture(c);
}

function decals(group,name,count,params) {
  const mat=new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,...params});
  const mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry().rotateX(-Math.PI/2),mat,count);
  mesh.name=name;mesh.count=0;mesh.frustumCulled=false;
  mesh.layers.set(3);
  group.add(mesh);
  return mesh;
}

// The interior glow has one local light shared by the closest door. The
// remaining doors use a single projected pass, independent of shop count.
export function streetLighting(group,city,entries) {
  const grid=city==='qinghe';
  const pools=decals(group,'shop-light-pools',entries.length,{
    map:falloff(.60),color:'#ffb75c',blending:THREE.AdditiveBlending,opacity:.2,
  });
  const local=new THREE.PointLight('#ffc481',0,7.5,2);
  local.name='nearby-shop-light';group.add(local);
  const stamp=new THREE.Object3D();
  const points=entries.map((entry,i)=>{
    const n=entry.approach;
    const p={x:entry.front.x+n.x*1.58,z:entry.front.z+n.z*1.58};
    const extra=entry.id.startsWith('extra');
    // The glass sits flush on the vertical façade. A larger, softer pool
    // falls along the paving, clear of threshold and tactile strip coplanarity.
    stamp.position.set(p.x,grid?extra?.171:.216:extra?.057:.069,p.z);
    stamp.rotation.set(0,Math.atan2(n.x,n.z),0);
    stamp.scale.set(9.5,1,5.8);stamp.updateMatrix();
    pools.setMatrixAt(i,stamp.matrix);
    return p;
  });
  pools.count=points.length;
  pools.instanceMatrix.needsUpdate=true;
  const marks=decals(group,'actor-contact-shadows',96,{
    map:falloff(.70),color:'#15130f',opacity:.49,
  });
  marks.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const feet=new Map();
  function contacts(x,z,bodies,floorAt,fallen) {
    marks.count=0;
    if(typeof document==='undefined'||!bodies||!floorAt)return;
    for (const b of bodies) {
      if((b.x-x)**2+(b.z-z)**2>32*32||marks.count===96)continue;
      if(fallen&&(b.id==='player'||b.id==='player-bike'))continue;
      const parked=b.kind==='bike', car=b.kind==='vehicle';
      let ground=feet.get(b.id);
      if(!ground || Math.abs(b.x-ground.x)+Math.abs(b.z-ground.z)>.33) {
        ground={x:b.x,z:b.z,y:floorAt(b.x,b.z)};
        feet.set(b.id,ground);
      }
      if(!Number.isFinite(ground.y))continue;
      const r=car?b.radius*2.72:parked?1.3:.97;
      const length=car?2.4*(b.halfSegment+b.radius):parked?2.6:.74;
      stamp.position.set(b.x,ground.y+.012,b.z);
      stamp.rotation.set(0,b.heading||0,0);
      stamp.scale.set(r,1,length);stamp.updateMatrix();
      marks.setMatrixAt(marks.count++,stamp.matrix);
    }
    marks.instanceMatrix.clearUpdateRanges();
    if(marks.count)marks.instanceMatrix.addUpdateRange(0,marks.count*16);
    marks.instanceMatrix.needsUpdate=true;
  }
  function update({x=0,z=0,night=false,rain=0,bodies,floorAt,fallen}) {
    let nearest=null,d=100;
    for(const p of points){
      const d2=(p.x-x)**2+(p.z-z)**2;
      if (d2<d) {nearest=p;d=d2;}
    }
    if(nearest)local.position.set(nearest.x,2.46,nearest.z);
    local.intensity=(night?10.8:1.4)*(1-THREE.MathUtils.smoothstep(d,25,99));
    pools.visible=night;
    pools.material.opacity=.19+rain*.14;
    marks.material.opacity=night?.46:.39;
    contacts(x,z,bodies,floorAt,fallen);
  }
  return update;
}
