import {addMarquee} from './marquee.js';
import {dressWindow, shopGoods, doorTrim} from './fixtures.js';

// A local frame for each wall, with positive depth pointing out of the
// building. This works on irregular city outlines as well as the grid.
function frame(center,n,layers) {
  const yaw=Math.atan2(n.x,n.z);
  const at=(u,v)=>({x:center.x+n.z*u+n.x*v,z:center.z-n.x*u+n.z*v});
  function part(batch) {
    return (u,y,v,w,h,d,color,tilt=0,pitch=0)=>{
      const p=at(u,v);
      batch.add(p.x,y,p.z,w,h,d,yaw,color,tilt,pitch);
    };
  }
  const box=part(layers.trim);
  function panel(kind,id,u,y,v,w,h,light=0,room=null) {
    layers.panels.add(kind,id,at(u,v),y,w,h,yaw,light,room);
  }
  function sign(u,y,v,kind) {
    box(u,y+.88,v,.055,.045,1.14,'#414443');
    box(u,y-.88,v,.055,.045,1.14,'#414443');
    box(u,y,v,.15,1.72,.52,'#302e27');
    for(const dir of [-1,1]){
      layers.panels.add('blade',kind,at(u+.078*dir,v),y,.5,1.68,yaw+dir*Math.PI/2,1.38);
    }
  }
  return {at,box,panel,sign,yaw,n,small:part(layers.close),rod:part(layers.conduits),
    bulb:part(layers.goods),leaf:part(layers.fronds),light:part(layers.stripLights)};
}

// Service displays and night lights are specific to their restaurants.
// Retain both the solid registered frontage and its handoff corridor.
export function serviceFront(layers,site,grid) {
  const restaurant=site.type==='restaurant';
  const id=restaurant?Number(site.id[1])-1:3;
  const wall=frame(site.front,site.approach,layers);
  const {at,box,panel,sign,yaw,small,rod}=wall;
  addMarquee(layers,wall,site,id);
  const color=['#873d2a','#285b50','#905538','#3a5447'][id];
  const brass='#b3976e';
  const width=grid?8.3:restaurant?6.6:5.7;
  const edge=grid?.14:.309;
  doorTrim(wall,grid?.236:.383,grid,color,restaurant);
  for(const s of [-1,1]){
    const u=s*(grid?4.5:width*.32), w=grid?2.47:width*.305;
    const y=grid?1.68:1.46, h=grid?2.1:2.46;
    panel('display',id,u,y,edge,w,h,1.26,{style:id,u,y,width:grid?12.4:width,height:3.28});
    for(const side of [-1,1])box(u+side*w*.5,y,edge+.013,.062,h,.061,'#352f26');
    box(u,y,edge+.025,.053,h,.046,brass);
    box(u,y+.39,edge+.03,w,.062,.065,brass);
    box(u,y-h*.5-.06,edge,w+.04,.1,.16,'#644c3a');
    for (let k=-7;k<=7;k++) small(u+w*.065*k,y-h*.5+.054,edge+.023,w*.057,.099,.047,color);
    small(u,y-h*.5+.109,edge+.036,w,.022,.049,brass);
    small(u,y+h*.5-.087,edge+.062,w,.145,.122,'#473329');
    for(const sign of [-1,1])small(u+sign*w*.48,y,edge+.071,.016,h,.02,brass);
    if(restaurant){
      shopGoods(wall,u,y-h*.5,edge,w,id,s);
      const depth=grid?1.09:1.35;
      const height=grid?2.76:2.265;
      const lamp=s*(grid?2.94:2.12), p=at(lamp,depth);
      box(lamp,height+.31,depth,.021,.25,.021,'#292822');
      layers.lanterns.add(p.x,height,p.z,.177,.211,.177,yaw,id===1?'#ffde9c':'#e53623');
      for(const sign of [-1,1])box(lamp,height+sign*.188,depth,.18,.042,.18,'#54372b');
      box(lamp,height-.287,depth,.024,.17,.024,'#9f3527');
      for(let i=-4;i<=4;i++){
        const dy=i*.037;
        const diameter=.368*Math.sqrt(1-(dy/.211)**2);
        rod(lamp,height+dy,depth,diameter,.006,diameter,'#a76328');
      }
      for(let i=0;i<8;i++){
        const a=Math.PI*i/4;
        rod(lamp+.023*Math.cos(a),height-.286,depth+.023*Math.sin(a),.009,.102,.009,'#a7341d');
      }
      rod(lamp,height-.241,depth,.065,.041,.065,brass);
      if(!grid){
        for (let j=0;j<9;j++) small(s*(.81+j*.263),2.45,1.682,.242,.086,.044,color);
        small(s*3.184,2.74,.972,.048,.083,1.314,'#463a2e');
        small(s*3.184,2.67,.359,.11,.31,.11,'#463a2e');
      }
    }
  }
  if (grid) {
    for(const side of [-1,1]){
      const u=side*1.79;
      box(u,1.49,.106,1.13,2.62,.17,color);
      panel('menu',id,u,1.61,.193,.77,1.53,1.07);
      box(side*2.87,1.49,.07,.21,2.89,.16,'#6e4831');
    }
    box(0,1.51,.198,1.75,2.5,.025,'#40352a');
    panel('door',id,0,1.73,.216,1.63,1.84,1.26,{style:id,u:0,y:1.73,width:12.4,height:3.28});
    box(0,1.51,.24,.065,2.47,.045,brass);
    box(0,.2,.47,2.65,.045,.66,'#908174');
    box(0,restaurant?3.88:3.62,.059,restaurant?8.92:7.43,1.38,.155,color);
  } else {
    panel('menu',id,-width*.32-.43,1.613,.546,.52,.99,.66);
    small(-width*.32-.43,1.613,.526,.548,1.022,.037,'#523526');
    for (const s of [-1,1])rod(-width*.32-.43+s*.176,2.31,.527,.012,.411,.012,brass);
    panel('door',id,.08,1.54,.394,.55,1.21,1.26,{style:id,u:.08,y:1.54,width,height:3.28});
  }
  if(restaurant){
    for(const u of [-1,1]){
      const p=at(u*1.25,grid?1.16:1.36);
      layers.stripLights.add(p.x,grid?3.08:2.69,p.z,1.67,.04,.11,yaw,'#ffdea0');
    }
    sign(width*.5-.13,grid?4.53:4.02,.86,id);
  } else {
    box(0,2.6,.32,2.28,.16,.41,'#544f42');
    const p=at(0,.52);
    layers.stripLights.add(p.x,2.57,p.z,1.69,.065,.08,yaw,'#ffe5a7');
  }
  layers.stats.services++;
}

