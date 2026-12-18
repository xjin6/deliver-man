import * as T from 'three';
import { leavesTexture } from '../real-maps/district-surfaces.js';
import { skylineMaterial } from './skyline-material.js';
import { stone } from './surfaces.js';

// Decorative road continuations start exactly on the map clip line. Never
// register a walkable or drivable route through an unmodelled district.
export function streetExits(width,depth) {
  const routes=[];
  function end(a,b,w) {
    const nearX=Math.abs(Math.abs(a.x)-width/2)<.07;
    const nearZ=Math.abs(Math.abs(a.z)-depth/2)<.07;
    if(!nearX&&!nearZ)return;
    const length=Math.hypot(a.x-b.x,a.z-b.z);
    if(length<.1)return;
    const dx=(a.x-b.x)/length,dz=(a.z-b.z)/length;
    if(!((nearX&&dx*Math.sign(a.x)>.52)||(nearZ&&dz*Math.sign(a.z)>.52)))return;
    if(routes.some(p=>Math.hypot(p.x-a.x,p.z-a.z)<w*.4))return;
    routes.push({...a,dx,dz,w});
  }
  return {routes,add(a,b,w){end(a,b,w);end(b,a,w)}};
}
function roadDistance(p,x,z) {
  const dx=x-p.x,dz=z-p.z;
  const along=T.MathUtils.clamp(dx*p.dx+dz*p.dz,0,164);
  return Math.hypot(dx-along*p.dx,dz-along*p.dz)-p.w/2;
}

function batch(root,geometry,name,material) {
  const dummy=new T.Object3D(), matrices=[],colors=[],patterns=[];
  function place(x,y,z,w,h,d,yaw,tint,tilt=0,pattern=null) {
    dummy.position.set(x,y+h/2,z);
    dummy.rotation.set(tilt,yaw,0,'YXZ');
    dummy.scale.set(w,h,d);
    dummy.updateMatrix();
    matrices.push(dummy.matrix.clone());
    colors.push(new T.Color(tint));
    if(pattern)patterns.push(...pattern);
  }
  function finish() {
    if(!matrices.length)return;
    if(patterns.length)geometry.setAttribute('pattern',new T.InstancedBufferAttribute(new Float32Array(patterns),4));
    const mesh=new T.InstancedMesh(geometry,material,matrices.length);
    mesh.name=name;
    if(material.alphaTest)mesh.layers.set(3);
    for(let i=0;i<matrices.length;i++){
      mesh.setMatrixAt(i,matrices[i]);
      mesh.setColorAt(i,colors[i]);
    }
    mesh.computeBoundingSphere();
    root.add(mesh);
  }
  return {place,finish};
}

