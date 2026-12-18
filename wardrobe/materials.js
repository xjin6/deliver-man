import {BufferGeometry,Color,DoubleSide,Float32BufferAttribute,MeshStandardMaterial,CanvasTexture,SRGBColorSpace} from 'three';

const soles = new WeakMap();
export function shoeShell(source,shape,work) {
  if(soles.has(source))return soles.get(source);
  const g=new BufferGeometry();
  for(const [k,attr] of Object.entries(source.attributes))g.setAttribute(k,attr);
  g.setIndex(source.index);
  const {position:p,uv}=g.attributes;
  const values=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++) {
    const u=uv.getX(i), v=uv.getY(i), y=p.getY(i),z=p.getZ(i);
    const trousers=shape==='kitchen'? y<.94 :
      shape==='courier'? u<.59&&v<.44 : y<1.005&&v>.41;
    values[i*3]=work?Number(trousers):y-(shape==='kitchen'?.008:0);
    values[i*3+1]=z;
    values[i*3+2]=Math.abs(p.getX(i));
  }
  g.setAttribute('zone',new Float32BufferAttribute(values,3));
  soles.set(source,g);
  return g;
}
export function coloredMaterial(source,kind) {
  const mat=source.clone();
  mat.color.set(0xffffff);
  const base={value:new Color()},second={value:new Color()};
  mat.userData.base=base;mat.userData.second=second;
  mat.customProgramCacheKey=()=> 'courier-tailored-'+kind;
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{fabricBase:base,fabricSecond:second});
    let zone='';
    if(kind!=='shell'){
      zone='varying vec3 fabricZone;\n';
      shader.vertexShader='attribute vec3 zone;\n'+zone+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n fabricZone=zone;');
    }
    const shoe=`
      float y=fabricZone.x, z=fabricZone.y;
      float stitch=step(.72,sin(z*169.+y*148.))*smoothstep(.020,.035,y)*(1.-smoothstep(.064,.078,y))*
        smoothstep(-.138,-.117,z)*(1.-smoothstep(-.05,-.026,z));
      vec3 shoeColor=mix(vec3(.83,.785,.71),fabricBase,smoothstep(.021,.027,y));
      shoeColor=mix(shoeColor,vec3(.052,.049,.047),1.-smoothstep(.008,.013,y));
      shoeColor=mix(shoeColor,fabricSecond,stitch*.90);
      diffuseColor.rgb=shoeColor*clamp(luma*3.2+.48,.4,1.28);
    `;
    const work=`
      vec3 dye=mix(fabricBase,fabricSecond,smoothstep(.41,.57,fabricZone.x));
      diffuseColor.rgb=mix(dye*clamp(luma*5.4+.42,.28,1.13),diffuseColor.rgb,smoothstep(.40,.72,luma));
    `;
    const shell=`
      float saturated=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b))-min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b));
      diffuseColor.rgb=mix(diffuseColor.rgb,fabricBase*clamp(luma*7.3+.19,.24,1.27),smoothstep(.018,.064,saturated));
    `;
    shader.fragmentShader=zone+'uniform vec3 fabricBase; uniform vec3 fabricSecond;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>','#include <map_fragment>\n float luma=dot(diffuseColor.rgb,vec3(.31,.57,.12));\n'+
      (kind==='shoe'?shoe:kind==='shell'?shell:work));
  };
  return mat;
}

// Original screen prints. The alpha mask is mixed with the actor's chosen
// embroidery colour in the same draw as the cloth, without a peeling decal.
let labels;
function transfers() {
  if (labels)return labels;
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=1536;canvas.height=1024;
  const g=canvas.getContext('2d');
  if(!g)return null;
  const text=['FIELD','07','NORTH','STUDIO','COAST','DAY TRIP','RIVER','23','WORKS','RIDGE','CROSSING','TIDE'];
  for(let j=0;j<12;j++){
    const x=(j%4+.5)*384,y=(Math.floor(j/4)+.5)*1024/3;
    g.save();g.translate(x,y);g.strokeStyle='#fff';g.fillStyle='#fff';
    g.textAlign='center';g.textBaseline='middle';
    if(j===7||j===1) {
      g.font='italic 900 241px Arial';g.fillText(text[j],-11,27,315);
      g.font='bold 33px Arial';g.fillText(j===7?'DISTRICT':'UNION',0,-95);
      g.globalCompositeOperation='destination-out';
      g.font='italic 900 241px Arial';g.lineWidth=7;g.strokeText(text[j],-11,27,315);
    } else {
      g.lineWidth=10;
      if(j===4||j===2) {
        g.beginPath();g.arc(0,-22,98,0,Math.PI*2);g.fill();
        g.globalCompositeOperation='destination-out';
        for(let k=0;k<4;k++) {
          g.beginPath();g.moveTo(-148,-33+k*25);
          g.bezierCurveTo(-43,-86+k*25,39,31+k*25,144,-33+k*25);g.stroke();
        }
        g.globalCompositeOperation='source-over';
        g.font='italic 900 67px Arial';g.fillText(text[j],-5,119,330);
      } else {
        g.strokeRect(-165,-86,330,172);
        g.font='bold 84px Arial';g.fillText(text[j],0,-22,292);
        g.font='bold 25px Arial';g.fillText('S E R I E S   /   0'+j,0,43,250);
      }
    }
    g.restore();
  }
  labels=new CanvasTexture(canvas);labels.colorSpace=SRGBColorSpace;labels.anisotropy=4;
  return labels;
}