function balcony(box,along,y,w,seed,shanghai) {
  const paint=shanghai?'#aa6950':'#b8b3a0';
  box(along,y,.36,w+.32,.13,.84,paint);
  box(along,y+.87,.748,w+.25,.065,.066,'#645e53');
  box(along,y+.09,.748,w+.25,.065,.066,'#645e53');
  for(let b=-4;b<=4;b++)box(along+(w*.12+.015)*b,y+.48,.74,.026,.79,.027,'#716b61');
  for(const s of [-1,1])box(along+s*(w*.48+.06),y+.86,.38,.038,.051,.74,'#716b61');
  if (seed%3!==0) {
    box(along,y+1.77,.58,w,.018,.024,'#4c4d47');
    for(let i=0;i<3;i++) {
      const x=along+(i-1)*w*.28,h=.72-(i%2)*.19;
      const shade=['#d9d2c1','#8ca7a4','#b78377','#385578','#cba466'][(seed+i)%5];
      box(x,y+1.77-h*.5,.59,w*.227,h,.025,shade,.02-i*.013);
      box(x,y+1.8,.59,.04,.105,.055,'#836043');
    }
  } else {
    box(along,y+.19,.55,w*.76,.22,.29,'#946248');
    for(let i=-2;i<=2;i++) box(along+i*.187,y+.38,.48,.22,.205+i*.03,.27,i%2?'#647541':'#577343',i*.28);
  }
}

