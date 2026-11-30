import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { christChurch } from './vendor/christ-church.js';
import parameters from './parameters.json' with {type:'json'};

const sourceId = 'way/509641361';
const average = points => points.reduce((c, p) => [c[0]+p[0]/points.length, c[1]+p[1]/points.length], [0,0]);
const signedArea = ring => ring.reduce((s, p, i) => {
  const q = ring[(i+1)%ring.length];
  return s + p[0]*q[1] - q[0]*p[1];
}, 0) / 2;

// OSM may rotate or reverse the vertex list when the footprint is edited. Match
// all eight surveyed plan corners while retaining the southern projecting porch.
function fitToCurrentFootprint(footprint) {
  const source = parameters.originalPlan;
  const ring = footprint.rings[0].map(p => [p.x,p.z]);
  if (ring.length === source.length+1 && Math.hypot(ring[0][0]-ring.at(-1)[0],ring[0][1]-ring.at(-1)[1]) < .02) ring.pop();
  if (ring.length !== source.length) return null;
  const centre = average(ring);
  const offsets = ring.map(([x,z]) => [x-centre[0],z-centre[1]]);
  if (signedArea(source)*signedArea(offsets) < 0) offsets.reverse();
  const [e,n] = parameters.sourceAxisEastNorth;
  const base = average(source);
  const expected = source.map(p => {
    const x = p[0]-base[0], z = p[1]-base[1];
    return [e*x+n*z, -n*x+e*z];
  });
  let best, leastError = Infinity;
  for (let start=0; start<ring.length; start++) {
    const ordered = offsets.map((_, i) => offsets[(i+start)%ring.length]);
    const error = ordered.reduce((sum,p,i) => sum + (p[0]-expected[i][0])**2 + (p[1]-expected[i][1])**2, 0);
    if (error < leastError) { leastError = error; best = ordered; }
  }
  // A major future geometry edit should use the district mesh until its
  // identity and tower orientation have been checked again.
  return leastError / ring.length > 9 ? null : {centre, target:best};
}

function batchForGame(authored) {
  const batches = new Map(), result = new THREE.Group();
  authored.traverse(part => {
    if (!part.isMesh) return;
    const tag = part.userData.materialTag;
    const bucket = part.userData.structuralWall ? 'walls' : tag === 'glass' ? 'glazing' : 'masonry';
    const geo = part.geometry, count = geo.attributes.position.count;
    const tint = new Float32Array(count*3);
    for (let i=0; i<count; i++) part.material.color.toArray(tint,i*3);
    geo.setAttribute('color', new THREE.BufferAttribute(tint,3));
    if (!batches.has(bucket)) batches.set(bucket,[]);
    batches.get(bucket).push(geo);
    part.material.dispose();
  });
  for (const [kind, parts] of batches) {
    const geometry = mergeGeometries(parts,false);
    const glazing = kind==='glazing';
    const mat = new THREE.MeshStandardMaterial({
      vertexColors:true, roughness:glazing ? .25 : .84, metalness:glazing ? .32 : 0, side:THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry,mat);
    mesh.name='shamian-church-'+kind; mesh.castShadow=!glazing; mesh.receiveShadow=true;
    result.add(mesh);
    for (const part of parts) part.dispose();
  }
  return result;
}

function entranceInscription(controls) {
  if (typeof document === 'undefined') return null;
  const c=document.createElement('canvas');
  c.width=384; c.height=88;
  const ctx=c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle='#594d37';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='600 61px "Songti SC","SimSun",serif';
  ctx.fillText('SHAMIAN CHURCH',c.width/2,c.height/2,c.width*.94);
  const texture=new THREE.CanvasTexture(c);
  texture.colorSpace=THREE.SRGBColorSpace;
  const a=controls[3], b=controls[4], dx=b[0]-a[0], dz=b[1]-a[1];
  const length=Math.hypot(dx,dz), offset=.24;
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(length*.64,.42),
    new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false}));
  sign.position.set((a[0]+b[0])/2-dz/length*offset,7.46,(a[1]+b[1])/2+dx/length*offset);
  sign.rotation.y=-Math.atan2(dz,dx);
  sign.name='Shamian Church porch inscription';
  return sign;
}

export function createShamianLandmark(footprint) {
  if (footprint?.feature?.id?.split(':')[0] !== sourceId) return null;
  const fit = fitToCurrentFootprint(footprint);
  if (!fit) return null;
  const model = christChurch({...parameters,planFit:{source:parameters.originalPlan,target:fit.target}});
  const group = batchForGame(model);
  const inscription = entranceInscription(fit.target);
  if (inscription) group.add(inscription);
  group.name = 'Shamian Christ Church';
  group.position.set(fit.centre[0],0,fit.centre[1]);
  group.userData = {
    osmId:sourceId, name:group.name, estimatedTowerHeight:parameters.parameters.towerTopM,
    horizontalControls:fit.target.map(([x,z])=>[x+fit.centre[0],z+fit.centre[1]]),
    heightSource:'architectural estimate', sourceRevision:'8e985efd338e85692b78c28c163c77e3daf08342',
  };
  return group;
}