const fragment=`
varying vec3 vSwatch;
varying vec2 vClothUV;
varying vec2 vInk;
varying vec3 cutPoint;
uniform vec3 fibre[8];
uniform float motif;
uniform sampler2D transfer;
uniform float graphic;
uniform float trousers;

float woven(float coordinate,float radius) {
  float width=max(.001,fwidth(coordinate));
  float distanceToYarn=abs(fract(coordinate+.5)-.5);
  float ink=1.-smoothstep(radius-width*.60,radius+width*.60,distanceToYarn);
  return mix(ink,2.*radius,smoothstep(.18,.82,width));
}

vec3 garment() {
  int channel=int(vSwatch.x+.5);
  vec3 yarn=fibre[channel];
  vec2 p=vClothUV;
  if(vSwatch.y>.5) {
    float ink=0.;
    if (motif<.5) {
      ink=0.;
    } else if (motif<1.5) {
      ink=.76*woven(p.y*13.,.162);
    } else if (motif<2.5) {
      vec2 q=p*11.3;
      float bars=woven(q.x,.144)+woven(q.y,.144);
      yarn*=1.-.21*bars;
      ink=max(max(woven(q.x+.26,.024),woven(q.y+.26,.024))*.77,
        max(woven(q.x+.04,.027),woven(q.y+.04,.027))*.41);
    } else if (motif<3.5) {
      ink=woven(p.y*91.+abs(fract(p.x*23.)-.5)*3.7,.17)*.32;
    } else if (motif<4.5) {
      ink=woven(p.x*36.,.041)*.48;
    } else if (motif<5.5) {
      vec2 q=p*29.;
      float dotD=length(fract(vec2(q.x+floor(q.y)*.5,q.y))-.5);
      ink=(1.-smoothstep(.088,.128,dotD))*.81*(1.-smoothstep(.24,.66,fwidth(q.x)));
    } else if (motif<6.5) {
      float curve=p.y*33.+.33*sin(p.x*42.);
      ink=max(.49*woven(curve,.104),.37*woven(curve+.23,.031));
    } else {
      vec2 q=vec2(p.x*10.+p.y*7.4,p.x*10.-p.y*7.4);
      float grid=max(woven(q.x,.020),woven(q.y,.020));
      ink=max(.49*grid,.65*woven(q.x,.244)*woven(q.y,.244));
    }
    yarn=mix(yarn,fibre[2],ink);
  }
  if(channel!=5){
    float ply=sin(1947.*p.x+sin(p.y*384.))*sin(1938.*p.y);
    float twill=sin(dot(p,vec2(573.,727.)));
    yarn*=1.+.16*ply*(1.-smoothstep(.00043,.0025,length(fwidth(p))));
    yarn*=1.+.075*twill*(1.-smoothstep(.0015,.006,length(fwidth(p))));
    float welt=83.*p.y+cos(24.*p.x)+sin(11.*p.y+21.*p.x);
    yarn*=.972+.038*sin(welt)+.021*sin(1.71*welt);
    if(channel==1) {
      yarn*=.92+.094*sin(p.x*35.+.38*sin(42.*p.y));
      float legFade=.6+.4*smoothstep(.07,.26,p.y);
      yarn*=legFade;
      float side=abs(cutPoint.x);
      float line=abs(cutPoint.z+.022*sin(cutPoint.y*3.8));
      float third=abs(cutPoint.z+.035+.022*sin(cutPoint.y*3.8));
      float edge=1.-smoothstep(.003,.005,third);
      float raw=1.-smoothstep(.001,.006,line);
      float outer=smoothstep(.148,.18,side);
      float knee=exp(-130.*(p.y-.495)*(p.y-.495));
      float pressed=abs(sin(83.*p.y+34.*cutPoint.x+sin(21.*p.y)));
      yarn*=.99+.14*knee*pressed;
      if(trousers==3.||(trousers==0.&&(graphic==7.||graphic==5.||graphic==2.))) {
        float tape=1.-smoothstep(.009,.013,line);
        yarn=mix(yarn,fibre[2],outer*(tape*.87+edge*.68));
      } else {
        yarn*=1.-outer*raw*.36;
      }
      if(trousers==2.||trousers==4.||(trousers==0.&&(graphic==6.||graphic==8.))) {
        float wear=smoothstep(.041,.099,-cutPoint.z);
        yarn=mix(yarn,vec3(.66,.645,.595),.13*knee*wear);
        yarn=mix(yarn,fibre[7],outer*edge*.48*woven(p.y*94.,.33));
      }
      if(trousers==4.||(trousers==0.&&graphic==8.)) {
        vec2 seam=abs(vec2(cutPoint.z+.023,p.y-.666))-vec2(.068,.096);
        float box=max(seam.x,seam.y);
        if(box<0. && side>.12){
          yarn*=.77;
          if(p.y>.711)yarn*=1.51;
          if(abs(box)<.003||abs(p.y-.712)<.003)yarn=mix(yarn,fibre[7],.36);
        }
      }
    }
  }
  vec2 uv=(vInk+vec2(mod(graphic,4.),floor(graphic/4.)))/vec2(4.,3.);
  float graphicInk=texture2D(transfer,vec2(uv.x,1.-uv.y)).a;
  float decal=step(.01,min(vInk.x,vInk.y))*step(max(vInk.x,vInk.y),.99);
  return mix(yarn,fibre[2],decal*graphicInk*.98)*vSwatch.z;
}
`;
export function makeFabric() {
  const material=new MeshStandardMaterial({side:DoubleSide,roughness:.85});
  const uniforms={
    fibre:{value:Array.from({length:8},()=>new Color())},
    motif:{value:0},graphic:{value:0},trousers:{value:0},transfer:{value:transfers()},
  };
  material.userData.swatches=uniforms;
  material.customProgramCacheKey=()=> 'courier-street-cloth-v2';
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='attribute vec3 swatch; attribute vec2 printUV; varying vec3 vSwatch; varying vec2 vClothUV; varying vec2 vInk; varying vec3 cutPoint;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvSwatch=swatch;vClothUV=uv;vInk=printUV;cutPoint=position;');
    shader.fragmentShader=fragment+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=garment();')
      .replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        // Tightly woven fibre ridges break up the highlight only when
        // individual stitches would be resolved, fading before aliasing.
        if(vSwatch.x<4.5) {
          vec2 p=vClothUV;
          float fine=1.-smoothstep(.00045,.0033,length(fwidth(p)));
          float weft=sin(1518.*p.y+sin(1242.*p.x))*cos(1657.*p.x);
          float fold=sin(92.*p.y+sin(18.*p.x+4.*p.y)*1.69+sin(p.y*17.));
          float weave=clamp(fine*weft*.45+fold*.6,-1.,1.);
          vec3 t=normalize(cross(normal,abs(normal.x)<.95?vec3(1,0,0):vec3(0,1,0)));
          normal=normalize(normal+t*(weave*.057));
        }
      `);
  };
  return material;
}
export function dyeFabric(material,{style,shirt,pants,accent,skin,pattern,bottom=0}) {
  material.userData.swatches.trousers.value=bottom;
  const {fibre,motif,graphic}=material.userData.swatches;
  const c=fibre.value;
  c[0].set(shirt);
  c[1].set(pants);
  c[2].set(accent);
  c[3].copy(c[0]).multiplyScalar(.42);
  c[4].set(0xeae3cd);
  c[5].set(skin);
  c[6].set(0x302d2b);
  c[7].set(0xc3b395);
  if (Math.hypot(c[0].r-c[2].r,c[0].g-c[2].g,c[0].b-c[2].b)<.1)c[2].lerp(c[4],.77);
  motif.value=Number.isFinite(pattern)?Math.max(0,Math.min(7,Math.trunc(pattern))):0;
  graphic.value=style;
  material.roughness=[3,5,10].includes(style)?.64:.87;
}
