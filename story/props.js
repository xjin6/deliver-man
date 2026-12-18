import * as T from 'three';
import { part, painter } from './workshop.js';

const facing=[Math.PI/2,0,0];
const iron=0x34434a, rubber=0x24252b, ivory=0xffefd0, mint=0x75dacc, teal=0x007b78,
  silver=0xc5ccce, brass=0xdda45a, orange=0xe26d3a, wine=0x8e422c;

function stand(a,color,wood=false) {
  const {box,disc,metal}=a;
  a.shade(0,0,.442,.315,.3);
  for (const x of [-.286,.286]) for (const z of [-.155,.155]) {
    a.shade(x,z,.087,.083);
    disc(rubber,x,.035,z,.029,.07);
    disc(iron,x,.451,z,.018,.8,metal);
    disc(silver,x,.169,z,.021,.028,metal);
  }
  for (const y of [.18,.84]) {
    box(color,0,y,0,.68,.042,.41,undefined,.011);
    box(wood?0xb47b4e:ivory,0,y+.025,0,.667,.011,.405);
    box(iron,0,y-.024,0,.589,.024,.297,metal);
  }
  for (const x of [-.29,.29]) box(color,x,.67,0,.029,.065,.313);
}

export function medicine(group,a,english) {
  const {box,disc,metal,light,plate}=a;
  stand(a,teal);
  // Collapsible medicine window, with a lamp under the header.
  for (const s of [-1,1]) {
    disc(iron,s*.291,1.236,-.16,.015,.78,metal);
    disc(teal,s*.291,1.439,-.16,.021,.062);
    box(0xb6d6cb,s*.29,1.53,-.105,.028,.06,.156);
  }
  box(teal,0,1.589,-.087,.699,.168,.193,undefined,.028);
  box(mint,0,1.499,-.092,.592,.018,.12,light);
  plate(group,0,1.59,.011,.65,.135,'#006a6e','#fffbde',english?'PHARMACY PICKUP':'药 品 交 接');
  for (const i of [-1,0,1]) {
    const x=.205*i;
    box(0xcddedb,x,.333,0,.19,.246,.275,undefined,.016);
    box(i===0?orange:teal,x,.447,0,.193,.037,.276,undefined,.012);
    box(0x758f89,x,.37,.139,.13,.025,.004);
    box(ivory,x,.318,.14,.065,.041,.005);
  }
  sealedBag(a);
  box(teal,0,.72,.165,.597,.173,.031,undefined,.01);
  plate(group,0,.72,.182,.541,.122,'#007d7e','#fffad6',english?'SEALED':'封 签 完 好');
  a.finish(group);
}

// At the window the cords stand apart. In the rider's hand the two handles
// meet at a single grip near the inboard edge, keeping the bag off the thigh.
function sealedBag(a,held=false) {
  const {box,disc,tube,metal}=a;
  box(0xf9f4dd,0,1.049,.022,.364,.351,.179,undefined,.015);
  box(teal,0,.913,.022,.366,.047,.182);
  box(0xdecdb0,0,1.203,.021,.371,.06,.19,undefined,.009);
  box(0xfff8e2,0,1.216,.02,.369,.059,.192,undefined,.009);
  for (const s of [-1,1]) {
    const z=.021+.097*s;
    const grip=held ? -.063+.006*s : z-.034*s;
    const bend=held ? (z+grip)*.5 : z;
    tube(teal,.008,[[-.095,1.207,z],[-.073,1.316,bend],[0,1.371,grip],[.073,1.316,bend],[.095,1.207,z]]);
    for (const x of [-.095,.095]) disc(brass,x,1.205,z,.012,.007,metal,facing);
    box(0x117976,0,1.053,z,.179,.06,.006);
    box(teal,0,1.053,z+.001*s,.065,.172,.006);
    box(orange,0,1.207,z,.042,.08,.005);
    box(0xa8bbaf,s*.182,1.07,.02,.004,.234,.041);
  }
  box(orange,0,1.246,.021,.042,.004,.196);
  box(0xfffdfa,.118,.979,.116,.092,.111,.006);
  for (let i=0;i<11;i++) box(iron,.083+i*.007,1.004,.12,i%3?.003:.005,.037,.002);
  for (let i=0;i<3;i++) box(iron,.11,.974-.013*i,.12,.057,.003,.002);
}

