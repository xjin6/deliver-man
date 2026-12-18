import reference from './reference.json' with {type:'json'};

// Coordinates of the open-eyed bind pose, projected from a 308 mm window.
// Each point is reused by the shape solver and by the colour projection.
export const {points,triangles}=reference;
const norm=v=>Math.hypot(...v);
const unit=v=>v.map(x=>x/Math.max(norm(v),1e-7));
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const mid=(a,b)=>a.map((x,i)=>(x+b[i])/2);
const cross=([a,b,c],[x,y,z])=>[b*z-c*y,c*x-a*z,a*y-b*x];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
export function fade(a,b,x){
  const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);
}
function basis(m){
  const left=mid(m[33],m[133]),right=mid(m[263],m[362]);
  const origin=mid(left,right),h=unit(sub(right,left));
  const n=unit(cross(h,sub(m[152],m[10])));
  return {origin,axes:[h,cross(n,h),n]};
}
const root=basis(points);
export function align(m){
  if(!Array.isArray(m)||m.length<468||!m.every(p=>p.length===3&&p.every(Number.isFinite)))
    throw Error('没有找到清楚的面部，请换一张正面照。');
  const {origin,axes}=basis(m);
  const projected=m.slice(0,468).map(p=>axes.map(axis=>dot(axis,sub(p,origin))));
  const [across,height]=[projected[454][0]-projected[234][0],projected[152][1]-projected[10][1]];
  if(across<96||height<100||axes[2][2]<.72)throw Error('请放大面部，选一张更接近正面的照片。');
  const expectedWidth=projectedSpan(points,234,454),expectedHeight=projectedSpan(points,152,10);
  const scale=.49*expectedWidth/across+.51*expectedHeight/height;
  const delta=projected.map((p,i)=>root.origin.map((v,k)=>
    clamp(v+scale*(p[0]*root.axes[0][k]+p[1]*root.axes[1][k]+p[2]*root.axes[2][k])-points[i][k],-53,53)));
  // Without foreshortening correction a slightly tilted selfie can pull
  // the entire jaw off centre. Remove shear estimated along the midline.
  const shear=(delta[152][0]-delta[168][0])/(points[152][1]-points[168][1]);
  for(let i=0;i<delta.length;i++)delta[i][0]-=shear*(points[i][1]-points[168][1])*.89;
  const aperture=Math.abs(projected[159][1]-projected[145][1])+Math.abs(projected[386][1]-projected[374][1]);
  const weight=fade(.68,.98,axes[2][2])*(.52+.48*fade(.045,.105,aperture/across));
  const tilt=(projected[133][1]-projected[33][1]+projected[362][1]-projected[263][1])/across;
  const width=(projected[133][0]-projected[33][0]+projected[263][0]-projected[362][0])/across;
  return {delta,weight,aperture:aperture/across,slope:axes[2][2],scale,width,tilt};
}

function projectedSpan(m,a,b) {
  const v=sub(m[a],m[b]);
  return Math.hypot(dot(v,root.axes[0]),dot(v,root.axes[1]));
}

// Move the lid margins without scaling the corneas. A blink still needs to
// end at exactly the same rim on a short or tall eye opening.
export function apertures(samples){
  const best=samples.reduce((a,b)=>a.weight>b.weight?a:b);
  const baseline=align(points);
  return [clamp(.90*(best.width/baseline.width-1),-.15,.19),
    clamp((best.aperture/baseline.aperture-1)*.9,-.14,.29),
    clamp((best.tilt-baseline.tilt)*1.6,-.09,.09)];
}

// Moving least squares with a local constant basis. Estimate displacements
// in neighbouring landmark regions, never pin a single skin vertex directly
// to a noisy detection. The lattice spans cheeks, sides of jaw and neck.
export const grid={x:180,y:140,cols:65,rows:67,pitch:10};
export function solve(samples) {
  if(samples.length<1||samples.length>3)throw Error('请选择一到三张同一个人的照片。');
  const total=samples.reduce((sum,s)=>sum+s.weight,0);
  const offsets=points.map((_,i)=>[0,1,2].map(c=>
    samples.reduce((sum,s)=>sum+s.delta[i][c]*s.weight,0)/total));
  const {cols,rows,pitch}=grid;
  const result=new Int16Array(cols*rows*3);
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const x=grid.x+i*pitch,y=grid.y+j*pitch;
    let sum=0,dx=0,dy=0,dz=0;
    const cheeks=fade(140,230,Math.abs(x-500));
    const spread=1/(2*(30+27*cheeks)**2);
    for(let k=0;k<points.length;k++){
      const [px,py]=points[k],d=((x-px)**2+(y-py)**2)*spread;
      if(d>16)continue;
      const w=Math.exp(-d);
      sum+=w;
      const v=offsets[k];dx+=w*v[0];dy+=w*v[1];dz+=w*v[2];
    }
    const f=fade(142,268,y)*fade(800,730,y)*fade(315,227,Math.abs(x-500))/(sum+.0002);
    const ix=(j*cols+i)*3;
    result[ix]=Math.round(clamp(f*dx*.84,-36,36)*10);
    result[ix+1]=Math.round(clamp(f*dy*.81,-36,36)*10);
    result[ix+2]=Math.round(clamp(f*dz*.39,-21,21)*10);
  }
  return result;
}
export function project(x,y){return [500-x/.000308,500+(1.574-y)/.000308];}
export function displacement(field,x,y,z){
  const [u,v]=project(x,y);
  const s=(u-grid.x)/grid.pitch,t=(v-grid.y)/grid.pitch;
  if(s<0||t<0||s>=grid.cols-1||t>=grid.rows-1||z>-.025)return [0,0,0];
  const i=Math.floor(s),j=Math.floor(t),fx=s-i,fy=t-j;
  const k=(j*grid.cols+i)*3,r=grid.cols*3;
  const factor=.0000308*fade(-.025,-.085,z);
  const value=o=>((field[k+o]*(1-fx)+field[k+o+3]*fx)*(1-fy)+
    (field[k+r+o]*(1-fx)+field[k+r+o+3]*fx)*fy)*factor;
  return [-value(0),-value(1),value(2)];
}
