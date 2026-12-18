import * as T from 'three';
import { headAttachment } from './headwear.js';
import { unpack } from './sculpts.js';
import atlas from './features.json' with {type:'json'};

export const hairColors=[0x211d1e,0x362522,0x623b28,0x834331,0xb58851,0x28364b,0x788284,0xbbb8ab];
const velvet=[0x273644,0xb55942,0x284d45,0x806647,0x3a3651,0xaf9364];
const styles=['natural','short02','short03','afro01','bob02','short04','short04','bob01'];

// Six independent, anatomically fitted MPFB sculpt channels, in addition to
// the existing cheek, jaw, soft-tissue and bridge controls. Each row combines
// them only once so expressions and speech never erase personal features.
const channels=['age','fullness','contour','taper','alae','lipBow','angular','soft','mandible','nasalBridge'];
const faces=[
  [.04,.04,.15,.21,.06,.09,.46,.17,.02,.20],
  [.11,.37,-.23,.06,.08,.48,.04,.58,-.18,-.24],
  [.24,-.15,.76,.18,-.19,-.04,.52,.04,.31,.61],
  [.30,.24,.04,.71,.45,.66,.16,.24,-.34,-.04],
  [.02,-.14,-.16,.65,-.26,.75,.21,.59,-.48,.36],
  [.11,.61,.11,.01,.57,.16,.39,.28,.11,-.44],
  [.39,-.1,.72,.28,.07,-.46,.78,.0,.24,.5],
  [.47,.15,.43,-.55,.46,.42,.14,.21,.25,-.27],
  [.63,.53,.19,-.05,.86,.06,.21,.32,.25,.09],
  [.04,.08,-.49,.82,-.55,.18,.10,.88,-.25,.05],
  [.14,-.25,.87,-.12,-.12,.14,.35,.02,.38,-.34],
  [.22,.18,-.44,-.37,.66,-.31,.62,.16,-.12,.10],
  [.32,.71,-.25,.28,.31,.49,.02,.31,-.1,.32],
  [.54,-.2,.65,.08,.35,.05,.76,.04,.02,.02],
  [.79,-.23,.56,.62,.25,-.40,.06,.26,-.34,.65],
  [.85,.40,.65,-.38,.48,-.04,.17,.14,.14,.11],
  [.06,-.18,-.48,.55,-.26,.36,.38,.33,-.23,.47],
  [.17,.23,.26,-.11,-.25,.51,.22,.32,-.31,-.57],
  [.33,-.21,.52,.86,.25,-.32,.14,.06,-.63,.12],
  [.49,.69,.04,-.26,.81,.46,.2,.27,.05,-.15],
  [.64,.45,-.39,.05,.29,.34,.29,.59,-.13,-.24],
  [.78,-.26,.85,.07,.21,-.23,.58,.05,.09,.63],
  [.89,.28,.21,.75,.76,-.2,.34,.14,-.3,.22],
  [.97,.73,.35,-.41,.44,-.08,.16,.02,.05,.01],
];

const meshes=new Map(), textures=new Map(), hairMaterials=new Map();
const bounded=(n,count,fallback=0)=>Number.isInteger(n) && n>=0 && n<count?n:fallback;
function map(key,src) {
  if(typeof document==='undefined')return null;
  if(!textures.has(key)) {
    const texture=new T.TextureLoader().load(src);
    texture.name='portrait-'+key;
    texture.anisotropy=4;
    texture.colorSpace=key==='mask'?T.NoColorSpace:T.SRGBColorSpace;
    textures.set(key,texture);
  }
  return textures.get(key);
}

