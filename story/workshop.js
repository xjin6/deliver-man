import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Each rigid part gets one draw per finish, even when made of many tiny pieces
// (speaker grilles, whiskers, tripod clamps). Coordinates are metres, +Z front.
export function part(parent, name, x = 0, y = 0, z = 0) {
  const group = new T.Group();
  group.name = name;
  group.position.set(x, y, z);
  parent.add(group);
  return group;
}

export function painter() {
  const paint = new T.MeshStandardMaterial({vertexColors:true, roughness:.74});
  const metal = new T.MeshStandardMaterial({vertexColors:true, roughness:.34, metalness:.48});
  const light = new T.MeshBasicMaterial({vertexColors:true});
  const shadow = new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false});
  const rgb = new T.Color(), rotation = new T.Euler(), transform = new T.Matrix4();
  const batches = new Map();

  function add(geometry, color, x, y, z, finish = paint, angles = []) {
    if (geometry.index) {
      const original = geometry;
      geometry = original.toNonIndexed();
      original.dispose();
    }
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    geometry.deleteAttribute('uv');
    if (angles.length) {
      rotation.set(angles[0] || 0, angles[1] || 0, angles[2] || 0);
      geometry.applyMatrix4(transform.makeRotationFromEuler(rotation));
    }
    geometry.translate(x, y, z);
    const count = geometry.attributes.position.count;
    if (!geometry.attributes.color) {
      const colors = new Float32Array(count * 3);
      rgb.set(color);
      for (let i=0; i<count; i++) rgb.toArray(colors,i*3);
      geometry.setAttribute('color', new T.BufferAttribute(colors,3));
    }
    if (!batches.has(finish)) batches.set(finish, []);
    batches.get(finish).push(geometry);
  }
  function box(color,x,y,z,w,h,d,finish,round=0,angles) {
    const shape = round ? new RoundedBoxGeometry(w,h,d,2,round) : new T.BoxGeometry(w,h,d);
    add(shape,color,x,y,z,finish,angles);
  }
  function ball(color,x,y,z,rx,ry,rz,finish,angles) {
    const shape = new T.SphereGeometry(1,20,12).scale(rx,ry,rz);
    add(shape,color,x,y,z,finish,angles);
  }
  function disc(color,x,y,z,r,h,finish,angles,base=r) {
    add(new T.CylinderGeometry(r,base,h,24),color,x,y,z,finish,angles);
  }
  function tube(color,r,points,finish,steps=16) {
    const path = new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
    add(new T.TubeGeometry(path,steps,r,7),color,0,0,0,finish);
  }
  // Soft contact in doorways out of reach of direct sunlight. A single
  // vertex-alpha batch shadows the feet without an extra light or texture.
  function shade(x,z,rx,rz,strength=.48,y=.003) {
    const g=new T.PlaneGeometry(rx*2,rz*2,10,10).rotateX(-Math.PI/2);
    const p=g.attributes.position, c=new Float32Array(p.count*4);
    for(let i=0;i<p.count;i++) {
      const r=Math.hypot(p.getX(i)/rx,p.getZ(i)/rz);
      c[4*i+3]=strength*(1-T.MathUtils.smoothstep(r,.15,1));
    }
    g.setAttribute('color',new T.BufferAttribute(c,4));
    add(g,null,x,y,z,shadow);
  }
  function finish(parent) {
    for (const [material,geometries] of batches) {
      const mesh = new T.Mesh(mergeGeometries(geometries), material);
      mesh.castShadow = mesh.receiveShadow = !material.isMeshBasicMaterial;
      parent.add(mesh);
      for (const g of geometries) g.dispose();
    }
    batches.clear();
  }
  // A printed or backlit plate affixed directly to the prop.
  function plate(parent,x,y,z,w,h,bg,ink,text,yaw=0) {
    if (typeof document==='undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width=512; canvas.height=Math.round(512*h/w);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle=bg;ctx.fillRect(0,0,512,canvas.height);
    ctx.fillStyle=ink;ctx.strokeStyle=ink;ctx.lineWidth=2;
    ctx.strokeRect(6,6,500,canvas.height-12);
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='700 '+Math.round(canvas.height*.64)+'px "PingFang SC","Microsoft YaHei",sans-serif';
    ctx.fillText(text,256,canvas.height*.54,469);
    const map = new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    const mesh = new T.Mesh(new T.PlaneGeometry(w,h),
      new T.MeshStandardMaterial({map,roughness:.61,emissiveMap:map,emissive:0xffffff,emissiveIntensity:.36}));
    mesh.position.set(x,y,z);mesh.rotation.y=yaw;parent.add(mesh);
    return mesh;
  }
  return {add,box,ball,disc,tube,paint,metal,light,plate,shade,finish};
}