export function createMedicineBag() {
  const group=new T.Group(), a=painter();
  group.name='sealed-medicine-bag';
  sealedBag(a,true);
  a.finish(part(group,'medicine-package',0,-1.371,.063));
  group.scale.setScalar(.66);
  return group;
}

export function createFoldedUmbrella() {
  const group=new T.Group(), a=painter();
  group.name='folded-green-umbrella';
  // A hooked wooden grip, telescoping shaft and the same green fabric
  // gathered into folds under a cream tie with a brass snap.
  a.tube(0x874e32,.011,[[0,-.053,-.039],[0,-.015,-.039],[0,0,0],[0,-.015,.039],[0,-.07,.039]]);
  a.disc(brass,0,-.067,.039,.013,.014,a.metal);
  a.disc(silver,0,-.108,.039,.008,.071,a.metal);
  a.disc(0x166249,0,-.293,.039,.047,.336,undefined,[],.023);
  for(let i=0;i<10;i++) {
    const angle=i*Math.PI/5;
    const point=(r,y)=>[Math.sin(angle)*r,y,.039+Math.cos(angle)*r];
    a.tube(i%2?0x279f71:0x58bb78,.012,[
      point(.045,-.124-.006*(i%3)),point(.039,-.193),point(.027,-.313),
      point(.028,-.365),point(.014,-.457),
    ],undefined,12);
    a.ball(brass,...point(.044,-.121-.006*(i%3)),.005,.008,.005,a.metal);
  }
  a.disc(ivory,0,-.148,.039,.057,.021);
  a.disc(0x185748,0,-.302,.039,.046,.036);
  a.ball(brass,0,-.302,.085,.008,.008,.005,a.metal);
  a.disc(iron,0,-.46,.039,.025,.022,a.metal);
  a.disc(brass,0,-.482,.039,.01,.028,a.metal);
  a.finish(group);
  return group;
}

export function recorder(group,a,english) {
  const {box,ball,disc,tube,plate,metal,light}=a;
  stand(a,0x75422f,true);
  // The cassette is visible through a smoked panel, with individual wheels.
  box(iron,0,1.044,.016,.47,.341,.225,undefined,.027);
  box(orange,0,1.044,.025,.456,.315,.232,undefined,.02);
  box(0x18222c,0,1.047,.143,.414,.26,.016,undefined,.006);
  box(0x454748,0,1.072,.158,.341,.176,.017,undefined,.008);
  box(0xf3cc8d,0,1.083,.17,.305,.127,.012,undefined,.006);
  box(0x803730,0,1.129,.178,.287,.013,.005);
  box(iron,0,1.079,.179,.232,.068,.006,undefined,.002);
  const wheels=[];
  for (const s of [-1,1]) {
    const x=s*.072;
    disc(0x2b2023,x,1.079,.181,.051,.009,undefined,facing);
    disc(ivory,x,1.079,.187,.034,.007,undefined,facing);
    disc(iron,x,1.079,.19,.015,.008,undefined,facing);
    for (const z of [-.012,.045]) disc(iron,s*.132,1.218,z,.019,.01,metal);
    disc(silver,s*.132,1.254,.014,.041,.075,metal);
    ball(iron,s*.132,1.293,.014,.04,.033,.04);
    for (let i=0;i<4;i++) disc(iron,s*.132,1.229+.014*i,.014,.042,.004);
    tube(wine,.011,[[s*.222,1.146,-.014],[s*.267,1.27,-.018],[s*.203,1.381,-.014],[0,1.385,-.014]]);
    box(silver,s*.234,1.139,-.014,.024,.058,.057,metal,.008);
  }
  box(wine,0,1.383,-.014,.257,.033,.043,undefined,.014);
  for (let i=-2;i<=2;i++) box(i===-2?0xd54833:silver,i*.069,.949,.174,.057,.032,.036,metal,.006);
  for (let i=0;i<7;i++) box(i<4?mint:brass,-.18+i*.012,1.154,.156,.007,.014,.008,light);
  // Rolled cords and a pair of old cases on the lower shelf.
  for (let i=0;i<3;i++) {
    box([iron,orange,0xfde7b8][i],-.058,.24+.063*i,0,.407,.06,.26,undefined,.01);
    box(0xdac5a0,-.08,.24+.063*i,.13,.265,.032,.004);
    box(wine,-.18,.24+.063*i,.134,.035,.032,.004);
  }
  box(0x2d3c46,0,.705,.145,.567,.184,.042,undefined,.009);
  const found=plate(group,0,.705,.168,.53,.145,'#833427','#fff0cc',english?'LOST & FOUND':'失 物 招 领');
  const recording=plate(group,0,.705,.168,.53,.145,'#1b4c51','#fff0cc',english?'FIELD AUDIO':'街 头 采 音');
  a.finish(group);
  for (const s of [-1,1]) {
    const hub=part(group,'tape-hub',s*.072,1.079,.193);
    for (let i=0;i<3;i++) box(iron,0,0,0,.059,.005,.003,undefined,0,[0,0,i*Math.PI/3]);
    a.finish(hub);wheels.push(hub);
  }
  const led=part(group,'tape-light',.184,1.154,.156);
  disc(0xff573a,0,0,0,.008,.008,light,facing);a.finish(led);
  return ({time=0,point})=>{
    if (found) {
      found.visible=!point.id || point.id==='r1';
      recording.visible=!found.visible;
    }
    for (const hub of wheels) hub.rotation.z=-time*1.28;
    led.visible=time%1.23<.82;
  };
}