function cut(name,shape) {
  const key=name+'/'+shape;
  if(meshes.has(key))return meshes.get(key);
  const part=atlas.styles[name];
  const position=Float32Array.from(unpack(part[shape],Int16Array),x=>x*.0001);
  // Draw the long sweep toward the ear, with the ends curling back under
  // the jaw. Leave the hairline and parting on the fitted crown.
  if(name==='bob01')for(let i=0;i<position.length;i+=3) {
    const x=position[i], y=position[i+1];
    const fall=1-T.MathUtils.smoothstep(y,-.065,.086);
    const amount=T.MathUtils.smoothstep(x,.046,.11);
    position[i]-=.028*amount*fall;
    position[i+1]-=.013*amount*fall;
    position[i+2]-=.013*amount*fall;
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(position,3));
  g.setAttribute('uv',new T.Uint16BufferAttribute(unpack(part.uv,Uint16Array),2,true));
  g.setIndex(new T.Uint16BufferAttribute(unpack(part.index,Uint16Array),1));
  g.computeVertexNormals();
  meshes.set(key,g);
  return g;
}
function haircut(head,shape,hair,style,tone) {
  const key=styles[style], dye=hairColors[tone];
  if (!style) {
    const code=shape+'-natural-'+tone;
    if(!hairMaterials.has(code)) {
      const m=hair.material.clone();
      m.color.set(dye).multiplyScalar(shape==='kitchen'?7:15);
      hairMaterials.set(code,m);
    }
    hair.material=hairMaterials.get(code);
    return;
  }
  hair.visible=false;
  const code=key+tone;
  if(!hairMaterials.has(code)){
    const tint=new T.Color(dye).multiplyScalar(2.38);
    const mat=new T.MeshStandardMaterial({color:tint,map:map(key,atlas.styles[key].map),
      alphaTest:.33,side:T.DoubleSide,roughness:.68});
    mat.name='hair-fibers-'+key;
    hairMaterials.set(code,mat);
  }
  const obj=new T.Mesh(cut(key,shape),hairMaterials.get(code));
  obj.name='portrait-hair-'+key;
  obj.castShadow=true;obj.receiveShadow=true;
  head.add(obj);
}

function brows(actor,role,shape,face,tone) {
  const obj=actor.getObjectByName(role+'-brows');
  const style=face%6;
  const key=shape+'/brow-'+style;
  if (!meshes.has(key)) {
    const geo=obj.geometry.clone();
    const p=geo.attributes.position;
    const [thickness,arch,slope,height]=[
      [1,0,0,0], [1.21,.003,-.002,-.0007], [.86,.001,.001,.002],
      [1.24,-.001,.001,.0004], [1,.004,.002,0], [.9,.003,-.002,.001],
    ][style];
    let mean=0;
    for(let i=0;i<p.count;i++)mean+=p.getY(i)/p.count;
    for(let i=0;i<p.count;i++){
      const x=Math.abs(p.getX(i)), y=p.getY(i), u=(x-.035)/.025;
      const shift=(y-mean)*(thickness-1)+height+slope*u+arch*Math.exp(-((u-.32)**2)*3);
      p.setY(i,y+shift);
      p.setZ(i,p.getZ(i)-.0015+.2*shift);
    }
    meshes.set(key,geo);
  }
  obj.geometry=meshes.get(key);
  const shade='brows/'+tone;
  if (!hairMaterials.has(shade)) {
    const mat=obj.material.clone();
    mat.color.set(tone>=6?0xefe4dc:0x80716a);
    mat.opacity=tone>=6?.72:1;
    hairMaterials.set(shade,mat);
  }
  obj.material=hairMaterials.get(shade);
}