// All dimensions and setbacks are in metres. Street-level podiums, mixed
// mid-rise housing and the high towers are separate bands, so a skyline
// seen from the road also has a continuous, believable foot.
export function addSkyline(root,city,width,depth,night={value:0},exits=[]) {
  let seed=[...city].reduce((n,c)=>n*31+c.charCodeAt(0),5)>>>0;
  function dice(){seed=Math.imul(seed,1664525)+1013904223>>>0;return seed/4294967296;}
  const choose=a=>a[Math.floor(dice()*a.length)];
  const box=new T.BoxGeometry();
  const finish=skylineMaterial(night);
  const facades=batch(root,new T.BoxGeometry(),'outside-district-skyline',finish);
  const rounded=batch(root,new T.CylinderGeometry(.5,.5,1,24),'skyline-glass-rotundas',finish);
  const details=batch(root,box,'skyline-trim',new T.MeshStandardMaterial({roughness:.73}));
  const glow=new T.MeshBasicMaterial({color:0xffffff});
  const lamps=batch(root,box,'skyline-lights',glow);
  const pavement=batch(root,box,'continuation-roads',stone('asphalt','#eeeeee'));
  const foliage=batch(root,new T.PlaneGeometry(),'district-edge-trees',
    new T.MeshLambertMaterial({map:leavesTexture(),alphaTest:.38,side:T.DoubleSide}));
  const bay=city==='qinghe', river=city==='guangzhou';
  const roof=0x686c6d, cap=0xb7b7af, bronze=0x9c8372;
  const towers=[];
  const awayFromRoad=(x,z,r)=>exits.every(p=>roadDistance(p,x,z)>r);
  function grove(x,z,scale) {
    const h=(4.5+dice()*2.2)*scale;
    details.place(x,-.16,z,.27,h,.23,dice(),0x51483d);
    const w=h*(.75+dice()*.26);
    const tint=choose([0x839846,0x6f8d44,0x637b51,0x759560]);
    for(let i=0;i<4;i++)
      foliage.place(x,h*.48,z,w,w*.91,1,i*Math.PI/4,tint,(i%2-.5)*.54);
  }

  // Near the edge, the ground outside the survey is still visible from a
  // moving camera. Frame it with trees, retaining walls and shop canopies.
  const streetLevel=bay?.012:.048;
  for(const p of exits) {
    const angle=Math.atan2(p.dx,p.dz);
    const offset=(v,u)=>[p.x+p.dx*v+p.dz*u,p.z+p.dz*v-p.dx*u];
    const h=streetLevel;
    const [x,z]=offset(82,0);
    pavement.place(x,h-.1,z,p.w,.1,164,angle,0xffffff);
    for(const sign of [-1,1]){
      const [a,b]=offset(82,sign*(p.w/2-.24));
      details.place(a,h+.013,b,.112,.012,164,angle,0xddd9be);
    }
    if(p.w>7)for(let k=4;k<121;k+=8) {
      const [a,b]=offset(k,0);
      details.place(a,h+.016,b,.163,.02,3.45,angle,0xe5cb8e);
    }
    for(let step=6;step<101;step+=11)for(const sign of [-1,1]) {
      const [a,b]=offset(step,sign*(p.w/2+1.8));
      if(!awayFromRoad(a,b,.61))continue;
      grove(a,b,.92);
      if(step%22!==6)continue;
      const [u,v]=offset(step+4,sign*(p.w/2+.8));
      details.place(u,-.12,v,.13,7.35,.13,angle,0x515456);
      const [i,j]=offset(step+4,sign*(p.w/2-.16));
      details.place(i,7.17,j,2.17,.126,.186,angle,0x616b70);
      const [k,m]=offset(step+4,sign*(p.w/2-.92));
      lamps.place(k,7.11,m,.61,.085,.33,angle,0xffdeb1);
    }
  }
  const tint=[0xe9f3f5,0xffe9ce,0xd2e0dd,0xf8f1e8,0xefe2cb,0xe7efff];
  function building(x,z,yaw,w,d,row) {
    const home=row===0 || (row===1&&dice()<.52);
    const floors=home?choose([4,5,6,6,7,8,10,11,13]):
      Math.floor(8+row*3+dice()*(5+row*3)+(dice()>.86?10:0));
    const level=home?3.13:3.69;
    const paint=choose(tint);
    const style=home?choose(city==='beijing'?[0,0,1,1,2]:[0,1,2,2,6]):choose([3,4,5,5,6]);
    const round=style>=3 && style<6 && row>1 && towers.length%5===1;
    const step=!home&&floors>16?Math.floor(floors*(.64+dice()*.19)):floors;
    const s=Math.sin(yaw),c=Math.cos(yaw);
    const podium=row===0?4.2:6.86;
    const height=podium+floors*level;
    function trim(u,v,y,a,b,h,col,angle=0,lit=false) {
      (lit?lamps:details).place(x+c*u+s*v,y,z-s*u+c*v,a,h,b,yaw,col,angle);
    }
    function block(y,a,b,n,skin,h,bayWidth) {
      facades.place(x,y,z,a,h,b,yaw,paint,0,[skin,bayWidth,n,height]);
    }
    // A windowed plinth, shadow reveal and fascia mark the street line.
    block(-.19,w+1.55,d+1.55,row===0?1:2,row===0?7:4,podium+.19,4.2);
    trim(0,0,podium-.52,w+2.18,d+2.18,.55,home?0x8e8175:roof);
    trim(0,0,.02,w+1.72,d+1.72,.33,0x474541);
    if(round){
      const rise=height-podium;
      rounded.place(x,podium,z,w,rise,d,yaw,paint,0,[style,-3.34,floors,height]);
      rounded.place(x,height,z,w*.84,3.78,d*.84,yaw,0x77919b,0,[4,-3.34,1,height]);
      trim(0,0,height+3.78,w*.44,d*.42,3.04,cap);
      towers.push({x,z,w,d,style,height,round});
      return;
    }
    block(podium,w,d,step,style,step*level,home?3.24:3.62);
    let upperW=w,upperD=d;
    if(step<floors) {
      const split=podium+step*level;
      trim(0,0,split-.44,w+.63,d+.63,.53,roof);
      upperW*=.68+.22*dice();upperD*=.65+.28*dice();
      block(split,upperW,upperD,floors-step,style,level*(floors-step),3.62);
    }
    if(home) {
      if(row===0) {
        for(const side of [-1,1]) {
          const width=w/(Math.round(w/6)+1);
          for(let i=-w*.5+width;i<w*.5-.6;i+=width) {
            trim(i,side*(d*.5+1),-.16,.36,.55,4.25,0xb1a58f);
          }
          const canopy=choose([0x863323,0x3f6256,0x345765,0xb18e60]);
          trim(0,side*(d*.5+1.29),2.88,w+.77,.95,.35,canopy);
          trim(0,side*(d*.5+1.75),2.837,w+.17,.12,.101,0xffd782,0,true);
        }
        // Recessed stair bays, window surrounds and stacked enclosed balconies.
        for(const sign of [-1,1]){
          const u=w*.27*sign;
          trim(u,d*.5+.195,podium,.64,.46,height-podium,style===0?0xcdb49b:0x948575);
          trim(u,d*.5+.469,podium,.28,.14,height-podium,0x5a6666);
          for(let k=1;k<floors;k++){
            trim(-u*.59,d*.5+.46,podium+k*level-.18,3.14,1.04,.22,cap);
            trim(-u*.59,d*.5+.9,podium+k*level,3.14,.148,.56,bronze);
          }
        }
      }
      const pitched=style===0||city==='shanghai'&&dice()<.62;
      if(pitched) {
        for(const side of [-1,1]) trim(0,side*d*.25,height+d*.061,w+.84,d*.54,.24,0x9a634d,.243*side);
        trim(0,0,height+d*.123,w+.94,.44,.33,0x703f30);
      } else {
        trim(0,0,height,w+.60,d+.60,.43,cap);
        trim(w*.18,0,height+.33,w*.35,d*.55,2.34,0xb5ad9c);
        if(dice()>.32) trim(w*.18,0,height+2.58,.2,.2,4.24,0x777e83);
      }
    } else {
      const edge=choose([0x444e56,0xb4aaa1,0xc1c1b5,0x658188]);
      const lift=2+dice()*4;
      const core=choose([.37,.48,.69]);
      trim(0,0,height-.31,upperW+.63,upperD+.63,.82,edge);
      trim(0,0,height+.5,upperW*core,upperD*.75,lift,roof);
      trim(0,0,height+lift+.55,upperW*core+.56,upperD*.76,.53,edge);
      if(style===3||style===5) {
        for(let i=-2;i<=2;i++){
          trim(i*w*.214,d*.5+.09,podium,.42,.71,step*level+.75,edge);
        }
      } else {
        const n=choose([4,5,6,8]);
        for(let f=n;f<step;f+=n)trim(0,0,podium+f*level-.23,w+.62,d+.62,.51,edge);
      }
      if(dice()<.42) {
        trim(0,0,height-.36,upperW+.69,upperD+.69,.21,0xffd69c,0,true);
        trim(0,0,height+lift+1,.61,.61,height*.094,0x888b89);
        trim(0,0,height+lift+.91+height*.094,.61,.61,.78,0xe16541,0,true);
      }
    }
    towers.push({x,z,w,d,style,height});
  }
  for(let side=0;side<(bay?3:4);side++) {
    const vertical=side>=2, sign=side%2===0?-1:1;
    const length=vertical?depth:width, border=vertical?width/2:depth/2;
    const across=river&&side===1;
    const point=(u,v)=>vertical?[sign*(border+v),u]:[u,sign*(border+v)];
    const yaw=[0,Math.PI,Math.PI/2,-Math.PI/2][side];
    if(across){
      const water=new T.Mesh(new T.PlaneGeometry(width+204,147),
        new T.MeshStandardMaterial({color:0x578688,roughness:.25,metalness:.22}));
      water.name='shamian-opposite-bank';
      water.rotation.x=-Math.PI/2;
      water.position.set(0,-.03,border+73.5);
      root.add(water);
    }
    for(let row=0;row<4;row++) {
      const spacing=[32,44,49,56][row];
      // The outer corners of the two perpendicular rows meet at a mitre.
      // This fills diagonal vistas without placing blocks over one another.
      const corner=[27,72,141,239][row]-(vertical?[31,41,54,67][row]:0);
      const end=bay&&!vertical?190:length*.5+corner;
      const start=-length*.5-corner;
      for(let u=start;u<end;u+=spacing){
        const w=spacing*(.55+.31*dice()),d=spacing*(.42+.24*dice());
        const dist=[30,76,143,228][row]+dice()*[9,16,34,58][row]+(across?143:0);
        const [x,z]=point(u+dice()*4,dist);
        if(!awayFromRoad(x,z,Math.hypot(w,d)/2+1.5))continue;
        if(bay && x+Math.hypot(w,d)/2>=212)continue;
        if(river && vertical && z+w/2>depth/2-4 && dist<94)continue;
        building(x,z,yaw+(dice()-.5)*(row===0?.072:.48),w,d,row);
      }
    }
    // Discontinuous planting at the boundary leaves open road sight lines.
    const v=across?149:6.5;
    for(let u=-length/2;u<length/2;u+=7.9) {
      const [x,z]=point(u,v+dice()*4);
      if(!awayFromRoad(x,z,3.8) || (bay&&x>201))continue;
      grove(x,z,.89+.35*dice());
      details.place(x,-.1,z,vertical?1.61:7.78,.49,vertical?7.78:1.61,0,0x625748);
      details.place(x,.39,z,vertical?1.54:7.75,.67+dice()*.41,vertical?7.75:1.54,0,0x5e7741);
    }
  }
  for (const group of [facades,rounded,details,lamps,pavement,foliage])group.finish();
  return {night,count:towers.length,approaches:exits.length,towers,
    update(){glow.color.setScalar(.31+night.value*2.1);}};
}