function shopfront(layer,f,u,w,seed,grid,height) {
  const {box,panel,sign,yaw,at}=f;
  const style=seed%16, shade=['#18544a','#95523c','#7c734a','#303f45'][seed%4];
  const h=Math.min(3.4,height), ground=grid?.17:.04;
  const depth=grid?.108:.092;
  panel('shop',style,u,ground+h*.5,depth,w,h,1.07);
  for(const x of [-.49,-.177,.157,.49])box(u+w*x,ground+h*.37,depth+.028,.065,h*.75,.081,'#323b35');
  for(const y of [.77,.99])box(u,ground+h*y,depth+.02,w,.074,.09,'#584432');
  if (h>2.74 && seed%3) {
    const strips=seed%2?10:1;
    for(let i=0;i<strips;i++){
      const x=u-w*.5+w*(i+.5)/strips;
      const dye=i%2?'#dac69e':shade;
      box(x,ground+h*.765,.56,w/strips,.062,1,dye,0,.17);
      box(x,ground+h*.765-.157,1.028,w/strips,.17,.065,dye);
    }
    const lamp=at(u,.33);
    layer.stripLights.add(lamp.x,ground+h*.756-.02,lamp.z,w*.73,.07,.046,yaw,'#fff0c4');
  }
  const variant=({0:1,1:2,2:3,8:1,12:1,14:3})[style];
  if(variant) {
    const bh=h*.72;
    panel('display',style,u,ground+bh*.5+.019,depth+.008,w*.984,bh,1.21,
      {style:variant-1,y:bh*.5+.019,width:w,height:h});
    for(const s of [-1,1]){
      const x=u+s*w*.33;
      f.small(x,ground+.151,depth+.02,w*.30,.291,.101,shade);
      f.small(x,ground+.302,depth+.04,w*.31,.036,.157,'#8c6a45');
      shopGoods(f,x,ground+.029,depth+.034,w*.292,variant-1,s);
    }
  }
  if(variant && w>4.1 && h>2.85) {
    layer.candidates.push({
      style,variant,front:at(u,depth+.06),approach:f.n,...at(u,depth+2.06),
      mark(){
        sign(u+w*.4,3.48,.75,4);
        box(u,ground+1.1,depth+.064,.053,2.19,.048,'#252e2c');
        box(u,ground+.038,depth+.16,w*.344,.073,.32,'#beb99d');
        for (const s of [-1,1]) {
          box(u+s*.14,ground+1.07,depth+.094,.04,.41,.055,'#dfc49a');
          box(u+s*w*.167,ground+1.1,depth+.063,.101,2.21,.058,'#654831');
        }
        const glow=at(u,depth+.117);
        layer.stripLights.add(glow.x,ground+2.22,glow.z,w*.34,.056,.038,yaw,'#ffeba3');
      },
    });
  }
  layer.stats.shops++;
}

