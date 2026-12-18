import {BufferGeometry,Color,DoubleSide,Float32BufferAttribute,MeshStandardMaterial,CanvasTexture,SRGBColorSpace} from 'three';
import {laceTrainers} from './trainers.js';

let numbers;
function numberTape() {
  if(numbers)return numbers;
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=1280;
  const c=canvas.getContext('2d');
  if(!c)return null;
  c.fillStyle='#fff0cb';c.fillRect(0,0,1024,1280);
  c.fillStyle='#0b2325';c.textAlign='center';c.textBaseline='middle';
  c.font='900 95px "Arial Narrow",sans-serif';
  for(let i=0;i<40;i++) c.fillText('QH-'+String(11+i),128+i%4*256,64+Math.floor(i/4)*128,233);
  numbers=new CanvasTexture(canvas);numbers.colorSpace=SRGBColorSpace;numbers.anisotropy=4;
  return numbers;
}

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
  const result=work?g:laceTrainers(g,shape,values);
  if(work)result.setAttribute('zone',new Float32BufferAttribute(values,3));
  soles.set(source,result);
  return result;
}
export function coloredMaterial(source,kind,employee=7) {
  const mat=source.clone();
  mat.color.set(0xffffff);
  if(kind==='shoe')mat.side=DoubleSide;
  const base={value:new Color()},second={value:new Color()},safety={value:new Color(0xff7028)};
  mat.userData.base=base;mat.userData.second=second;mat.userData.safety=safety;
  const delivery=source.name==='express-shell'||source.name==='express-under';
  const apron=source.name==='kitchen';
  const badge=employee!==7 && kind==='shell';
  mat.userData.employee=employee;
  mat.customProgramCacheKey=()=> 'courier-tailored-'+kind+(delivery?'-dispatch':apron?'-service':'')+(badge?'-staff':'');
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{fabricBase:base,fabricSecond:second,fabricTrim:safety});
    let zone='';
    if(kind!=='shell'){
      zone='varying vec3 fabricZone;\n';
      shader.vertexShader='attribute vec3 zone;\n'+zone+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\n fabricZone=zone;');
    }
    const shoe=`
      float y=fabricZone.x, z=fabricZone.y;
      float sole=y-.008*(1.-smoothstep(-.20,-.156,z))-.005*smoothstep(-.012,.04,z);
      float toe=1.-smoothstep(-.17,-.16,z+.01*sin(97.*y));
      float heel=smoothstep(-.013,.0,z+.006*sin(62.*y));
      float welt=1.-smoothstep(.0007,.0018,abs(sole-.023));
      float mesh=1.-smoothstep(.00045,.0025,length(fwidth(vec2(y,z))));
      float knurl=sin(866.*y)*cos(795.*z)*mesh;
      float stepLine=abs(sole-.018);
      float dash=smoothstep(-.55,-.38,cos(z*390.));
      float panel=smoothstep(.15,.90,abs(sin((z-y*.55)*82.)));
      vec3 shoeColor=fabricBase*(.98+.11*knurl-.42*heel-.28*toe);
      shoeColor=mix(shoeColor,fabricSecond,.65*(1.-heel)*(1.-toe)*panel*
        step(0.,min(.042-abs(z+.07-y*.74),.039-abs(y-.061))));
      shoeColor=mix(shoeColor,vec3(.57,.54,.49),1.-smoothstep(.020,.023,sole));
      shoeColor=mix(shoeColor,vec3(.035,.031,.031),1.-smoothstep(.006,.009,sole));
      shoeColor*=1.-.41*welt-.16*(1.-smoothstep(.0004,.0016,stepLine))*dash;
      diffuseColor.rgb=shoeColor*clamp(luma*2.68+.48,.48,1.18);
      if(y>.4)diffuseColor.rgb=z*(y<.6?fabricBase:(y<.85?vec3(.09):vec3(.83,.79,.69)));
    `;
    const work=`
      vec3 dye=mix(fabricBase,fabricSecond,smoothstep(.41,.57,fabricZone.x));
      diffuseColor.rgb=mix(dye*clamp(luma*5.4+.42,.28,1.13),diffuseColor.rgb,smoothstep(.40,.72,luma));
      #ifdef USE_MAP
      ${apron?`
        // Keep the original straps, tuck the old printed label behind
        // the new skinned ID, and shade the raised top binding.
        vec2 apronUV=vMapUv;
        float bib=step(.69,apronUV.y)*step(apronUV.y,.797)*step(.09,apronUV.x)*step(apronUV.x,.305);
        float binding=1.-smoothstep(.001,.004,abs(apronUV.y-.766));
        diffuseColor.rgb=mix(diffuseColor.rgb,fabricBase*(.83-.32*binding),bib);
      ` : ''}
      #endif
    `;
    const shell=`
      vec3 raw=diffuseColor.rgb;
      float teal=smoothstep(.012,.045,min(raw.g,raw.b)-raw.r);
      float brightness=clamp(luma*9.2+.018,.05,1.28);
      diffuseColor.rgb=mix(raw,fabricBase*brightness,teal*.97);
      float orange=smoothstep(.05,.39,raw.r-max(raw.g,raw.b));
      #ifdef USE_MAP
        ${kind==='shell'?'orange*=1.-step(.56,vMapUv.y)*step(vMapUv.y,.738)*step(vMapUv.x,.333);':''}
      #endif
      diffuseColor.rgb=mix(diffuseColor.rgb,fabricTrim*clamp(raw.r+.004,.11,1.),orange);
    `;
    const field=shell+`
      float trousers=smoothstep(.41,.57,fabricZone.x);
      float dyed=1.-smoothstep(.21,.42,luma);
      diffuseColor.rgb=mix(diffuseColor.rgb,fabricSecond*(.15+clamp(luma*12.,.04,1.)),trousers*dyed*.85);
    `;
    shader.fragmentShader=zone+'uniform vec3 fabricBase; uniform vec3 fabricSecond; uniform vec3 fabricTrim;\n'+shader.fragmentShader.replace(
      '#include <map_fragment>','#include <map_fragment>\n float luma=dot(diffuseColor.rgb,vec3(.31,.57,.12));\n'+
      (kind==='shoe'?shoe:kind==='shell'?shell:delivery?field:work));
    if(kind==='work') {
      // A narrow diffuse occlusion term for creased fabric. The attribute
      // is bound to the original pattern and follows the animated triangles.
      shader.vertexShader='attribute float drapeShade; varying float vFoldShade;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\n vFoldShade=drapeShade;');
      shader.fragmentShader='varying float vFoldShade;\n'+shader.fragmentShader.replace(
        '#include <color_fragment>',`
          #include <color_fragment>
          #ifdef USE_MAP
          float warp=1.-smoothstep(.0007,.003,length(fwidth(vMapUv)));
          float twill=cos(dot(vMapUv,vec2(4161.,2823.))) * warp;
          diffuseColor.rgb*=mix(1.,vFoldShade,.71)*(.978+.059*twill);
          #endif
        `);
    }
    if(delivery){
      if(badge) {
        shader.uniforms.badgeGrid={value:numberTape()};
        shader.uniforms.staffIndex={value:employee-11};
        shader.fragmentShader='uniform float staffIndex;uniform sampler2D badgeGrid;\n'+shader.fragmentShader.replace(
          '#include <color_fragment>',`
            #include <color_fragment>
            #ifdef USE_MAP
              vec2 pixel=vec2(vMapUv.x*1536.,(1.-vMapUv.y)*896.);
              vec2 ref=(pixel-vec2(289.,296.))/vec2(130.,44.);
              float panel=step(0.,min(ref.x,ref.y))*step(max(ref.x,ref.y),1.);
              vec2 offset=vec2(mod(staffIndex,4.),floor(staffIndex/4.));
              vec2 address=(offset+ref)/vec2(4.,10.);
              diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(badgeGrid,vec2(address.x,1.-address.y)).rgb,panel);
            #endif
          `);
      }
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        // Retroreflective piping returns a small fraction toward the camera.
        // Exclude the cotton shell and coloured IDs from the bright trim.
        float reflective=smoothstep(.57,.85,min(raw.r,min(raw.g,raw.b)));
        float viewReturn=pow(max(0.,dot(normalize(vViewPosition),normal)),6.);
        totalEmissiveRadiance+=reflective*vec3(.89,.94,.86)*(.075+.16*viewReturn);
      `);
    }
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
    if((graphic==9.||graphic==12.)&&channel!=1) {
      float needle=clamp(.5+.5*sin(530.*p.x),0.,1.);
      float cable=sin(1239.*p.y+needle*3.7)*.6+cos(p.x*530.)*.5;
      float weaveMask=1.-smoothstep(.0011,.0046,length(fwidth(p)));
      yarn*=1.+cable*.19*weaveMask;
    }
    if(channel==1) {
      yarn*=.952+.066*sin(p.x*35.+.38*sin(42.*p.y));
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
      yarn*=.97+.09*knee*pressed;
      if(trousers==3.||(trousers==0.&&(graphic==7.||graphic==5.||graphic==2.))) {
        float tape=1.-smoothstep(.009,.013,line);
        yarn=mix(yarn,fibre[2],outer*(tape*.87+edge*.68));
      } else {
        yarn*=1.-outer*raw*.36;
      }
      if(trousers==2.||trousers==4.||(trousers==0.&&(graphic==6.||graphic==8.))) {
        float wear=smoothstep(.041,.099,-cutPoint.z);
        yarn=mix(yarn,vec3(.66,.645,.595),.055*knee*wear);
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
          // Perturb along the material gradient on the actual garment in
          // view space. The warp direction rotates with the wearer's arm.
          vec3 dp=dFdx(vViewPosition),dq=dFdy(vViewPosition);
          vec3 u=cross(dq,normal),v=cross(normal,dp);
          float det=dot(dp,u);
          float depth=weave*.00028;
          if((graphic==9.||graphic==12.)&&abs(vSwatch.x-1.)>.5)
            depth+=fine*.00018*sin(530.*p.x)*sin(1239.*p.y);
          vec3 gradient=dFdx(depth)*u+dFdy(depth)*v;
          normal=normalize(normal+gradient*sign(det)/max(1e-9,abs(det)));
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
