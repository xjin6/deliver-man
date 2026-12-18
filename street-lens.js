import * as T from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Read the actual opaque depth attachment before the composer swaps buffers.
// Portrait focus is used only in the introduction and during conversations.
// The gameplay camera keeps the rider and the street ahead equally sharp.
const streetShader = {
  uniforms:{
    tDiffuse:{value:null}, tDepth:{value:null},
    projection:{value:new T.Matrix4()}, inverseProjection:{value:new T.Matrix4()},
    up:{value:new T.Vector3()}, eye:{value:0}, wet:{value:0}, night:{value:0},
    focus:{value:0}, aperture:{value:0}, pixel:{value:new T.Vector2()},
  },
  vertexShader:`
    varying vec2 vUv;
    void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
  `,
  fragmentShader:`
    varying vec2 vUv;
    uniform sampler2D tDiffuse,tDepth;
    uniform mat4 projection,inverseProjection;
    uniform vec3 up;
    uniform vec2 pixel;
    uniform float eye,wet,night,focus,aperture;
    vec3 positionAt(vec2 uv) {
      vec4 p=inverseProjection*vec4(uv*2.-1.,texture2D(tDepth,uv).x*2.-1.,1.);
      return p.xyz/p.w;
    }
    // Trace the reflected viewing ray against the rendered street, fading
    // near the screen edge and in gaps between depth layers.
    vec3 reflectStreet(vec3 p,vec3 base,float angle) {
      vec3 ray=reflect(normalize(p),up);
      float stepLength=.16;
      vec3 samplePos=p;
      for (int i=0;i<17;i++) {
        samplePos+=stepLength*ray;
        stepLength*=1.29;
        vec4 q=projection*vec4(samplePos,1.);
        if(q.w<=0.) break;
        vec2 uv=q.xy/q.w*.5+.5;
        float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
        if(edge<=.001) break;
        float thickness=positionAt(uv).z-samplePos.z;
        if (thickness>0. && thickness<.15+stepLength*1.2 && dot(samplePos-p,up)>.125){
          vec2 spread=pixel*vec2(1.,3.)*(1.+stepLength);
          vec3 reflection=texture2D(tDiffuse,uv).rgb*.5+
            (texture2D(tDiffuse,uv-spread).rgb+texture2D(tDiffuse,uv+spread).rgb)*.25;
          return mix(base,reflection,wet*angle*smoothstep(.0,.075,edge));
        }
      }
      return base;
    }
    void main(){
      vec3 p=positionAt(vUv);
      vec3 c=texture2D(tDiffuse,vUv).rgb;
      float z=-p.z;
      float floorY=dot(p,up)+eye;
      if(wet>.03 && abs(floorY-.08)<.115 && z<44.) {
        vec3 N=normalize(cross(dFdx(p),dFdy(p)));
        float incidence=max(0.,-dot(normalize(p),up));
        if(abs(dot(N,up))>.93)
          c=reflectStreet(p,c,(.09+.32*pow(1.-incidence,3.))*(1.-smoothstep(28.,44.,z)));
      }
      float blur=smoothstep(.11,.93,1.-focus/max(.01,z))*aperture;
      if(blur>.26) {
        vec3 sum=c; float n=1.;
        vec2 offset=vec2(1.,0.);
        mat2 turn=mat2(-.737369,.67549,-.67549,-.737369);
        for(int j=1;j<=20;j++) {
          offset=turn*offset;
          vec2 uv=vUv+offset*pixel*blur*sqrt(float(j)/20.);
          float keep=smoothstep(focus*1.03,focus*1.37,-positionAt(uv).z);
          vec3 v=texture2D(tDiffuse,uv).rgb;
          float w=keep*(1.+min(2.,dot(v,vec3(.3,.4,.3))));
          sum+=w*v;n+=w;
        }
        c=sum/n;
      }
      float lum=dot(c,vec3(.2126,.7152,.0722));
      vec3 shade=mix(vec3(.89,.986,1.064),vec3(.92,1.0,1.11),night);
      c=mix(vec3(lum),c,1.062)*mix(shade,vec3(1.055,1.018,.987),smoothstep(.05,.6,lum));
      vec2 corner=vUv*2.-1.;
      c*=1.058-.118*dot(corner,corner);
      gl_FragColor=vec4(max(c,vec3(0.)),1.);
    }`,
};

export function installStreetLens(composer,camera,ao) {
  for(const buffer of [composer.renderTarget1,composer.renderTarget2]) {
    buffer.depthTexture=new T.DepthTexture(buffer.width,buffer.height);
  }
  const lens=new ShaderPass(streetShader);
  composer.addPass(lens);
  const uniforms=lens.uniforms;
  return { prepare({intro, speaking, target, rain, night, indoor, high}) {
    camera.updateMatrixWorld();
    const buffer=composer.readBuffer;
    const depth=buffer.depthTexture;
    // AO reconstructs normals from this depth instead of drawing a second
    // copy of the whole city with the leaves and animated crowd overridden.
    if(ao.depthTexture!==depth) ao.setGBuffer(depth);
    uniforms.tDepth.value=depth;
    uniforms.pixel.value.set(1/buffer.width,1/buffer.height);
    uniforms.projection.value.copy(camera.projectionMatrix);
    uniforms.inverseProjection.value.copy(camera.projectionMatrixInverse);
    uniforms.up.value.set(0,1,0).transformDirection(camera.matrixWorldInverse);
    uniforms.eye.value=camera.position.y;
    uniforms.wet.value=indoor||!high ? 0 : rain;
    uniforms.night.value=night?1:0;
    uniforms.aperture.value=(intro?8.6:speaking?5.8:0)*Math.min(1.65,buffer.height/890);
    uniforms.focus.value=camera.position.distanceTo(target)+(intro?.29:.39);
  }};
}
