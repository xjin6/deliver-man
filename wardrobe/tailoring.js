import { BufferGeometry, Float32BufferAttribute, Uint8BufferAttribute, Vector3, MathUtils } from 'three';
import { cardigan } from '../portraits/local.js';
const {smoothstep:s,lerp:mix}=MathUtils;
const pi=Math.PI, tau=2*pi;
const S=0,P=1,A=2,D=3,W=4,F=5,K=6,B=7;
const body=(bone,w=1,other=bone)=>[bone,other,w];
const linear=(a,b,t)=>body(a,1-Math.min(1,Math.max(0,t)),b);

export function tailoring({shape,style,joints,byName,source,seated=false}) {
  const pos=[], bones=[], weights=[], uv=[], swatch=[], print=[], index=[];
  function vertex({point:[x,y,z],joint:[b,c,t],paint,pattern=false,u=x,v=y,shade=1,ink=[-1,-1]}) {
    const id=pos.length/3;
    pos.push(x,y,z);
    bones.push(b,c,0,0);
    weights.push(t,1-t,0,0);
    uv.push(u,v);
    swatch.push(paint,+pattern,shade);
    print.push(...ink);
    return id;
  }
  const borders=[];
  function patch(columns,rows,fn,flip=false,wrap=false) {
    const start=pos.length/3;
    for(let j=0;j<=rows;j++) {
      for(let i=0;i<=columns;i++)vertex(fn(i/columns,j/rows));
      if(wrap)borders.push([start+j*(columns+1),start+j*(columns+1)+columns]);
    }
    for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
      const a=start+j*(columns+1)+i,b=a+1,c=a+columns+1,d=c+1;
      if(flip)index.push(a,c,b,b,c,d);else index.push(a,b,c,b,d,c);
    }
  }
  const bone=n=>byName.get(n);
  const female=shape==='kitchen';
  const sh=joints[bone('upperarm01.R')];
  const neck=joints[bone('neck01')],hip=joints[bone('root')];
  const length=neck.y-hip.y, heightScale=length/.555;
  const spine=v=>{
    const root=bone('root'),waist=bone('spine03'),chest=bone('spine01');
    return v<.37?linear(root,waist,s(v,.018,.37)):v<.915?
      linear(waist,chest,s(v,.37,.784)):linear(chest,bone('neck01'),s(v,.915,1.06)*.49);
  };
  const loose=[.004,.011,.016,.004,.006,.012,.009,.004,.011,.007,.010,.003,.014][style];
  const hem=[.003,.025,-.025,-.065,.011,0,.018,.032,-.02,.035,-.166,-.045,-.027][style];
  const short=[4,7,8].includes(style);
  const fitted=style===3||style===6||style===11;
  const sweater=style===9||style===cardigan;
  const jersey=style===1||style===4||style===7;
  const graphic=style===4||style===7||style===1;
  const lower=hip.y+(seated?Math.max(hem,.038):hem);
  const top=neck.y+.005;
  // Trousers retain the posed knee and ankle loops. The old shirt, waist
  // accessories and apron are removed where the new garment takes over.
  function trousers() {
    const {position:p,skinIndex:b,skinWeight:w,uv:oldUV}=source.attributes;
    const ids=new Map();
    function belongs(i) {
      if (female) return p.getY(i)<hip.y+.095;
      const u=oldUV.getX(i),v=oldUV.getY(i);
      if(shape==='courier')return v<.44&&u<.59;
      return p.getY(i)<1.018 && v>.41;
    }
    function add(i) {
      if(ids.has(i))return ids.get(i);
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const flare=style===3||style===10?.16:style===8?.2:style===7?-.092:style===2?.08:0;
      const stretch=1+flare*s(hip.y-y,.21,.61);
      const center=sh.x*(.62+.48*(1-y/hip.y));
      const side=Math.sign(x);
      const along=.026*Math.sin(y*53+side)*Math.exp(-Math.pow((y-.482)/.13,2));
      const narrow=s(y,Math.min(hip.y-.088,lower-.081),Math.min(hip.y+.021,lower+.025));
      const at=vertex({
        point:[(x+(x-side*center)*(stretch-1+along))*(1-.083*narrow),y,z*(stretch+along)*(1-.22*narrow)],
        joint:body(0),paint:P,u:x+.6*z,v:y,
        shade:(source.attributes.drapeShade?.getX(i)??1)*(.963+.041*Math.sin(35*y+12*x+3*Math.sin(4*z)))*(1-.23*s(y,hip.y-.22,hip.y+.073)),
      });
      for(let k=0;k<4;k++){
        bones[4*at+k]=b.getComponent(i,k);
        weights[4*at+k]=w.getComponent(i,k);
      }
      ids.set(i,at);return at;
    }
    for(let i=0;i<source.index.count;i+=3){
      const a=source.index.getX(i), c=source.index.getX(i+1), d=source.index.getX(i+2);
      if(belongs(a)&&belongs(c)&&belongs(d))index.push(add(a),add(c),add(d));
    }
  }
  trousers();

  // Cross-sections have their own front/back depths. The dropped waist and
  // higher chest curve of the kitchen rig have different dimensions.
  function torso(a,v,off=0,paint=S,pattern=false,shade=1,garment=false) {
    const y=lower+(top-lower)*v;
    const f=(y-hip.y)/length;
    const waist=Math.exp(-Math.pow((f-.34)/.24,2));
    const chest=Math.exp(-Math.pow((f-.656)/.17,2));
    const shoulder=s(f,.56,.82);
    const ca=Math.cos(a),sa=Math.sin(a);
    const front=Math.max(0,ca);
    const throat=s(f,.812+.069*Math.abs(sa),1.019);
    const side=Math.abs(sa),nearSleeve=side*side*side;
    const ridge=(t,w)=>Math.exp(-((t/w)**2))-.46*Math.exp(-((t/w-1.35)**2));
    // Pinch along the waist and inside of the bent arm. Carry the fabric
    // over the chest and let the excess drop into broad vertical folds.
    const armhole=nearSleeve*ridge(f-.746+.075*ca,.036);
    const drape=.0027*Math.sin(12*a+1.9*f+1.8*Math.sin(5*a))+
      .0018*Math.cos(18*a-4.6*f+Math.cos(3*a));
    const creases=.006*ridge(f-.223+.051*Math.sin(a*3+.45),.024)+
      .005*ridge(f-.134-.071*Math.cos(a*3),.026)+
      .0035*ridge(f-.352+.10*Math.sin(2*a),.036)+
      .0046*nearSleeve*ridge(f-.545-.127*Math.sin(4*a),.032)-.0044*armhole;
    const folds=(drape*(1-.34*chest)+creases)*(1-throat)*(fitted?.70:1);
    const taper=(fitted?.007:0)*waist;
    const flare=style===10?.018*s(-f,.01,.275):0;
    const padding=loose*(1-throat)+off+folds;
    const px=(female?.181:.182)-waist*(female?.036:.027)-taper+
      (female?-.030:.002)*shoulder+flare;
    const width=mix(px,female?.060:.068,throat)+padding;
    const bust=(female?.026:.014)*chest*front*(1-.44*side);
    const depth=mix((female?.120:.129)-.022*waist+.012*chest+bust+.73*flare-.65*taper,.069,throat)+padding;
    const center=mix((female?-.031:-.013)+.012*shoulder,-.020,throat);
    const x=sa*width,z=center-ca*depth;
    const shoulderDrop=.003*side*side*s(f,.69,.895)*(1-.72*throat);
    const neckline=(sweater?.048:jersey?.037:.024)*front**2*s(f,.746,1.012);
    const hemLift=(.006*Math.cos(2*a+.22)+.004*Math.sin(5*a-.4)+.002*Math.sin(8*a))*(1-s(v,.03,.29));
    const raised=seated?.055*Math.pow(.5+.5*ca,2)*(1-s(v,.025,.375)):0;
    const lowerLift=f<.0 ? (1-s(f,-.24,.012))*.96*s(Math.abs(sa),.01,.53):0;
    const joint=lowerLift>0 ? linear(bone('root'),bone('upperleg01'+(sa>0?'.R':'.L')),lowerLift) : spine(f);
    return {point:[x,y-shoulderDrop+raised-neckline+hemLift,z],joint,paint,pattern,
      shade:shade*(1+folds*21)*(.84+.16*s(v,0,.12))*(1-.23*nearSleeve*chest),u:a*.172,v:y,
      ink:graphic&&garment&&ca>.2 ? style===1?[.5-(x-.078)/.127,.5+(.679-f)/.179]:
        [.5-x/.272,.5+(.638-f)/.342]:[-1,-1]};
  }
  const printBack=style===7;
  patch(60,42,(u,v)=>{
    const a=(.5-u)*tau;
    const out=torso(a,v,0,S,true,1,true);
    if(printBack&&Math.cos(a)<-.3)out.ink=[.5+out.point[0]/.327,.5+(.58-v)/.48];
    return out;
  },false,true);
  // Finish the top opening with an inset facing that follows the same
  // collar seam and tucks under the animated neck during a head turn.
  patch(56,4,(u,v)=>{
    const a=(.5-u)*tau;
    const rim=torso(a,1,0,style===cardigan?A:style===3||style===10?W:D,false,.80);
    rim.point[0]*=1-.57*v;
    rim.point[2]=mix(rim.point[2],-.018,v*.63);
    rim.point[1]-=.011*v;
    return rim;
  },false,true);
  // Each sleeve follows two bone axes, with cross-sections normal to the
  // centreline. A rounded cap overlaps the shoulder blade and chest.
  function sleeve(side) {
    const suffix=side>0?'.R':'.L';
    const shoulder=bone('upperarm01'+suffix),elbow=bone('lowerarm01'+suffix),wrist=bone('wrist'+suffix);
    const h=joints[shoulder], e=joints[elbow], r=joints[wrist];
    const arm=e.clone().sub(h).normalize(),forearm=r.clone().sub(e).normalize();
    const frame=new Vector3(0,0,-1);
    const cap=h.clone().addScaledVector(arm,-.092);
    cap.y-=.055;
    const color=style===1?A:style===8?W:S;
    const end=short?style===7?.384:.355:style===0?.774:1.006;
    function sample(u,t,paint,off=0,texture=false) {
      const a=tau*u;
      const axis=arm.clone().lerp(forearm,s(t,.36,.65)).normalize();
      const k=frame.clone().cross(axis).normalize(),l=axis.clone().cross(k);
      const center=t<0?h.clone().lerp(cap,-t/.16):t<.5?h.clone().lerp(e,t*2):e.clone().lerp(r,(t-.5)*2);
      center.x-=side*.005*(1-s(t,-.09,.18));
      center.y-=.016*(1-s(t,.003,.16));
      const bare=paint===F;
      const wrap=s(t,-.16,.003);
      const radius=t<0?.061*Math.sqrt(Math.max(.002,1-(t/.162)**2)):
        mix(.061,.041,s(t,0,.42))+.006*Math.sin(Math.PI*s(t,.50,.83))-.016*s(t,.595,.994);
      const fold=(p,w)=>Math.exp(-((p/w)**2));
      const crease=.0056*fold(t-.46+.062*Math.cos(a),.027)+
        .0049*fold(t-.558-.036*Math.sin(a),.029)+
        .0051*fold(t-.83-.049*Math.cos(a*2),.032)+
        .0045*fold(t-.72+.026*Math.cos(a*2),.024);
      const bunch=bare?0:(.0018*Math.sin(51*t+2.8*Math.cos(3*a))+.0014*Math.cos(31*t-a*4)+crease)*s(t,-.02,.2);
      const cuff=1-s(t,end-.13,end-.066);
      const thickness=bare?0:(.007+.43*loose)*(.33+.67*wrap)*(.50+.5*cuff);
      const size=(radius*(female?.86:.95)+thickness+bunch+off)*heightScale;
      const point=center.addScaledVector(k,size*Math.cos(a)).addScaledVector(l,size*Math.sin(a)*.95);
      let joint=linear(shoulder,elbow,s(t,.408,.609));
      if(t<.12)joint=linear(bone('spine01'),shoulder,mix(.19,1,s(t,-.16,.113)));
      if(t>.88)joint=linear(elbow,wrist,.55*s(t,.924,1.02));
      return {point:point.toArray(),joint,paint,pattern:texture,u:.37*u,v:t*.52,
        shade:(.944+22*bunch)*(bare?1:.86+.14*wrap)*(.87+.13*cuff)};
    }
    function cut(t0,t1,paint,off,rows=3,texture=false){
      patch(22,rows,(u,v)=>sample(u,mix(t0,t1,v),paint,off,texture),false,true);
    }
    if(end<.9) {
      cut(end-.11,.965,F,0,15);
      cut(.893,.955,K,.0038);
      cut(.911,.946,style===0?B:A,.0058);
    }
    cut(-.16,end,color,0,short?19:39,color===S);
    cut(end-.088,end+.002,[1,2,7,9].includes(style)?D:color,.0029,6);
    cut(end-.091,end-.085,style===1||style===7?W:D,.0039);
    if(style===1||style===7)cut(end-.056,end-.042,W,.0058);
    if(style===5) {
      cut(.132,.475,A,.0043,8);
      cut(.153,.176,D,.0067);
      cut(.222,.243,D,.0067);
    }
    // Finish the wrist opening all the way down to the hand.
    patch(22,2,(u,v)=>sample(u,end+.002,D,.003-v*.022),false,true);
    if(end>.95) cut(end-.029,end+.021,K,.0018);
  }
  sleeve(-1);sleeve(1);
  function layer(a,b,y,z,offset,paint,cols=16,rows=3,pattern=false,shade=1) {
    patch(cols,rows,(u,v)=>{
      const angle=mix(typeof a==='function'?a(v):a,typeof b==='function'?b(v):b,u);
      const elevation=mix(typeof y==='function'?y(u):y,typeof z==='function'?z(u):z,v);
      const pad=typeof offset==='function'?offset(u,v):offset;
      return torso(angle,elevation,pad,paint,pattern,shade);
    },true);
  }
  function band(y,h,paint,pad=.0065){
    layer(-pi,pi,y,y+h,pad,paint,56,3);
  }
  function pin(a,y,offset,size,paint=B) {
    const base=torso(a,y,offset,paint);
    patch(8,5,(u,v)=>{
      const angle=tau*u, theta=(v-.5)*pi;
      const point=base.point.map((f,i)=>f+size*[Math.sin(angle)*Math.cos(theta),Math.sin(theta),Math.cos(angle)*Math.cos(theta)*.44][i]);
      return {...base,point};
    },false,true);
  }
  // Trim follows the same shoulder and spine weights as the underlying
  // panel. Offset the middle of a pocket more than the topstitched edge.
  function pocket(centerY,centerA,width,height,flap) {
    const a=centerA-width/2,b=centerA+width/2;
    const y=centerY-height/2,z=centerY+height/2;
    layer(a,b,u=>y+.018*Math.abs(u-.5)*2,z,(u,v)=>.008+.006*Math.sin(u*pi)*Math.sin(v*pi),S,8,8,false,.88);
    for(const edge of [a,b])layer(edge-.009,edge+.009,y+.016,z,.0104,B,2,5);
    layer(a,b,z-.009,z+.008,.011,D,8);
    if(flap){
      layer(a,b,u=>z-.045-.017*(1-Math.abs(u-.5)*2),z+.009,(u,v)=>.010+.011*(1-v),S,8);
      pin(centerA,z-.029,.024,.006,B);
    }
  }
  function zip() {
    layer(-.055,.055,.022,.943,.006,D,4,34);
    layer(-.018,.018,.023,.941,.008,K,2,34);
    for(const sign of [-1,1])layer(sign*.011-.006,sign*.011+.006,.022,.94,.009,B,1,32);
    layer(-.018,.018,.697,.761,.017,B,3,4);
    pin(0,.764,.016,.008);
  }
  function collar(type) {
    const rib=type==='rib', height=type==='tall'?.034:rib?.006:.015;
    patch(56,8,(u,v)=>{
      const a=(u-.5)*tau;
      const mesh=torso(a,.978+.021*v,.0035+.0037*Math.sin(pi*v),rib?D:S,false,.89+.09*Math.sin(28*a));
      mesh.point[1]+=height*v-.001;
      mesh.point[0]*=1+.034*v;
      mesh.point[2]+=.003*v;
      return mesh;
    },true,true);
    if(type==='fold')for(const side of [-1,1]) {
      layer(v=>side*mix(.23,.18,v),v=>side*mix(.65,1.73,v),u=>.780+.11*u,.978,
        (u,v)=>.014+.018*u*(1-v),S,10,12,false,.69);
    }
  }
  function lapel() {
    const depth=style===10?.36:.418;
    layer(v=>-v*.77,v=>v*.77,depth,1.001,.005,W,14,27,false,.96);
    for(const side of [-1,1]) {
      const inner=v=>side*(v*.62);
      const outer=v=>side*(v*.69+(.17+.125*Math.sin(2.5*v)));
      layer(inner,outer,depth,.92,(u,v)=>.012+.008*Math.sin(pi*v)*Math.sin(pi*u),S,8,21,false,.76);
      layer(outer,v=>outer(v)+side*.011,depth,.92,.016,B,1,18,false,.61);
      layer(v=>side*mix(.83,.36,v),v=>side*mix(1.39,.96,v),u=>.794+.039*u,.964,
        (u,v)=>.020+.011*(1-v),S,9,9,false,.95);
    }
    if(style===3) {
      layer(v=>-.15+.094*v,v=>.15-.094*v,.422,.939,.018,D,5,20);
      pin(0,.886,.023,.017,D);
    }
  }
  function hood() {
    // A crescent of fabric rests on the upper back. Roll the inner edge
    // down and outwards to form a fully modelled hood opening.
    for(const inner of [true,false])patch(36,14,(u,v)=>{
      const a=u*tau, t=v*pi*.89;
      const n=.68+.31*Math.sin(t);
      const radius=(inner?.112:.131)*n;
      const x=Math.cos(a)*radius;
      const z=.098+Math.sin(a)*(.077+.022*v)*(inner?.78:1)+.028*v;
      const y=top+.020-.226*v+.028*Math.sin(a)*(1-v);
      return {point:[x,y,z],joint:spine(.94-v*.27),paint:inner?D:S,u:.45*u,v:.21*v,shade:1-.14*v};
    },inner,true);
    collar('tall');
    for(const side of [-1,1]) {
      const th=v=>side*(.19+.097*v+.016*Math.sin(v*6.3));
      layer(v=>th(v)-.014,v=>th(v)+.014,.593,.930,.014,A,2,19);
      pin(side*.19,.593,.014,.007,B);
    }
  }
  const ribbed=[1,2,7,9].includes(style);
  if(ribbed) {
    band(.001,.085,D);
    if(style===1||style===7) {
      band(.026,.014,W,.0085);
      band(.056,.014,W,.0085);
    }
  } else band(.003,.013,style===4?D:S);
  // Each cut has a different construction. The colours and motif are
  // independent of the geometry, enabling reuse across the crowd.
  switch(style){
    case 0:
      collar('fold');
      layer(-.052,.052,.003,.92,.007,S,3,30,false,.84);
      for(let i=0;i<8;i++)pin(0,.087+i*.106,.011,.007,W);
      pocket(.575,.49,.48,.16,false);
      break;
    case 1:
      collar('rib');
      layer(-.046,.046,.08,.938,.006,D,3,33);
      for(let i=0;i<7;i++)pin(0,.115+i*.124,.014,.009,B);
      for(const side of [-1,1]) {
        layer(v=>side*(.71+.24*v),v=>side*(.81+.24*v),.174,.393,.011,A,3,12);
        layer(v=>side*(.75+.24*v),v=>side*(.77+.24*v),.174,.393,.013,D,2,12);
      }
      break;
    case 2:
      hood();
      layer(v=>-.83+.351*v,v=>.83-.351*v,.133,.405,(u,v)=>.008+.022*Math.sin(u*pi)*Math.sin(v*pi),S,17,12,false,.89);
      for(const side of [-1,1])layer(v=>side*(.85-.36*v),v=>side*(.838-.36*v),.137,.398,.011,D,1,10);
      break;
    case 3:case 10:
      lapel();
      for(const side of [-1,1]) {
        for(let i=0;i<3;i++)pin(style===10?side*.244:0,.128+i*.116,.015,.008,K);
        layer(side*.365,side*1.057,.186,.242,(u,v)=>.009+.009*(1-v),S,10,4,false,.74);
      }
      if(style===3) {
        layer(.33,.83,.594,.639,.009,D,9);
        layer(.35,.82,.642,u=>.669+.017*Math.sin(u*8),.011,A,12);
      } else {
        band(.307,.067,D);
        layer(-.192,.192,.297,.377,.013,B,7);
        layer(-.152,.152,.313,.362,.016,D,6);
        layer(pi/2,pi*1.5,u=>.722+.059*Math.cos(tau*u),.921,(u,v)=>.012+.019*(1-v),S,32,8,false,.9);
      }
      break;
    case 4:case 7:case 9:
      collar('rib');
      if(style===7)band(.898,.021,A);
      if(style===7) {
        for(const side of [-1,1])layer(side*1.4,side*1.69,.02,.888,.009,A,5,20);
      }
      break;
    case 5:
      collar('tall');
      band(.746,.164,A);
      band(.744,.023,D,.009);
      band(.141,.027,A);
      zip();
      for(const side of [-1,1]){
        layer(side*.679,side*.733,.224,.463,.009,D,3,10);
        pin(side*.699,.459,.016,.007,B);
      }
      break;
    case 6:
      collar('fold');
      layer(-.043,.043,.016,.928,.009,D,4,28);
      for(const side of [-1,1]) {
        pocket(.568,side*.515,.56,.173,true);
        layer(side*.308,side*.325,.016,.54,.006,B,2,20,false,.75);
        layer(side*.056,side*.062,.014,.922,.012,B,2,27,false,.71);
        layer(side*.429,side*.455,.104,.348,.008,D,1,12);
      }
      for(let i=0;i<8;i++)pin(0,.08+i*.112,.012,.007);
      band(.687,.012,B);
      band(.091,.016,B);
      band(.073,.005,B);
      band(.688,.01,D,.009);
      break;
    case 8:
      collar('tall');
      for(const side of [-1,1]) {
        pocket(.645,side*.49,.49,.18,true);
        pocket(.288,side*.586,.748,.215,true);
      }
      zip();
      break;
    case cardigan:{
      // Open knit with a rolled ribbed facing, a crew-neck tee underneath
      // and two deep patch pockets. All layers use the same spine weights.
      // Knit shawl collar wraps behind the neck and folds back on itself.
      // The inside roll hides the cut edges of the underlying shirt.
      patch(60,18,(u,v)=>{
        const a=.44+(tau-.88)*u;
        const t=Math.PI*v, side=Math.sin(a), front=Math.cos(a);
        const crown=.007*s(1-front,.18,.94);
        const r=.074+.005*Math.sin(t)+.015*Math.cos(t);
        const lift=.006*s(1-front,.16,.87);
        const y=top-.058+.048*Math.sin(t/2)+crown*Math.sin(t)+lift;
        return {point:[side*r,y,-.017-front*r],joint:spine(.98),paint:S,
          u:u*.41,v:v*.085,shade:.9+.05*Math.cos(58*Math.PI*u)};
      },true);
      const neckWidth=v=>.305+.12*s(v,.38,.91)+.167*s(v,.85,1);
      layer(v=>-neckWidth(v),neckWidth,0,1,.0075,A,16,34);
      layer(-.57,.57,u=>.906+.026*Math.pow(2*u-1,2),u=>.924+.026*Math.pow(2*u-1,2),
        .011,A,18,3,false,.81);
      for(const side of [-1,1]){
        const edge=v=>side*(neckWidth(v)-.061);
        const outer=v=>side*(neckWidth(v)+.151);
        layer(edge,outer,0,.998,(u,v)=>.014+.009*Math.sin(pi*u)+.005*s(v,.76,1),S,12,34,false,.84);
        for(let j=0;j<7;j++) {
          const seam=v=>edge(v)+side*(.016+.028*j);
          layer(seam,v=>seam(v)+side*.011,.01,.993,
            (u,v)=>.016+.009*Math.sin(pi*(.022+.028*j)/.212)+.005*s(v,.76,1),S,1,27,false,.97);
        }
        layer(side*.59,side*1.27,u=>.096+.026*Math.abs(u-.5),.347,
          (u,v)=>.008+.009*Math.sin(pi*u)*Math.sin(pi*v),S,10,8,true,.92);
        layer(side*.59,side*1.27,.326,.351,.012,S,10,3,false,.74);
        if(side===1) for(let j=0;j<5;j++) {
          const v=.106+.143*j;
          pin(edge(v)+side*.093,v,.025,.008,K);
        }
      }
      break;
    }
    case 11:
      collar('tall');
      for(let i=0;i<5;i++) {
        const v=.265+i*.132;
        layer(-.254,.254,v,v+.009,.012,A,8,2);
        pin(-.245,v+.005,.014,.007,A);
        pin(.245,v+.005,.014,.007,A);
        pin(0,v+.005,.016,.008,B);
      }
      layer(-.01,.01,.02,.95,.01,D,1,25);
  }
  const mesh=new BufferGeometry();
  mesh.setAttribute('position',new Float32BufferAttribute(pos,3));
  mesh.setAttribute('skinIndex',new Uint8BufferAttribute(bones,4));
  mesh.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  mesh.setAttribute('uv',new Float32BufferAttribute(uv,2));
  mesh.setAttribute('swatch',new Float32BufferAttribute(swatch,3));
  mesh.setAttribute('printUV',new Float32BufferAttribute(print,2));
  mesh.setIndex(index);
  mesh.computeVertexNormals();
  const n=mesh.attributes.normal,a=new Vector3(),b=new Vector3();
  for(const [i,j] of borders){
    a.fromBufferAttribute(n,i).add(b.fromBufferAttribute(n,j)).normalize();
    n.setXYZ(i,...a);n.setXYZ(j,...a);
  }
  return mesh;
}
