import * as T from 'three';
import { part } from './workshop.js';

const cream=0xffeccf, orange=0xdd792d, sable=0x8e411e, charcoal=0x271e19;
const tau=Math.PI*2;

// Loft elliptical cross-sections from the haunches to the neck. Markings
// are baked into the actual fur surface so they follow the silhouette.
function coat(a,rows,shade,size=48) {
  const positions=[],colors=[],indices=[],rgb=new T.Color();
  rows.forEach(([y,w,d,z,x=0],i)=>{
    for (let j=0;j<size;j++) {
      const u=Math.sin(tau*j/size), v=Math.cos(tau*j/size);
      const px=x+w*u;
      positions.push(px,y,z+d*v);
      rgb.set(shade(i,u,v,px)).multiplyScalar(.95+.05*Math.sin(19*j+7*i));
      colors.push(rgb.r,rgb.g,rgb.b);
      if (i===rows.length-1) continue;
      const k=i*size+j, next=i*size+(j+1)%size;
      indices.push(k,next,k+size,next,next+size,k+size);
    }
  });
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();
  a.add(g,null,0,0,0);
}

function basket(a) {
  const {box,disc,metal}=a;
  a.shade(0,0,.457,.35,.62);
  a.shade(0,-.03,.233,.185,.53,.396);
  for (const s of [-1,1]) {
    a.shade(s*.047,.14,.052,.055,.47,.396);
    for (const d of [-1,1]) box(0x9a6240,s*.266,.159,d*.153,.056,.318,.06);
    for (let i=0;i<4;i++) {
      const y=.044+.079*i;
      box([0xb87c47,0xcb8c5a,0xd9985a,0xc48652][i],0,y,s*.192,.648,.069,.022);
      box(i%2?0xa76e3f:0xaa784d,s*.309,y,0,.027,.069,.362);
      disc(0x746353,s*.274,y,.205,.006,.005,metal,[Math.PI/2,0,0]);
    }
  }
  box(0x915638,0,.329,0,.651,.026,.416);
  box(0x195958,0,.353,0,.621,.038,.39,undefined,.018);
  box(0x499084,0,.376,0,.594,.036,.394,undefined,.016);
  for (const x of [-.239,-.22,.22,.239]) box(0xf2cb81,x,.393,0,.012,.004,.373);
}

function body(a) {
  const {ball,tube,disc,metal}=a;
  coat(a,[
    [.008,.01,.03,-.063],[.027,.093,.124,-.066],[.062,.114,.15,-.062],
    [.094,.119,.152,-.057],[.12,.118,.151,-.05],[.147,.116,.14,-.04],
    [.174,.108,.128,-.029],[.20,.102,.117,-.018],[.224,.094,.107,-.009],
    [.246,.087,.096,.004],[.263,.083,.09,.01],[.278,.077,.086,.017],
    [.29,.074,.077,.022],[.309,.062,.07,.024],[.343,.058,.059,.026],[.354,.01,.01,.026],
  ],(i,u,v)=>{
    if (v>.69-.08*Math.cos(i*.7)) return cream;
    if (i%3===1 && v<.29 && i>1) return sable;
    return v<-.7 ? 0xc56123 : orange;
  });
  for (const s of [-1,1]) {
    const slant=[-.52,0,0];
    ball(orange,s*.088,.088,-.065,.063,.099,.091,undefined,slant);
    ball(cream,s*.108,.027,.011,.037,.025,.071);
    coat(a,[
      [.022,.017,.023,.127,s*.047],[.049,.022,.029,.123,s*.047],
      [.085,.025,.027,.118,s*.046],[.127,.025,.026,.109,s*.044],
      [.147,.026,.027,.104,s*.046],[.163,.027,.031,.098,s*.049],
      [.189,.029,.036,.088,s*.052],[.215,.032,.036,.073,s*.054],
      [.241,.029,.03,.05,s*.047],[.26,.003,.003,.038,s*.035],
    ],i=>i<4?cream:i===5?0xaf511f:orange,20);
    ball(cream,s*.047,.023,.139,.03,.024,.042);
    for (const dx of [-.015,0,.015]) ball(cream,s*.047+dx,.018,.164,.012,.017,.021);
  }
  disc(0x0b887d,0,.312,.024,.074,.027,undefined,[],.078);
  disc(0x39b2a6,0,.319,.024,.075,.005);
  tube(0xe9a346,.003,[[0,.307,.099],[0,.3,.108],[0,.286,.102]],metal,4);
  ball(0xffbf45,0,.282,.108,.015,.015,.015,metal);
  ball(sable,0,.279,.122,.003,.005,.002);
}

