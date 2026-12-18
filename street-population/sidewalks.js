import { CITY } from '../city3d.js';
import { distance, projectSegment } from '../real-maps/navigation.js';

const along = (p, t, metres, side = 0) => ({
  x:p.x + t.x * metres + t.z * side, z:p.z + t.z * metres - t.x * side,
});
const separation = (p, {a, b}) => distance(p, a===b ? a : projectSegment(p,a,b));
const north = {x:0,z:1}, east = {x:1,z:0};
export const randomFor = (i) => {
  const value = Math.sin((i + 23.6) * 127.19) * 43758.5453;
  return value - Math.floor(value);
};

function mappedKerbs(district) {
  const sides = [];
  for (const road of district.roads) {
    if (/motorway|trunk|steps|construction|proposed/.test(road.kind) ||
        /no|private/.test(road.access) || road.tunnel === 'yes' || Number(road.layer || 0) !== 0) continue;
    for (let i = 1; i < road.points.length; i++) {
      const [x,z] = road.points[i-1], [ex,ez] = road.points[i];
      const length = Math.hypot(ex-x,ez-z);
      if (length < 2.5) continue;
      const t = {x:(ex-x)/length, z:(ez-z)/length};
      const n = Math.max(1, Math.round(length/13));
      const margin = Math.max(2.1, (road.width || 5)/2 + .92);
      for (let j=0; j<n; j++) for (const side of [-1,1]) {
        const p = along({x,z},t,length*(j+.5)/n,side*margin);
        sides.push({p,t,length:Math.min(18,length/n-.66),side});
      }
    }
  }
  return sides;
}

function gridKerbs() {
  const sides = [];
  for (const cross of CITY.roads) for (const d of [-1,1]) for (let block=-180;block<180;block+=60) {
    for (const plus of [16,29,43]) for (const t of [north,east]) {
      const at = cross + d * 9.04, k = block+plus;
      if (t===north && at>188) continue;
      const p = t===north ? {x:at,z:k} : {x:k,z:at};
      sides.push({p,t,length:11.5,side:t===north ? d : -d});
    }
  }
  // Keep the riding corridor, the practice cone and the fragile wooden bays clear.
  for (const x of [191.25,202.25,205.55,208.95]) for (let z=-207;z<215;z+=13.8)
    sides.push({p:{x,z},t:north,length:12,side:1});
  return sides;
}

function boxesClear(p, boxes) {
  return !boxes.some(b=>p.x>=b.minX-.45 && p.x<=b.maxX+.45 && p.z>=b.minZ-.45 && p.z<=b.maxZ+.45);
}

// Reserve a short line beside the pickup shelf before loose street props
// are laid out. Leave the staff patrol, door corridor and marked bike bay open.
export function shopCustomers({locations, district, scenery}, paths) {
  const lines=[];
  for(const shop of locations) {
    if(shop.type!=='restaurant')continue;
    const nearest=v=>CITY.roads.reduce((a,b)=>Math.abs(a-v)<Math.abs(b-v)?a:b);
    const dx=nearest(shop.x)-shop.x, dz=nearest(shop.z)-shop.z;
    const face=shop.approach ?? (Math.abs(dx)<Math.abs(dz) ?
      {x:Math.sign(dx),z:0} : {x:0,z:Math.sign(dz)});
    const shelf=along(shop,face,-.24,-4.12);
    const safe=p=>{
      if(!boxesClear(p,scenery) || paths.some(path=>separation(p,path)<.98)) return false;
      if (!district) {
        return !CITY.roads.some(v=>Math.min(Math.abs(p.x-v),Math.abs(p.z-v))<8.15) &&
          distance(p,{x:8.43,z:13.35})>1.9 && distance(p,{x:8.5,z:16.3})>1.35;
      }
      if(!district.freeAt(p.x,p.z,.54) || !district.clearSegment(p,shelf,.07) ||
        distance(p,district.spawn)<4.45 || distance(p,district.exploreSpawn)<5.4) return false;
      if(district.couriers.some(a=> distance(p,a)<2.4 ||
        distance(p,{x:a.bikeX,z:a.bikeZ})<2.5))return false;
      const road=district.nearestRoad(p);
      return road.distance>Math.max(2.4,(road.road.width || 5)*.5+.24);
    };
    for(const out of [.18,.86,-.51,1.51]) {
      const first=along(shop,face,out,-5.7);
      if(!safe(first))continue;
      const second=along(shop,face,out+.17,-6.88);
      lines.push({home:first,face:shelf,a:first,b:first,role:'customer',speed:1.12,phase:.56});
      if(safe(second))lines.push({home:second,face:first,a:second,b:second,role:'phone',speed:1.08,phase:.71});
      break;
    }
  }
  return lines;
}

