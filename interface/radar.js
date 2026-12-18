import {districtBase,mapProjection} from '../real-maps/cartography.js';
import {CITY} from '../city3d.js';

const tau=Math.PI*2;
const paper='#15242a', ivory='#fff9ec', amber='#ffc566';
function dot(c,x,y,r,fill,stroke=paper,w=3){
  c.beginPath();c.arc(x,y,r,0,tau);
  c.fillStyle=fill;c.fill();
  if(w){c.lineWidth=w;c.strokeStyle=stroke;c.stroke();}
}
function trace(c,points,width,color){
  if(points.length<2)return;
  c.strokeStyle=color;c.lineWidth=width;
  c.beginPath();
  for(let i=0;i<points.length;i++){
    const {x,z}=points[i];
    if(i)c.lineTo(x,z);else c.moveTo(x,z);
  }
  c.stroke();
}

// A single cached road sheet is sampled at local scale. The full north-up
// district and all of its destinations remain available on the phone.
export function createRadar(ctx,city,region) {
  const sheet=document.createElement('canvas'), size=1536;
  sheet.width=sheet.height=size;
  const c=sheet.getContext('2d');
  c.fillStyle=paper;c.fillRect(0,0,size,size);
  const map=mapProjection(region.data?city.bounds:
    {minX:CITY.min,maxX:CITY.max,minZ:CITY.min,maxZ:CITY.max},size,8);
  if(region.data)districtBase(c,region.data,size,'radar');
  else {
    c.fillStyle='#274653';c.fillRect(map.x(212),0,size,size);
    c.fillStyle='#34444a';
    for(const b of city.colliders)c.fillRect(map.x(b.minX),map.z(b.minZ),
      (b.maxX-b.minX)*map.scale,(b.maxZ-b.minZ)*map.scale);
    c.fillStyle='#778185';
    const w=map.scale*9;
    for(const n of CITY.roads){
      c.fillRect(map.x(n)-w/2,0,w,size);c.fillRect(0,map.z(n)-w/2,size,w);
    }
  }
  const radius=ctx.canvas.width/2;
  let bearing;
  return function draw({state,foot,heading,path,target,parked,closures}) {
    // Keep north fixed on foot so turning the camera alone never rotates
    // the city. On a vehicle, navigation follows the direction of travel.
    const yaw=foot?0:heading;
    const change=yaw-(bearing??yaw);
    bearing=state.time<.25||bearing==null||foot?yaw:bearing+Math.atan2(Math.sin(change),Math.cos(change))*.8;
    const scale=radius/(foot?53:88);
    const project=p=>({x:(p.x-state.x)*scale,z:(p.z-state.z)*scale});
    ctx.save();
    ctx.fillStyle=paper;ctx.fillRect(0,0,2*radius,2*radius);
    ctx.translate(radius,radius);
    ctx.lineJoin=ctx.lineCap='round';
    ctx.save();ctx.rotate(bearing);
    const m=scale/map.scale;
    ctx.drawImage(sheet,-map.x(state.x)*m,-map.z(state.z)*m,size*m,size*m);
    for(const b of closures){
      ctx.fillStyle='#df825395';
      ctx.fillRect((b.minX-state.x)*scale,(b.minZ-state.z)*scale,
        (b.maxX-b.minX)*scale,(b.maxZ-b.minZ)*scale);
    }
    for(const place of city.locations){
      if(target?.id===place.id)continue;
      const p=project(place);
      if(Math.hypot(p.x,p.z)<radius-16)dot(ctx,p.x,p.z,6,place.type==='restaurant'?'#efb378':'#adcec4');
    }
    for(const obj of parked){
      if(!obj)continue;
      const p=project(obj);
      if(Math.hypot(p.x,p.z)<radius-16)dot(ctx,p.x,p.z,8,'#183037','#89dbd4',4);
    }
    if(target){
      const line=path.map(project);
      if(line.length)line[0]={x:0,z:0};
      trace(ctx,line,16,'#463522ac');trace(ctx,line,9,amber);
      const p=project(target),clamp=Math.min(1,(radius-21)/Math.max(1,Math.hypot(p.x,p.z)));
      dot(ctx,p.x*clamp,p.z*clamp,15,amber,paper,4);
      dot(ctx,p.x*clamp,p.z*clamp,5,paper,null,0);
    }
    ctx.restore();
    ctx.save();ctx.rotate(bearing-state.heading);
    const grad=ctx.createRadialGradient(0,0,12,0,0,99);
    grad.addColorStop(0,'#e1fffd5a');grad.addColorStop(1,'#caf7ff00');
    ctx.fillStyle=grad;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(-71,-92);ctx.lineTo(71,-92);ctx.fill();
    ctx.shadowColor='#0a151f90';ctx.shadowBlur=8;
    ctx.beginPath();ctx.moveTo(0,-26);ctx.lineTo(18,17);ctx.lineTo(0,10);ctx.lineTo(-18,17);ctx.closePath();
    ctx.strokeStyle='#0d242d';ctx.lineWidth=6;ctx.stroke();
    ctx.fillStyle=ivory;ctx.fill();ctx.restore();
    const nx=Math.sin(bearing)*(radius-22),ny=-Math.cos(bearing)*(radius-22);
    dot(ctx,nx,ny,18,'#182427ed',null,0);
    ctx.fillStyle=ivory;ctx.font='bold 24px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('N',nx,ny+1);
    ctx.restore();
  };
}
