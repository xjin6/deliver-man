import {distance,footprintOf,makeFootprintIndex,projectSegment} from '../real-maps/navigation.js';

// Small game-authored secondary courtyards occupy the otherwise bare verge.
// Keep them separate from surveyed buildings, all mapped roads (including
// footpaths), walking routes, delivery aprons, landmarks, parks and water.
export function planInfill({data,network,activity,locations,landmark,polygons,fixtures,solids}) {
  const bounds={minX:-data.width/2,maxX:data.width/2,minZ:-data.depth/2,maxZ:data.depth/2};
  const index=makeFootprintIndex([...polygons,...fixtures,
    ...[...data.parks,...data.water].map(footprintOf).filter(Boolean)],bounds);
  const reserved=[...locations,...landmark.landmarks,...landmark.reserved,...solids];
  const paths=[...activity.walkerPaths];
  for(const loc of locations)paths.push({a:loc.front,b:loc.roadPoint});
  for(const actor of activity.couriers) {
    reserved.push(actor,{x:actor.bikeX,z:actor.bikeZ});
    for(const [x,z] of actor.route)paths.push({a:actor,b:{x,z}});
  }
  const corridors=[];
  for (const road of data.roads)for(let i=1;i<road.points.length;i++){
    const [x,z]=road.points[i-1],[bx,bz]=road.points[i];
    corridors.push({a:{x,z},b:{x:bx,z:bz},r:(road.width||5)*.5});
  }
  const lots=[],trees=[],clearances=[];
  function clear(p,r,planting) {
    if(!index.freeAt(p.x,p.z,r+.58))return false;
    if(reserved.some(q=>distance(p,q)<r+(q.r?1.2:planting?5.8:8)))return false;
    if(paths.some(({a,b})=>distance(p,projectSegment(p,a,b))<r+2))return false;
    if(clearances.some(q=>distance(q,p)<q.r+r+(planting?.9:1.5)))return false;
    for(const {a,b,r:w} of corridors){
      if(p.x<Math.min(a.x,b.x)-w-r-2||p.z<Math.min(a.z,b.z)-w-r-2||
         p.x>Math.max(a.x,b.x)+w+r+2||p.z>Math.max(a.z,b.z)+w+r+2)continue;
      if(distance(p,projectSegment(p,a,b))<r+w+(planting?.7:1.82))return false;
    }
    return true;
  }
  const first=locations[0];
  const streets=[...network.edges].sort((a,b)=>distance(a.u,first)-distance(b.u,first));
  function visit(spacing,fn){
    let seed=0;
    for (const {u,v,road} of streets){
      const length=distance(u,v);
      if(length<.5)continue;
      const dx=(v.x-u.x)/length,dz=(v.z-u.z)/length;
      for(let l=Math.min(spacing*.5,length*.5);l<length;l+=spacing) {
        for(const side of [1,-1]){
          const n={x:-dz*side,z:dx*side};
          const at=(offset)=>({x:u.x+dx*l-n.x*((road.width||5)*.5+offset),
            z:u.z+dz*l-n.z*((road.width||5)*.5+offset)});
          if(fn(at,n,seed++))return;
        }
      }
    }
  }
  // Place the larger blocks first, then fill smaller plots with one-storey
  // arcades. Bounding circles reserve enough room to walk around each lot.
  for (const [width,depth,spacing] of [[18,10,19],[10,6,12]]) {
    const r=Math.hypot(width,depth)*.5;
    visit(spacing,(at,n,seed)=>{
      if(lots.length>=(data.id==='beijing'?59:32))return true;
      const p=at(r+2.8+seed%3);
      if (!clear(p,r,false))return;
      const ring=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[
        p.x+(u*n.z*width+v*n.x*depth)*.5,p.z+(-u*n.x*width+v*n.z*depth)*.5]);
      const height=(width>12?3+seed%4:1+seed%2)*3.32;
      const poly=footprintOf({rings:[ring],height,id:'courtyard-'+lots.length,kind:'courtyard'});
      lots.push({poly,p,n,width,depth,height,seed});clearances.push({...p,r});
    });
  }
  visit(9.2,(at,n,seed)=>{
    if(trees.length>=120)return true;
    const p=at(2.3+seed%3*.89);
    if(!clear(p,.92,true)||trees.some(q=>distance(q,p)<7.42))return;
    trees.push({...p,seed,n});
    clearances.push({...p,r:1});
  });
  return {lots,trees};
}