// The same coordinates always get the same neighbours. The crowds occupy
// sidewalks and plazas rather than scattering across a rectangular map tile.
export function sidewalkRoutes({district,locations,scenery,walkways}) {
  const openings = district ? [district.spawn,district.exploreSpawn] : [
    {x:196,z:96}, {x:6.4,z:21}, {x:0,z:-10},
  ];
  const couriers = district?.couriers ?? [];
  const roads = district ? mappedKerbs(district) : gridKerbs();
  const clear = p => {
    if (openings.some(home=>distance(p,home)<5.7)) return false;
    if (locations.some(place=>distance(p,place)<5.6 ||
      (place.roadPoint && separation(p,{a:place,b:place.roadPoint}) < 2.25))) return false;
    if (couriers.some(home=>distance(p,home)<3.3 || distance(p,{x:home.bikeX,z:home.bikeZ})<2.5)) return false;
    if (walkways.some(line=>separation(p,line)<1.1)) return false;
    if (!boxesClear(p,scenery)) return false;
    if (!district) return !(p.x < 188 &&
      CITY.roads.some(v=>Math.min(Math.abs(p.z-v),Math.abs(p.x-v)) < 8.27));
    return district.freeAt(p.x,p.z,.48);
  };
  const nearest = p => Math.min(...openings.map(q=>distance(q,p)));
  // Give the approaches to the first delivery and the promenade priority,
  // then distribute the remaining routes across the entire neighbourhood.
  roads.forEach((s,i)=>{
    const d=nearest(s.p);
    s.order=d<48 ? d : 50+randomFor(i)*500;
  });
  roads.sort((a,b)=>a.order-b.order);
  const routes=[];
  function add(a,b,side,t,near) {
    const length = distance(a,b);
    if (length < 1.8) return;
    if (district && !district.clearSegment(a,b,.44)) return;
    // Each line is sampled at both ends and in between, including at
    // intersections where the source road for a mapped kerb may change.
    const n=Math.ceil(length/2.2);
    for(let i=0;i<=n;i++) {
      const p=along(a,t,length*i/n);
      if(routes.some(line => Math.abs(p.x-line.x) < line.length/2+1.5 &&
        Math.abs(p.z-line.z) < line.length/2+1.5 && separation(p,line) < 1.48)) return;
      if(district) {
        const edge=district.nearestRoad(p);
        if (!edge || edge.distance < Math.max(1.78,(edge.road.width || 4)*.49)) return;
      }
    }
    const index=routes.length, middle=along(a,t,length*.5);
    const social=length>=2.1 && randomFor(index*5+2)<.23;
    const pair=!social && length>6.5 && randomFor(index*3+7)<.34;
    const route={...middle,a,b,side,t,length,social,pair};
    if (pair) {
      const lateral=.91*side;
      const a2=along(a,t,0,lateral), b2=along(b,t,0,lateral);
      const valid=(!district || district.clearSegment(a2,b2,.44)) &&
        Array.from({length:n+1},(_,i)=>along(a2,t,length*i/n)).every(p=>clear(p) &&
          !routes.some(line=>separation(p,line)<1.05));
      if (valid) route.friend={a:a2,b:b2};
    }
    const gap=near ? 2.8 : 4.5;
    if (routes.some(r=>distance(middle,r)<gap)) return;
    routes.push(route);
  }
  for (const {p,t,length,side,order} of roads) {
    if (routes.length >= 220) break;
    const near=order<48;
    const n=Math.max(3,Math.ceil(length/.75));
    let start=null, end=null;
    for(let i=0;i<=n;i++) {
      const q=along(p,t,length*(i/n-.5));
      if(clear(q)) {start??=q;end=q;}
      else if(start){ add(start,end,side,t,near);start=end=null; }
    }
    if (start) add(start,end,side,t,near);
  }
  return routes;
}