function face(a) {
  const {ball,tube}=a;
  coat(a,[
    [-.069,.014,.022,.036],[-.061,.052,.047,.024],[-.049,.07,.061,.018],
    [-.036,.087,.074,.009],[-.028,.092,.078,.006],[-.018,.097,.084,.002],
    [-.009,.096,.086,.001],[.003,.09,.084,.001],[.015,.087,.083,.001],
    [.026,.084,.081,-.002],[.034,.082,.076,-.004],[.044,.079,.072,-.006],
    [.055,.074,.064,-.007],[.064,.064,.056,-.009],[.073,.052,.048,-.01],
    [.083,.029,.027,-.011],[.085,.001,.001,-.011],
  ],(i,u,v,x)=>{
    if (v>0 && (i<4 || (i<10 && Math.abs(x)<.007+.002*(9-i)))) return cream;
    if (i>8 && (Math.abs(u)<.08 || Math.abs(Math.abs(u)-.37)<.086) && v>.34) return sable;
    if ((i===4 || i===7 || i===11) && v<.62) return sable;
    if (v<-.5 && i%3===1) return 0xbf5824;
    return orange;
  },64);
  ball(cream,0,-.05,.076,.035,.021,.021);
  for (const s of [-1,1]) {
    ball(cream,s*.021,-.03,.082,.029,.026,.026);
    tube(sable,.0013,[[0,-.035,.105],[s*.012,-.046,.101],[s*.025,-.047,.097]],undefined,6);
    for (let i=0;i<4;i++) {
      const x=s*(.028+.002*i),y=-.04+.007*i;
      ball(sable,x,y,.105,.0013,.0013,.0013);
      tube(cream,.00065,[[x,y,.104],[s*.088,y+.011,.114],[s*(.147-.007*i),y-.03+.017*i,.102]],undefined,8);
    }
    tube(0x9d4a24,.0019,[[s*.024,.034,.077],[s*.043,.036,.069],[s*.059,.03,.056]],undefined,8);
  }
  ball(0x7f3c31,0,-.016,.105,.015,.009,.008);
  ball(0xe68175,0,-.013,.11,.013,.006,.005);
  tube(sable,.0016,[[0,-.019,.108],[0,-.032,.106]],undefined,2);
}

function eyes(a) {
  for (const s of [-1,1]) {
    const skew=[0,s*.31,s*.27];
    a.ball(charcoal,s*.039,0,.075,.024,.017,.01,undefined,skew);
    a.ball(0xcdcf65,s*.039,0,.078,.019,.015,.009,undefined,skew);
    a.ball(0x181313,s*.039,0,.081,.012,.014,.009,undefined,skew);
    a.ball(0xfff9e9,s*.039-.004,.005,.09,.0037,.0037,.002,a.light);
  }
}

export function cat(group,a) {
  basket(a);a.finish(group);
  const torso=part(group,'cat-breath',0,.395,0);
  body(a);a.finish(torso);
  const head=part(torso,'cat-head',0,.359,.057);
  face(a);a.finish(head);
  const lids=part(head,'cat-eyes',0,.009,0);
  eyes(a);a.finish(lids);
  const ears=[];
  for (const s of [-1,1]) {
    const ear=part(head,'cat-ear',s*.053,.046,-.011);
    coat(a,[
      [0,.037,.035,0],[.032,.034,.023,0,s*.008],[.055,.022,.014,0,s*.016],
      [.078,.007,.009,0,s*.025],[.081,.002,.002,0,s*.026],
    ],(i,u,v)=>i===3?sable:i>0 && v>.64?0xffb0a0:orange,28);
    a.finish(ear);
    ears.push(ear);
  }
  const tail=part(group,'cat-tail',.073,.443,-.146);
  const curl=[[0,.014,0],[.064,.003,.017],[.114,-.017,.049],[.128,-.021,.118],
    [.13,-.021,.19],[.152,-.014,.242],[.19,.001,.269],[.211,.019,.251],[.22,.035,.21]];
  const path=new T.CatmullRomCurve3(curl.map(v=>new T.Vector3(...v)));
  const brush=new T.TubeGeometry(path,48,.021,12);
  const fur=new Float32Array(brush.attributes.position.count*3);
  const tint=new T.Color();
  for (let i=0;i<brush.attributes.position.count;i++) {
    const t=brush.attributes.uv.getX(i);
    tint.set(t>.91 ? cream : Math.cos(t*tau*6)>.44 ? sable : orange);
    tint.toArray(fur,i*3);
  }
  brush.setAttribute('color',new T.BufferAttribute(fur,3));
  a.add(brush,null,0,0,0);
  a.ball(cream,...curl.at(-1),.022,.025,.022);
  a.finish(tail);

  return ({time=0,dt=1/60,player})=>{
    const dx=(player?.x??Infinity)-group.position.x, dz=(player?.z??Infinity)-group.position.z;
    const near=1-T.MathUtils.smoothstep(Math.hypot(dx,dz),1,5);
    const target=Math.atan2(dx,dz)-group.rotation.y;
    const yaw=T.MathUtils.clamp(Math.atan2(Math.sin(target),Math.cos(target)),-.85,.85);
    const breathe=Math.sin(time*2.66);
    torso.scale.y=1+breathe*.011;
    head.rotation.x=-.075-.36*near+.046*Math.sin(time*2);
    head.rotation.y=T.MathUtils.damp(head.rotation.y,near*yaw+.18*Math.sin(time*1.43),6,dt);
    head.rotation.z=.086*Math.sin(time*1.14);
    ears[0].rotation.z=-.084-.3*Math.pow(Math.max(0,Math.cos(time*2.3)),36);
    ears[1].rotation.z=.09+.27*Math.pow(Math.max(0,Math.cos(time*2.3-.61)),26);
    lids.scale.y=.99-.94*Math.pow(Math.max(0,Math.cos(time*1.46-.61)),112);
    tail.rotation.y=-.16+.16*Math.sin(time*1.8);
    tail.rotation.x=-.18*(.5+.5*Math.sin(time*3.6));
  };
}