export function addFrontage(layers,{center,n,length,height,seed,style='residential',bays,storey,site,grid=false,door=false,roadDistance=50}) {
  const f=frame(center,n,layers);
  const {panel,box}=f;
  const {stats,city}=layers;
  const width=length/bays;
  const district=city==='guangzhou';
  const bottom=grid?.16:0;
  const floors=Math.min(22,Math.round(height/storey));
  if (length<2.4 || height<2.14) return;
  const offset=site?(site.front.x-center.x)*n.z-(site.front.z-center.z)*n.x:0;
  const frameTint=district?'#ede4cb':style==='deco'?'#d1be9a':'#b2ada1';
  const sidewalk=length>5.3&&height>3&&roadDistance<26;
  const retail=sidewalk && (style==='old'||style==='glass'||seed%5<2);
  // Façade elements over two metres above the ground stay clear of both
  // pedestrian capsules and the scooter handlebar sweep.
  if (sidewalk && !site && !door && retail) {
    const count=Math.min(8,Math.max(1,Math.round(length/7.9)));
    for(let j=0;j<count;j++){
      const span=length/count;
      shopfront(layers,f,(j+.5)*span-length*.5,span-.12,seed*17+j*3,grid,storey);
    }
  }
  if (sidewalk) {
    box(0,storey-.025,.089,length,.147,.238,frameTint);
    if(seed%3===1){
      const x=length*.5-.194;
      box(x,height*.48,.108,.072,height*.94,.08,'#5b6059');
      for(let i=1;i<floors;i++)box(x,storey*i+.13,.11,.126,.073,.137,'#46443f');
    }
    // Supply box, conduit bends, iron brackets, cable straps and junctions.
    // Avoid fitting any equipment over the actual shop glazing.
    if(length>8.2 && (!site || length>13) && !district && seed%4!==2) {
      const u=-length*.5+.304;
      const tint=seed%2?'#79827a':'#66706c';
      f.rod(u,1.64,.066,.084,3.29,.084,tint);
      f.rod(u+.177,1.73,.068,.032,3.43,.032,'#8d8c74');
      for(const y of [.21,.92,1.72,2.69,3.11]) {
        f.rod(u,y,.066,.12,.061,.12,'#5f655e');
        f.small(u+.062,y,.04,.39,.036,.047,'#464438');
      }
      if (!retail && (!site || Math.abs(u-offset)>4.3)){
        const x=u+.398;
        f.small(x,1.58,.102,.446,.64,.183,'#49544d');
        f.small(x,1.58,.202,.404,.583,.053,'#879180');
        for (let j=0;j<6;j++)f.small(x,1.355+.031*j,.23,.253,.018,.018,'#485148');
        f.small(x,1.723,.236,.151,.087,.022,'#30332e');
        f.small(x+.133,1.57,.233,.034,.047,.021,'#b8b6a6');
      }
    }
    if(height>6.2&&length>7.4&&seed%3===0&&!site) {
      // Patch cord segments follow a shallow catenary above the canopy.
      const pitch=(length-.52)/18;
      const y=storey+.342;
      for (let i=0;i<18;i++) {
        const f0=(i-9)/9, f1=(i-8)/9;
        const y0=y+.298*f0*f0, y1=y+.298*f1*f1;
        const x=pitch*(i-8.5);
        f.rod(x,(y0+y1)*.5,.274,.022,Math.hypot(pitch,y1-y0)+.005,.022,'#433b31',
          Math.atan2(y1-y0,pitch)-Math.PI/2);
      }
      for(const s of [-1,1])f.small((length*.5-.256)*s,y+.306,.149,.06,.073,.31,'#5a574c');
    }
  }
  for (let k=0;k<bays;k++) {
    const along=width*(k+.5)-length*.5;
    const portal=site&&Math.abs(along-offset)<(grid?6.32:4.01);
    for(let floor=0;floor<floors;floor++){
      if(!floor && ((retail&&!site&&!door)||portal||door&&Math.abs(along)<2.8))continue;
      if (site && floor===1 && Math.abs(along-offset)<(grid?5.36:4.21) && (grid||district))continue;
      const id=(seed*29+k*53+floor*11)%2371;
      const y=(floor+.557)*storey+bottom;
      const w=Math.min(width*.74,district?1.95:1.96+id%3*.07), h=Math.min(storey*(district?.694:.54),2.22);
      if (y+h*.56>height)continue;
      const lit=id%5===0?-.5:id%7<3?1.12:.027;
      const room={style:4+(id%4)+((id*271)%757)/810,u:0,y:h*.5+.67,height:h+.96,width:w*2.38};
      panel('window',id%16,along,y,.032,w,h,lit,room);stats.windows++;
      if (!sidewalk||floor>=8)continue;
      box(along,y-h*.5-.04,.099,w+.144,.109,.224,frameTint);
      if(district) {
        for(const s of [-1,1])box(along+s*w*.57,y,.066,w*.126,h,.095,'#526b56');
        box(along,y+h*.5+.049,.09,w*1.32,.127,.205,frameTint);
      } else if(grid||floor<=2){
        box(along,y+h*.5+.04,.09,w+.144,.092,.17,frameTint);
        for(const s of [-1,1])box(along+s*w*.5,y,.047,.068,h,.088,frameTint);
      }
      if(!floor||portal&&floor===1)continue;
      if(grid && style!=='warehouse' && id%5===2) {
        balcony(box,along,y-h*.55,w,id,false);stats.balconies++;
      } else if(!grid&&!district&&floor>1 && floor<=5 && (seed+k)%6===1 && id%7!==2 && w>1.49) {
        // Occasional exterior drying racks on low-rise neighbourhoods.
        const rodY=y+h*.44;
        for (const dir of [-1,1])
          f.rod(along+dir*w*.47,rodY,.38,.042,.81,.042,'#46544c',0,Math.PI/2);
        f.rod(along,rodY,.733,.031,w,.031,'#b5afa2',Math.PI/2);
        for(let j=-1;j<=1;j++) {
          const x=along+j*w*.291;
          const shade=['#e5dbca','#8fa7b5','#b9845b','#647c6c','#a45a4e'][(j+id+1)%5];
          const height=.584+.175*((j+id+2)%3);
          f.small(x,rodY-height*.5,.731,w*.238,height,.029,shade);
          f.small(x,rodY-height+.065,.749,w*.23,.036,.012,'#d6cdbc');
          for(const s of [-1,1])f.small(x+w*.074*s,rodY+.018,.73,.025,.085,.047,'#705337');
        }
      }
      if(floor<4) dressWindow(f,along,y,w,h,id,sidewalk,district||portal&&floor===1);
    }
  }
}
