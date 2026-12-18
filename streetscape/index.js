import * as THREE from 'three';
import { leavesTexture } from '../real-maps/district-surfaces.js';
import { detailBatch, makePanels } from './panels.js';
import { addFrontage, serviceFront } from './frontage.js';
import { addSkyline, streetExits } from './skyline.js';
import { shopName } from './atlas.js';
import { streetLighting } from './lighting.js';

function seedNoise(a,b) {
  const n=Math.sin(11.217*a+89.37*b)*9317.12;
  return n-Math.floor(n);
}

function leaf() {
  // A folded leaf has an actual midrib. Avoid tessellating every flowerpot
  // as fourteen ellipsoids when many frontages are on one screen.
  const shape=new THREE.BufferGeometry();
  shape.setAttribute('position',new THREE.Float32BufferAttribute([
    0,-.5,0, -.5,-.1,0, -.35,.29,-.03, 0,.5,-.2, .35,.29,-.03, .5,-.1,0, 0,0,.24,
  ],3));
  shape.setIndex([0,6,1, 1,6,2, 2,6,3, 3,6,4, 4,6,5, 5,6,0]);
  shape.computeVertexNormals();
  return shape;
}

export function createStreetscape(parent,city,width,depth) {
  const root=new THREE.Group();
  root.name='city-streetscape';
  parent.add(root);
  const dusk={value:0}, exits=streetExits(width,depth);
  const shape=new THREE.BoxGeometry();
  const solid=new THREE.MeshStandardMaterial({roughness:.72,metalness:.09});
  const glow=new THREE.MeshStandardMaterial({emissive:'#fff0ca',emissiveIntensity:.2,roughness:.35});
  const fabric=new THREE.MeshStandardMaterial({emissive:'#ff7034',emissiveIntensity:.25});
  const details=detailBatch(root,'street-joinery',shape,solid,97);
  const lights=detailBatch(root,'canopy-lamps',shape,glow,135,false);
  const lamps=detailBatch(root,'store-lanterns',new THREE.SphereGeometry(1,12,8),fabric,115);
  const branches=detailBatch(root,'branch-wood',new THREE.CylinderGeometry(.78,1,1,7),solid,145);
  const leafMat=new THREE.MeshLambertMaterial({map:leavesTexture(),side:THREE.DoubleSide,alphaTest:.38});
  const foliage=detailBatch(root,'layered-foliage',new THREE.PlaneGeometry(),leafMat,157);
  const hardware=detailBatch(root,'pavement-joinery',shape,solid,107,false);
  const close=detailBatch(root,'facade-fasteners',shape,solid,52,false);
  const conduits=detailBatch(root,'service-pipes',new THREE.CylinderGeometry(.5,.5,1,8),solid,57,false);
  const goods=detailBatch(root,'window-merchandise',new THREE.SphereGeometry(.5,10,6),solid,51,false);
  const fronds=detailBatch(root,'window-fronds',leaf(),new THREE.MeshLambertMaterial({side:THREE.DoubleSide}),51,false);
  const batches=[details,lights,lamps,branches,foliage,hardware,close,conduits,goods,fronds];
  const panels=makePanels(root,city,dusk);
  const stats={services:0,windows:0,shops:0,balconies:0,skyline:0,trees:0,buildings:0};
  const layers={root,city,panels,stats,trim:details,stripLights:lights,lanterns:lamps,close,conduits,goods,fronds,candidates:[]};
  const wet=new Map(), boards=new Set();

  function gridBuilding({cx,cz,width,depth,height,seed,style,face,site}) {
    stats.buildings++;
    if (style==='glass') return;
    const sides=['west','north','east','south'];
    for(const [side,[x,z]] of [[-1,0],[0,-1],[1,0],[0,1]].entries()){
      const length=x?depth:width;
      const center={x:cx+x*width*.5,z:cz+z*depth*.5};
      const entrance=face===sides[side];
      const road=Math.abs((x?center.x:center.z)-Math.round((x?center.x:center.z)/60)*60);
      addFrontage(layers,{center,n:{x,z},length,height,seed:seed*7+side,
        style,site:entrance?site:null,grid:true,door:entrance||style==='warehouse',
        roadDistance:road<23?road:33,bays:Math.max(2,Math.round(length/3.36)),storey:3.4});
    }
  }
  function polygon(poly,index,site,network,free) {
    stats.buildings++;
    const ring=poly.rings[0],height=poly.feature.height;
    const orient=Math.sign(ring.reduce((s,a,i)=>{
      const b=ring[(i+1)%ring.length];
      return s+a.x*b.z-a.z*b.x;
    },0));
    const storey=height/Math.max(1,Math.round(height/3.1));
    for(let i=0;i<ring.length;i++) {
      const a=ring[i], b=ring[(i+1)%ring.length];
      const length=Math.hypot(a.x-b.x,a.z-b.z);
      if(length<2.4)continue;
      const n={x:(b.z-a.z)*orient/length,z:(a.x-b.x)*orient/length};
      const center={x:(a.x+b.x)*.5,z:(a.z+b.z)*.5};
      const open={x:center.x+n.x*1.1,z:center.z+n.z*1.1};
      const near=network.nearestRoad(open);
      const clearance=free.freeAt(open.x,open.z,.35);
      const roadDistance=clearance?(near?.distance??Infinity):Infinity;
      const entrance=site&&Math.abs((site.front.x-center.x)*n.x+(site.front.z-center.z)*n.z)<.38;
      const door=length>11&&roadDistance>3.1&&roadDistance<=26&&(i+index)%2===0&&
        (!site||Math.hypot(site.front.x-open.x,site.front.z-open.z)>6);
      addFrontage(layers,{center,n,length,height:city==='shanghai'&&height<24?height-1.2:height,
        seed:index*13+i,site:entrance?site:null,door,roadDistance,
        bays:Math.max(1,Math.round(length/3.3)),storey});
    }
  }

  function tree(x,z,scale,seed=0) {
    stats.trees++;
    const y=3.55*scale;
    for(let b=0;b<7;b++){
      const a=b*2.397+seed;
      const r=(b===6?0:.56+seedNoise(seed,b)*.93)*scale;
      const rise=(b===6?2.23:.96+seedNoise(seed,b+23)*1.06)*scale;
      const dx=Math.cos(a)*r,dz=Math.sin(a)*r;
      branches.add(x+dx*.5,y+rise*.5-.61*scale,z+dz*.5,.079*scale,Math.hypot(r,rise),.079*scale,
        Math.PI-a,'#6b5946',Math.atan2(r,rise));
      for(let k=0;k<4;k++){
        const tint=['#659456','#6d9247','#82a655','#608642','#8b9d55'][(seed+b+k)%5];
        const size=(2.58+.4*seedNoise(k,b))*scale;
        foliage.add(x+dx,y+rise-.31*scale,z+dz,size,size*.9,1,a+k*1.02,tint,k*.33,k===3?-1.14:.1);
      }
    }
  }

  // Painted edge lines, tactile tiles, drain grates and seams stay below the
  // tyre contact patches. They never become new collision surfaces.
  function markings(x,z,y,angle,length,side,tactile,wide) {
    const c=Math.cos(angle),s=Math.sin(angle);
    const part=(along,out,w,d,tint,dy=0)=>{
      hardware.add(x+c*along+s*side*out,y+dy,z-s*along+c*side*out,w,.005,d,angle,tint);
    };
    part(0,-.17,length,.087,'#d9d3bc');
    part(0,-.32,length,.032,'#484a48');
    if(tactile) {
      part(0,wide?1.12:.72,length,.295,'#b89854',tactile);
      for(let j=-2;j<=2;j++)part(0,(wide?1.12:.72)+j*.055,length,.018,'#cfb574',tactile+.004);
    }
    for(let offset=-length*.5+2;offset<length*.5-.45;offset+=13){
      part(offset,-.61,.78,.43,'#303638',.004);
      for(let j=-4;j<=4;j++)part(offset+j*.073,-.61,.028,.39,'#696e6c',.008);
    }
  }
  function gridRoads(roads) {
    for(const u of roads) {
      exits.add({x:u,z:-depth/2},{x:u,z:depth/2},15);
      exits.add({x:-width/2,z:u},{x:0,z:u},15);
    }
    for(const x of roads) for(const segment of roads.slice(0,-1)){
      for (const side of [-1,1]) {
        if(x<180||side<0)markings(x+side*7.5,segment+30,.027,Math.PI/2,35,side,.141,true);
        markings(segment+30,x+side*7.5,.027,0,35,side,.141,true);
      }
    }
  }
  function road(a,b,w) {
    exits.add(a,b,w);
    const length=Math.hypot(b.x-a.x,b.z-a.z);
    if(length<18 || w<6) return;
    const angle=Math.atan2(a.z-b.z,b.x-a.x);
    for (const s of [-1,1]) markings(
      (a.x+b.x)*.5+Math.sin(angle)*s*w*.5,(a.z+b.z)*.5+Math.cos(angle)*s*w*.5,
      .052,angle,length-11,s,-.023,false);
  }
  let illuminate, skyline;
  function update(view) {
    const {night=false,rain=0,x=0,z=0}=view;
    illuminate(view);
    dusk.value=Number(night);
    skyline.update();
    glow.emissiveIntensity=night?2.1:.29;
    fabric.emissiveIntensity=night?1.46:.17;
    for(const board of boards)board.emissiveIntensity=night?.97:.16;
    for(const [mat,base] of wet){
      mat.roughness=base.roughness*(1-rain*.76);
      mat.color.copy(base.color).multiplyScalar(1-.33*rain);
    }
    for(const batch of batches)batch.update(x,z);
  }
  function chooseDoors(locations, accessible) {
    const sites=[];
    const gap=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
    const options=layers.candidates.filter(p=>
      locations.every(q=>gap(p,q)>20 && gap(p.front,q)>20) && accessible(p));
    // Spread the enterable shops over the route, favouring food variety
    // and those within walking distance of the first pickup.
    options.sort((a,b)=>gap(a,locations[0])-gap(b,locations[0]));
    for(const spacing of [78,34,16]){
      for(const p of options) {
        if(sites.length>=12)break;
        if (sites.some(q=>gap(p,q)<spacing))continue;
        const {front,approach,variant,x,z,style}=p;
        p.mark();
        sites.push({id:'extra-'+(sites.length+1),name:shopName(style),type:'restaurant',front,approach,variant,x,z});
      }
    }
    layers.candidates.length=0;
    return sites;
  }
  function finish(locations,accessible) {
    skyline=addSkyline(root,city,width,depth,dusk,exits.routes);
    stats.skyline=skyline.count;
    stats.approaches=skyline.approaches;
    const entrances=chooseDoors(locations,accessible);
    for (const site of locations) serviceFront(layers,site,city==='qinghe');
    illuminate=streetLighting(root,city,[...locations,...entrances]);
    panels.finish();
    for(const batch of batches)batch.finish();
    parent.traverse(node=>{
      const mat=node.material;
      if(!mat)return;
      if(mat.userData?.pavement)wet.set(mat,{color:mat.color.clone(),roughness:mat.roughness});
      if(mat.emissiveMap&&mat.emissiveMap===mat.map&&mat.map.isCanvasTexture)boards.add(mat);
    });
    update({x:locations[0]?.x,z:locations[0]?.z});
    return {entrances,update,stats:()=>({...stats,extras:entrances.length,
      detailCount:batches.reduce((n,b)=>n+b.total,0),
      nearbyDetails:batches.reduce((n,b)=>n+b.visible,0)})};
  }
  return {gridBuilding,polygon,gridRoads,road,tree,finish,dusk};
}