function complexion(material,shape,age,beard,tone,marks) {
  const mat=material.clone(), detail=map('mask',atlas.mask);
  const pigment=shape==='kitchen'?'female':'male';
  const dye=new T.Color(hairColors[tone]).multiplyScalar(.52);
  if(beard===1)dye.lerp(new T.Color(0x76493b),.42);
  const features=new T.Vector4(age,[0,.50,.24,.99][beard],beard===2?.57:0,marks);
  const mature=map(pigment,atlas.mature[pigment]);
  mat.customProgramCacheKey=()=> 'portrait-ink-v1';
  mat.onBeforeCompile=shader=>{
    shader.uniforms.faceDetail={value:detail};
    shader.uniforms.ageTexture={value:mature};
    shader.uniforms.features={value:features};
    shader.uniforms.whiskers={value:dye};
    shader.fragmentShader='uniform sampler2D faceDetail, ageTexture; uniform vec4 features; uniform vec3 whiskers;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',`
        #include <map_fragment>
        #ifdef USE_MAP
        vec2 faceUV=vec2(vMapUv.x*(2048./1092.),1.-(1.-vMapUv.y)*(2048./2044.));
        vec4 traces=texture2D(faceDetail,faceUV)*step(faceUV.x,1.);
        float age=smoothstep(.20,.88,features.x);
        vec3 mature=texture2D(ageTexture,faceUV).rgb;
        float coverage=1.-smoothstep(.45,.52,abs(faceUV.y-.5));
        coverage*=1.-smoothstep(.38,.49,abs(faceUV.x-.5));
        diffuseColor.rgb=mix(diffuseColor.rgb, mature*diffuse, age*.95*coverage);
        float maturity=traces.b*features.x;
        float pigment=max(0.,traces.a-.51)*features.w;
        float stubble=smoothstep(.0,.83,traces.r);
        float growth=clamp(stubble*features.y+traces.g*features.z,0.,.97);
        diffuseColor.rgb*=1.-vec3(.49,.55,.52)*(maturity+pigment);
        diffuseColor.rgb=mix(diffuseColor.rgb,whiskers*1.24,growth);
        #endif`);
  };
  return mat;
}

export function fitPortrait({profile, role, shape, variant=0, group, head, skin, hair}) {
  if(!profile)return;
  const face=bounded(profile.face,24), beard=bounded(profile.beard,4);
  const tone=bounded(profile.hairTone,hairColors.length);
  const ornament=bounded(profile.accessory,6);
  const covered=role!=='civilian' && !(role==='player'&&profile.noHelmet);
  const style=covered?0:bounded(profile.hair,styles.length);
  const values=faces[face];
  channels.forEach((name,i)=>{
    const index=skin.morphTargetDictionary[name];
    if(index!==undefined)skin.morphTargetInfluences[index]=values[i];
  });
  const age=values[0];
  skin.material=complexion(skin.material,shape,age,beard,tone,(face*17%7)/6);
  if(profile.skin && role!=='civilian')
    skin.material.color.set(profile.skin).lerp(new T.Color(0xffffff),.39).multiplyScalar(1.25);
  haircut(head,shape,hair,style,tone);
  brows(group,role,shape,face,tone);
  if(style===5)headAttachment(head,shape,'knot',null,hairColors[tone]);
  if(style===6)headAttachment(head,shape,'cap',velvet[(face+variant)%velvet.length]);
  if(ornament)headAttachment(head,shape,ornament);
  const width=1+.025*values[1]-.024*values[3]+.019*Math.cos(face*4.12);
  head.scale.x*=width;
  head.scale.y*=1+.024*Math.sin(face*4.9);
  if(role==='player') {
    // The rider shares one equipment rig. Keep leg length, seat and eye
    // level unchanged while varying breadth and depth around that frame.
    const [x,z]=[[.922,.99],[1,1],[1.073,1.019],[1.085,1.092],[1.122,1.045]][bounded(profile.build,5,1)];
    group.scale.x=x;
    group.scale.z=z;
    head.scale.x/=Math.sqrt(x);
    head.scale.z/=Math.sqrt(z);
  } else if(role!=='rider') {
    const build=bounded(profile.build,5,1);
    const [x,z]=[[.905,.88],[1,1],[1.083,1.049],[1.15,1.21],[1.168,1.11]][build];
    group.scale.x=group.scale.y*x;
    group.scale.z=group.scale.y*z;
    // Torso width is not skull width. Keep heads fitted to their own gear.
    head.scale.x*=1/Math.sqrt(x);
    head.scale.z*=1/Math.sqrt(z);
  }
  group.userData.portrait={face,style,tone,ornament,beard,age};
  const own=skin.material;
  return {dispose(){own.dispose();}};
}
