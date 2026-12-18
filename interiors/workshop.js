import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Keep the image data and repeat sampling shared. The geometry carries UVs
// measured in metres, including on the short faces of a cabinet.
const textures = new Map();
function surface(name) {
  if (!textures.has(name)) {
    const loader=new T.TextureLoader();
    function map(suffix) {
      const texture=loader.load('./interior-art/'+name+'_'+suffix+'.webp');
      if (suffix==='diff') texture.colorSpace=T.SRGBColorSpace;
      texture.wrapS=texture.wrapT=T.RepeatWrapping;
      texture.anisotropy=4;
      return texture;
    }
    textures.set(name,{map:map('diff'), normalMap:map('nor_gl'), roughnessMap:map('rough')});
  }
  return textures.get(name);
}
export function releaseTextures() {
  for (const maps of textures.values()) for (const texture of Object.values(maps)) texture.dispose();
  textures.clear();
}

export function workshop(scene) {
  const geometry=new Map(), materials=new Map(), batches=new Map(), labels=[];
  const root=new T.Group();
  root.name='fitted-interior';
  scene.add(root);
  const finishes={
    wood:['kitchen_wood',1.14], floor:['interior_tiles',2.17], stone:['floor_tiles_04',2.36],
    boards:['oak_wood_planks',2.0], plaster:['painted_plaster_wall',2.24],
  };
  function material(key) {
    if (materials.has(key)) return materials.get(key);
    const opts = {roughness:.73};
    if (finishes[key]) Object.assign(opts, surface(finishes[key][0]),{normalScale:new T.Vector2(.55,.55),roughness:.94});
    if (key==='metal') Object.assign(opts,{metalness:.72,roughness:.34});
    if (key==='china') Object.assign(opts,{roughness:.19,metalness:.04});
    if (key==='glass') Object.assign(opts,{transparent:true,opacity:.19,roughness:.09,depthWrite:false,metalness:.17});
    const m = key==='light' ? new T.MeshBasicMaterial({color:new T.Color(2.25,2.1,1.9)}) : new T.MeshStandardMaterial(opts);
    materials.set(key,m);
    return m;
  }
  const dummy=new T.Object3D(), color=new T.Color();
  const space = new T.Matrix4();
  function frame(x,y,z,yaw,draw) {
    const old=space.clone();
    space.multiply(new T.Matrix4().makeRotationY(yaw).setPosition(x,y,z));
    draw();
    space.copy(old);
  }
  function add(kind, paint, x,y,z,w,h,d, finish='paint', rotation=[], round=0) {
    const size=finishes[finish]?.[1];
    const id=kind+(round||size ? [w,h,d,round,size].join('/') : '');
    let shape=geometry.get(id);
    if (!shape) {
      if (kind==='box' && (round||size)) {
        shape=round ? new RoundedBoxGeometry(w,h,d,2,Math.min(round,w/2,h/2,d/2)) : new T.BoxGeometry(w,h,d);
        if (size) {
          const {position:p,normal:n,uv}=shape.attributes;
          for (let i=0;i<p.count;i++) {
            uv.setXY(i,(Math.abs(n.getX(i))>.5?p.getZ(i):p.getX(i))/size,
              (Math.abs(n.getY(i))>.5?p.getZ(i):p.getY(i))/size);
          }
        }
      } else if (kind==='ball') shape=new T.SphereGeometry(.5,16,10);
      else if (kind==='pot') shape=new T.CylinderGeometry(.5,.36,1,24);
      else if (kind==='cylinder') shape=new T.CylinderGeometry(.5,.5,1,28);
      else shape=new T.BoxGeometry();
      geometry.set(id,shape);
    }
    const key=id+finish;
    if (!batches.has(key)) batches.set(key,{shape,finish,parts:[]});
    dummy.position.set(x,y,z);
    dummy.scale.set(...(size||round?[1,1,1]:[w,h,d]));
    dummy.rotation.set(rotation[0]??0,rotation[1]??0,rotation[2]??0);
    dummy.updateMatrix();
    batches.get(key).parts.push([dummy.matrix.clone().premultiply(space),color.set(paint).clone()]);
  }
  function box(...p) { add('box',...p); }
  function ball(...p) { add('ball',...p); }
  function cylinder(paint,x,y,z,diameter,height,finish='paint',rot=[],taper=false) {
    add(taper?'pot':'cylinder',paint,x,y,z,diameter,height,diameter,finish,rot);
  }
  function sign(x,y,z,w,h,lines,{bg='#722b21',ink='#fff0c9',yaw=0,lit=false,align='center',border=true}={}) {
    const c=document.createElement('canvas'); c.width=768; c.height=Math.round(c.width*h/w);
    const g=c.getContext('2d');
    g.fillStyle=bg;
    g.fillRect(0,0,c.width,c.height);
    if (border) {
      g.lineWidth=3;g.strokeStyle=ink;g.globalAlpha=.69;
      g.strokeRect(12,12,c.width-24,c.height-24);g.globalAlpha=1;
    }
    const step=(c.height-30)/lines.length;
    g.textBaseline='middle';g.textAlign=align;g.fillStyle=ink;
    lines.forEach((text,i)=>{
      g.font='650 '+Math.floor(step*.67)+'px "PingFang SC","Microsoft YaHei",Arial,sans-serif';
      g.fillText(text,align==='center'?384:42,15+step*(i+.52),694);
    });
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    labels.push(map);
    const face=new T.Mesh(new T.PlaneGeometry(w,h),lit?new T.MeshBasicMaterial({map}):new T.MeshStandardMaterial({map,roughness:.58}));
    face.position.set(x,y,z);
    face.rotation.y=yaw;
    face.applyMatrix4(space);
    face.receiveShadow=!lit;
    root.add(face);
  }
  function finish(shadows=true) {
    for (const {shape,finish,parts} of batches.values()) {
      const mesh = new T.InstancedMesh(shape,material(finish),parts.length);
      parts.forEach(([m,c],i)=>{mesh.setMatrixAt(i,m);mesh.setColorAt(i,c)});
      mesh.receiveShadow = finish!=='light' && finish!=='glass';
      mesh.castShadow = shadows && mesh.receiveShadow;
      if (finish==='glass') mesh.layers.set(3);
      root.add(mesh);
    }
    batches.clear();
  }
  function dispose() {
    root.traverse(o=>{
      if (o.isInstancedMesh) o.dispose();
      else if(o.isMesh) {o.material.dispose();o.geometry.dispose();}
    });
    for (const g of geometry.values()) g.dispose();
    for (const m of materials.values()) m.dispose();
    for (const t of labels) t.dispose();
    root.removeFromParent();
  }
  return {frame,box,ball,cylinder,sign,finish,dispose};
}