export function radio(group,a,english) {
  const {box,ball,tube,disc,plate,metal,light}=a;
  stand(a,0x6f3428,true);
  // Veneer, cream Bakelite surround, cloth-covered grille behind brass bars.
  box(0x693621,0,1.072,-.015,.641,.387,.273,undefined,.038);
  box(0xbb7752,0,1.072,-.017,.647,.337,.245,undefined,.033);
  box(brass,0,1.072,.112,.595,.353,.043,metal,.021);
  box(0xecd4a8,0,1.072,.127,.573,.336,.023,undefined,.014);
  box(0x4a322b,0,1.096,.138,.509,.231,.016,undefined,.008);
  for (let j=-7;j<=7;j++) box(0x825338,0,1.137+j*.009,.148,.487,.003,.006);
  for (let j=-12;j<=12;j++) box(brass,j*.0198,1.137,.15,.008,.136,.01,metal);
  box(0x1c4148,0,1.017,.148,.498,.057,.008);
  for (let i=-22;i<=22;i++) box(i%5?mint:ivory,i*.0105,1.023,.154,.002,i%5?.012:.027,.004,light);
  for (const s of [-1,1]) {
    disc(wine,s*.221,.944,.145,.038,.037,undefined,facing);
    disc(brass,s*.221,.944,.167,.031,.017,metal,facing);
    disc(ivory,s*.221,.944,.178,.023,.006,undefined,facing);
    box(iron,s*.221,.96,.183,.004,.012,.003);
    ball(iron,s*.24,1.27,-.074,.02,.021,.02,metal);
    const tip=[s*.35,1.79+s*.14,-.079];
    tube(silver,.005,[[s*.24,1.27,-.074],tip],metal,1);
    ball(silver,...tip,.011,.011,.011,metal);
  }
  for (let i=-3;i<=3;i++) box(i===3?orange:ivory,i*.038,.942,.147,.032,.034,.043,undefined,.005);
  // Chrome ribbon microphone with vents, pivot forks and cord.
  disc(iron,.14,1.282,.03,.091,.029,metal);
  disc(brass,.14,1.346,.03,.013,.115,metal);
  tube(brass,.009,[[.063,1.497,.03],[.063,1.416,.03],[.14,1.389,.03],[.217,1.416,.03],[.217,1.497,.03]],metal);
  box(silver,.14,1.513,.03,.121,.201,.091,metal,.041);
  for (let i=-4;i<=4;i++) box(iron,.14,1.517+i*.017,.074,.094-Math.abs(i)*.006,.008,.012);
  box(brass,.14,1.51,.084,.013,.163,.008,metal);
  tube(rubber,.006,[[.144,1.427,.005],[.074,1.304,.036],[-.068,1.269,.06],[-.22,1.19,-.131],[-.296,.826,-.117],[-.257,.486,.013],[-.183,.368,.116]]);
  box(iron,0,.316,0,.508,.209,.269,undefined,.017);
  for (let i=-6;i<=6;i++) box(rubber,i*.032,.34,.135,.018,.103,.009);
  box(wine,0,.694,.156,.589,.155,.048,undefined,.012);
  plate(group,0,.694,.182,.553,.125,'#853d2e','#ffedbd',english?'LOCAL RADIO':'街 坊 电 台');
  plate(group,0,1.088,-.153,.374,.107,'#ffedbd','#5f3127','FM 97.3 MHz',Math.PI);
  a.finish(group);
  const dial=part(group,'tuning-needle',0,1.016,.157);
  box(0xff7742,0,0,0,.006,.052,.005,light);a.finish(dial);
  return ({time=0,frequency})=>{
    dial.position.x=Number.isFinite(frequency)
      ? .0225*(T.MathUtils.clamp(frequency,88,108)-98)
      : .162*Math.sin(time*.62);
  };
}

