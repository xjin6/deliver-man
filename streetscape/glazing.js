// Each pane and the glazed doors of the same shop share one interior frame.
// Intersect a view ray with its back wall, return walls, floor and ceiling.
// Atlas rows store orthographic captures of the game's own room furniture.
export const interiorShader = `
uniform sampler2D roomFaces;
uniform float dusk;
varying vec4 volume;
varying vec4 pane;
varying float lamp;
varying float decor;
varying vec3 atriumRay;

float band(float p, float center, float width) {
  float edge=max(0.0001,fwidth(p));
  return 1.-smoothstep(max(0.,width-edge),width+edge,abs(center-p));
}

vec3 interiorSurface(vec2 aperture, vec3 ray, float kind, inout float lit) {
  bool publicFloor=kind<3.99;
  float roomWidth=volume.z,roomHeight=volume.w;
  float depth=publicFloor ? min(5.,roomWidth*.56) : 2.62;
  vec3 inv=vec3(1.)/max(abs(ray),vec3(.0001));
  vec2 dist=(mix(aperture,vec2(roomWidth,roomHeight)-aperture,step(vec2(0.),ray.xy)))*inv.xy;
  float back=depth*inv.z;
  float t=min(min(dist.x,dist.y),back);
  vec3 p=vec3(aperture,0.)+ray*t;
  vec3 uvw=clamp(p/vec3(roomWidth,roomHeight,depth),0.,1.);
  float id=floor(kind+.0001);
  bool side=dist.x<back;
  float u=side?(ray.x>0.?1.-uvw.z:uvw.z):uvw.x;
  float margin=.012;
  vec2 st=clamp(vec2(u,uvw.y),margin,1.-margin);
  float row=side ? (ray.x>0.?.75:.5) : 0.;
  st.x=row+st.x*(side?.25:.50);
  st.y=(7.-id+st.y)*.125;
  vec3 wall=texture2D(roomFaces,st).rgb;
  vec2 tile=p.xz*(publicFloor?1.95:2.8);
  vec2 edge=max(fwidth(tile),vec2(.001));
  vec2 seam=smoothstep(vec2(.003),.02+edge,min(fract(tile),1.-fract(tile)));
  vec2 lights=vec2((p.x-roomWidth*.5)*.5,p.z*.48);
  vec2 ripple=fract(lights+vec2(.0,.18))-.5;
  float cone=exp(-17.*dot(ripple,ripple));
  if (dist.y<min(back,dist.x)) {
    if(ray.y>0.) {
      wall=vec3(.30,.235,.167)*(.45+cone)+vec3(2.4,1.77,.99)*(1.-smoothstep(.0,.05,length(ripple)));
    } else {
      float joints=mix(.6,1.,seam.x*seam.y);
      wall=vec3(.31,.22,.13)*(joints*.76+cone*.48);
    }
    wall*=mix(.32,1.,smoothstep(0.,.14,min(min(uvw.x,1.-uvw.x),1.-uvw.z)));
  } else {
    wall*=mix(.64,1.,smoothstep(.0,.20,uvw.z));
    wall*=1.-.36*smoothstep(.9,1.,abs(1.-uvw.y*2.));
  }
  wall*=mix(vec3(1.08,.94,.80),vec3(.76,.89,1.),step(lamp,-.01));
  vec2 uv=pane.xy;
  if(!publicFloor) {
    // Drapes and horizontal blinds occupy a second plane just inside
    // the glass and have a different parallax from the room behind.
    float seed=(kind-id)*31.;
    vec2 sheer=uv+ray.xy/max(.045,ray.z)*.062;
    float drape=.13+.10*sin(seed*2.)+.18*step(.87,fract(seed*3.21));
    float fall=mix(.76,.04,fract(seed*.938));
    float fold=.79+.17*sin(sheer.x*117.)+.036*cos(sheer.x*286.);
    vec3 fabric=mix(vec3(.65,.54,.39),vec3(.21,.285,.29),fract(seed*1.239));
    float coverage=1.-smoothstep(drape-.01,drape+.01,min(sheer.x,1.-sheer.x));
    if(fract(seed*.39)<.345){
       float slat=fract(sheer.y*25.);
       float aa=min(1.,fwidth(sheer.y)*12.);
       coverage=smoothstep(fall,fall+.012,sheer.y)*mix(smoothstep(.03,.13,slat),.88,aa);
       fold=mix(.54+.36*slat,.73,aa);
    }
    wall=mix(wall,fold*fabric,coverage*.88);
  }
  float rim=min(min(uv.x,1.-uv.x)*pane.z,min(uv.y,1.-uv.y)*pane.w);
  float frame=1.-smoothstep(.016,.026,rim);
  if (!publicFloor) {
    frame=max(frame,band(uv.x,.50,.012));
    frame=max(frame,band(uv.y,.72,.014));
  }
  float rimLight=.48+.52*smoothstep(.0,.12,rim);
  lit*=rimLight*(1.-frame);
  vec3 unit=normalize(ray);
  float sky=smoothstep(-.16,.26,unit.y);
  float grazing=pow(1.-max(0.,unit.z),3.);
  float reflection=.053+.27*grazing;
  vec3 skyTint=mix(vec3(.35,.31,.27),vec3(.47,.68,.87),sky);
  float strand=sin(unit.x*29.+unit.y*4.3)+.48*sin(unit.x*63.+unit.y*6.);
  reflection+=max(.0,strand)*.024;
  reflection*=1.-.77*dusk;
  lit*=mix(1.,.5,clamp(grazing,0.,1.));
  vec3 glass=wall*rimLight*(publicFloor?.77:.285)+skyTint*reflection;
  if(!publicFloor) {
    vec3 tint=mix(vec3(.61,.75,.8),vec3(1.04,.845,.61),fract(kind*17.5));
    glass*=tint;
    lit*=1.6;
  }
  return mix(glass,vec3(.26,.225,.175),frame);
}
`;