export function relay(group,a,english) {
  const {box,disc,light,metal,plate}=a;
  // A single illuminated marshalling post keeps the whole lane rideable.
  a.shade(0,0,.417,.329,.63);
  box(rubber,0,.063,0,.537,.126,.427,undefined,.028);
  box(orange,0,.151,0,.419,.077,.314,undefined,.022);
  box(iron,0,.771,0,.31,1.196,.194,metal,.034);
  for (const s of [-1,1]) {
    box(teal,s*.16,.89,0,.058,1.14,.19,undefined,.014);
    box(mint,s*.174,.892,.086,.021,1.119,.032,light);
    disc(orange,s*.164,1.445,.006,.031,.091);
  }
  box(0x23303b,0,1.47,0,.497,.411,.202,undefined,.054);
  box(orange,0,1.489,.089,.458,.289,.046,undefined,.014);
  plate(group,0,1.443,.114,.397,.143,'#ffbf4e','#102738',english?'RELAY':'接 力');
  for (let x=-4;x<4;x++) for (let y=0;y<2;y++) {
    const c=(x+y)%2?ivory:iron;
    box(c,(x+.5)*.047,1.546+y*.043,.114,.047,.043,.006);
    box(c,(x+.5)*.037,.233+y*.037,.098,.037,.037,.006);
  }
  const flags=[];
  a.finish(group);
  for (let i=0;i<3;i++) {
    const mark=part(group,'relay-chevron',0,.479+.25*i,0);
    for (const s of [-1,1]) for (const d of [-1,1]) {
      box(0xffb448,s*.058,0,d*.103,.178,.051,.011,light,0,[0,0,-s*.74]);
    }
    a.finish(mark);
    flags.push(mark);
  }
  return ({time=0})=>{
    for (let i=0;i<flags.length;i++) flags[i].visible=(time*2.4+3-i)%3<2.28;
  };
}

export function photo(group,a) {
  const {box,ball,disc,tube,metal,light}=a;
  for (let i=0;i<3;i++) {
    const angle=(i-.5)*Math.PI*2/3, dx=.336*Math.sin(angle), dz=.336*Math.cos(angle);
    const at=t=>[dx*t,1.15-1.12*t,dz*t];
    a.shade(dx,dz,.089,.081);
    tube(silver,.015,[at(.34),at(1)],metal,1);
    tube(iron,.022,[at(.04),at(.56)],metal,1);
    tube(orange,.027,[at(.533),at(.574)],undefined,1);
    tube(rubber,.024,[at(.963),at(1)],undefined,1);
    ball(rubber,dx,.032,dz,.03,.033,.03);
    tube(iron,.009,[[0,.663,0],at(.65)],metal,1);
  }
  disc(iron,0,.866,0,.017,.494,metal);
  disc(orange,0,1.086,0,.061,.078);
  disc(iron,0,1.165,0,.047,.094,metal);
  box(rubber,0,1.219,0,.151,.024,.091,undefined,.008);
  tube(iron,.009,[[0,1.153,0],[.183,1.088,-.064],[.25,1.064,-.149]],metal);
  tube(wine,.017,[[.214,1.076,-.102],[.257,1.062,-.166]],undefined,1);
  // Rangefinder camera with a leather grip, concentric rings and a neck strap.
  box(silver,0,1.319,0,.294,.179,.138,metal,.02);
  box(iron,0,1.311,0,.299,.115,.143,undefined,.012);
  box(0x5f3628,-.115,1.311,.078,.062,.117,.04,undefined,.015);
  box(iron,.088,1.386,.068,.049,.031,.012);
  box(0x50889e,.088,1.386,.076,.029,.019,.008,light);
  for (const s of [-1,1]) {
    disc(iron,s*.092,1.414,0,.032,.017,metal);
    disc(s===-1?orange:silver,s*.092,1.426,0,.024,.01,metal);
    ball(brass,s*.151,1.353,0,.013,.013,.013,metal);
  }
  tube(0xbd4b27,.008,[[-.151,1.353,0],[-.208,1.13,.03],[-.105,.944,.122],[.111,.966,.128],[.196,1.15,.022],[.151,1.353,0]],undefined,28);
  for (const [z,r,c] of [[.084,.082,silver],[.108,.077,iron],[.135,.071,rubber],[.157,.067,orange],
    [.176,.071,iron],[.195,.062,0x1a212c],[.21,.05,0x18415a],[.225,.038,0x271c38]]) {
    disc(c,0,1.316,z,r,.027,metal,facing);
  }
  ball(0x76b9ca,-.014,1.331,.239,.01,.007,.003,light);
  ball(0xacf6eb,.019,1.303,.239,.004,.004,.002,light);
  a.finish(group);
}

// Ten curved fabric gores, each bowed between two sewn ribs. Both sides
// of the canopy need to render when walking past it at eye level.
function canopy(a) {
  const cloth = a.paint.clone();
  cloth.side=T.DoubleSide;cloth.roughness=.39;
  const points=[],colors=[],indices=[],rgb=new T.Color();
  const gores=10, steps=8, rows=12;
  function at(panel,u,t) {
    const f=2*Math.PI/gores, angle=(panel+u)*f;
    const radius=.597*t*(1-.044*Math.sin(Math.PI*u)*t);
    const y=.314*(1-t*t)+Math.sin(Math.PI*u)*(.036*Math.sin(t*Math.PI)-.03*t*t*t);
    return [radius*Math.sin(angle),y,radius*Math.cos(angle)];
  }
  for (let i=0;i<gores;i++) {
    const base=points.length/3;
    for (let row=0;row<=rows;row++) {
      for (let j=0;j<=steps;j++) {
        const t=row/rows, u=j/steps;
        points.push(...at(i,u,t));
        rgb.set(row===rows-1?0xffe1a0:[0x166249,0x279f71,0x58bb78,0x76c89c,0x289373][i%5]);
        rgb.multiplyScalar(.84+.16*Math.sin(u*Math.PI));
        colors.push(rgb.r,rgb.g,rgb.b);
        if (row<rows && j<steps) {
          const k=base+row*(steps+1)+j;
          indices.push(k,k+steps+1,k+1,k+1,k+steps+1,k+steps+2);
        }
      }
    }
    const rib = Array.from({length:6},(_,j)=>at(i,0,j/5));
    a.tube(0x185748,.005,rib,undefined,12);
    a.tube(silver,.004,[[0,-.028,0],at(i,0,.52)],a.metal,1);
    a.ball(brass,...at(i,0,1),.011,.011,.011,a.metal);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  a.add(geometry,null,0,0,0,cloth);
}

export function umbrella(group,a,english) {
  const {box,disc,tube,ball,metal,plate}=a;
  a.shade(0,0,.373,.367,.74);
  disc(iron,0,.053,0,.211,.103,metal,[],.239);
  disc(teal,0,.116,0,.19,.064);
  disc(0x315055,0,.318,0,.148,.384,metal,[],.12);
  disc(brass,0,.512,0,.155,.025,metal);
  disc(iron,0,.526,0,.132,.007);
  box(teal,0,.345,.142,.282,.127,.022,undefined,.01);
  plate(group,0,.345,.155,.266,.111,'#007471','#fff1c6',english?'RAIN':'借 伞');
  a.finish(group);
  const fabric=part(group,'rain-canopy',0,.516,0);
  tube(0x874e32,.021,[[-.127,.163,0],[-.127,.078,0],[-.067,0,0],[0,.078,0],[0,.313,0]]);
  disc(brass,0,.303,0,.023,.026,metal);
  disc(silver,0,.715,0,.011,.812,metal);
  disc(iron,0,.812,0,.022,.064);
  a.finish(fabric);
  const cover=part(fabric,'umbrella-ribs',0,.833,0);
  canopy(a);
  disc(wine,0,.334,0,.021,.069);
  ball(brass,0,.376,0,.021,.022,.021,metal);
  a.finish(cover);
  return ({time=0,rain=0})=>{
    fabric.rotation.z=-.031+(.005+rain*.024)*(Math.sin(time*2.6)+.4*Math.sin(time*4.5));
    fabric.rotation.y=.07*Math.sin(time*.72);
  };
}
