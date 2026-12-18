// All dimensions are metres in the front's local coordinate system. Small
// parts occupy the existing glass reveals, balconies or cornices. They use
// the near-field instance batches and never enlarge a shop's footprint.
const metal='#454739', oak='#66452e', copper='#b38954', white='#e7debf';
function dispenser(f,x,y,d,tint,h=.153) {
  f.rod(x,y+h*.5,d,h*.47,h,h*.47,tint);
  f.rod(x,y+h*.53,d,h*.482,h*.39,h*.482,'#eee3bf');
  f.rod(x,y+h*1.046,d,h*.41,h*.092,h*.41,'#262b26');
}

function ceramic(f,x,y,d,id) {
  const {bulb,rod}=f;
  rod(x,y+.027,d,.167,.058,.167,white);
  if (id===0) {
    bulb(x,y+.091,d,.279,.162,.279,'#e8d9bf');
    rod(x,y+.147,d,.254,.027,.254,'#bcba99');
    rod(x,y+.166,d,.237,.014,.237,'#8d4326');
    for (let k=0;k<8;k++) {
      const a=k*2.4;
      rod(x+.064*Math.cos(a),y+.176,d+.059*Math.sin(a),.041,.026,.041,['#d2a353','#6b863c','#a14322'][k%3]);
    }
  } else if(id===1) {
    rod(x,y+.158,d,.135,.256,.135,'#f3d895');
    rod(x,y+.131,d,.139,.109,.139,'#216a59');
    rod(x,y+.29,d,.16,.024,.16,'#fbedd7');
    rod(x,y+.359,d,.014,.154,.014,'#5c3c2d',.14);
  } else {
    for(let k=-1;k<=1;k++)
      bulb(x+k*.049,y+.098,d,.116,.119,.203,k?'#ba732e':'#e7a54f',-.48*k,.16);
  }
}

function fern(f,x,y,d,scale=1) {
  const {leaf,rod}=f;
  for (let i=0;i<14;i++) {
    const a=i*2.399, r=scale*(.054+i*.008), h=scale*(.332+i%5*.032);
    leaf(x+r*Math.cos(a),y+h,d+r*.54*Math.sin(a),.117*scale,.326*scale,.096*scale,
      ['#476241','#8aa34f','#698745','#334831'][i%4],-.92*Math.cos(a),.94*Math.sin(a));
  }
  rod(x,y+.103*scale,d,.224*scale,.206*scale,.224*scale,'#a05938');
  rod(x,y+.193*scale,d,.253*scale,.059*scale,.253*scale,'#bf7651');
  rod(x,y+.217*scale,d,.213*scale,.023*scale,.213*scale,'#4b3220');
}

export function shopGoods(f,x,base,v,w,id,side) {
  const {small,light,rod}=f;
  const y=base+.59;
  small(x,y,v+.073,w-.06,.075,.201,oak);
  small(x,y-.03,v+.171,w-.08,.018,.023,copper);
  light(x,y-.051,v+.089,w-.13,.014,.042,'#ffc67d');
  for (let k=-1;k<=1;k++) ceramic(f,x+w*k*.21,y+.034,v+.13,id);
  for (const s of [-1,1]) {
    rod(x+w*.36*s,y+.344,v+.142,.022,.701,.022,copper);
    small(x+w*.36*s,y-.12,v+.115,.065,.171,.087,metal);
  }
  if(side<0) {
    fern(f,x+w*.32,y+.029,v+.16,.83);
  } else {
    small(x,y+.735,v+.073,w-.06,.044,.144,oak);
    const count=Math.max(2,Math.min(4,Math.floor(w/.365)));
    for(let j=-count;j<=count;j++)
      dispenser(f,x+.155*j,y+.756,v+.083,['#9b2316','#99602d','#355d55'][(j+4)%3],.182+Math.abs(j%3)*.041);
  }
}

export function doorTrim(f,d,grid,accent,restaurant) {
  const {small,rod,light,panel}=f;
  const hw=grid?.965:.527;
  const h=grid?2.82:2.43;
  const bottom=grid?.214:.064;
  for(const s of [-1,1]){
    const x=s*hw;
    small(x,h*.5,d,.095,h,.145,metal);
    small(x-s*.032,h*.5,d+.078,.019,h,.031,copper);
    for(const y of [.4,1.41,2.19]){
      rod(x,y,d+.095,.049,.157,.049,'#777368');
      for(const t of [-1,1])rod(x,y+t*.08,d+.095,.054,.021,.054,copper);
    }
    small(x+s*.151,h*.45,d-.047,.186,h*.891,.15,accent);
    for(let i=0;i<5;i++)small(x+s*(.076+i*.038),h*.45,d+.029,.022,h*.88,.023,oak);
    for(let i=0;i<4;i++)small(x+s*.151,bottom+.042+i*.142,d+.058,.192,.116,.062,metal);
  }
  small(0,h-.064,d,hw*2,.124,.141,metal);
  small(0,h-.11,d+.073,hw*2,.027,.041,copper);
  small(0,bottom+.028,d+.069,hw*2,.068,.256,'#9c927b');
  for(let i=0;i<4;i++)small(0,bottom+.065,d+i*.044,.97,.005,.021,metal);
  const pull=grid?.235:-.322;
  rod(pull,1.186,d+.116,.036,.493,.036,copper);
  for (const s of [-1,1])rod(pull,1.186+s*.198,d+.076,.036,.123,.036,copper,0,Math.PI/2);
  if(restaurant){
    const signY=grid?1.562:1.38;
    small(.082,signY,d+.057,.432,.19,.027,'#3d3021');
    panel('placard',0,.082,signY,d+.073,.41,.174,.49);
    for(const s of [-1,1])small(.08+s*.093,signY+.16,d+.065,.011,.223,.014,white,s*.93);
    light(0,h+.024,d+.094,1.19,.04,.06,'#ffdb91');
  } else {
    small(hw+.137,1.422,d+.105,.154,.336,.058,'#222825');
    for(let i=0;i<4;i++)for(let j=-1;j<=1;j++)small(hw+.137+.037*j,1.334+.034*i,d+.138,.025,.019,.009,copper);
    light(hw+.137,1.52,d+.139,.089,.016,.008,'#7affc8');
  }
}

export function dressWindow(f,x,y,w,h,id,sidewalk,shaded) {
  const {small,rod,panel}=f;
  const foot=y-h*.5;
  if(shaded)return;
  const color=['#c8c5b7','#5b7174','#95978c','#6b6153'][id%4];
  small(x+.004,y,.082,.044,h,.058,color);
  small(x,y+.22*h,.077,w,.052,.061,color);
  small(x,foot+.042,.083,w,.053,.092,'#a49b8a');
  small(x,y+h*.5-.025,.07,w,.029,.037,'#564f42');
  if(!sidewalk)return;
  if(id%9===0){
    for (let k=-3;k<=3;k++)rod(x+k*w*.145,foot+.33,.21,.018,.735,.018,metal);
    for(const sy of [.04,.64])rod(x,foot+sy,.21,.028,w,.028,metal,Math.PI/2);
  } else if(id%5===1) {
    fern(f,x-w*.26,foot,.194,.86);
    fern(f,x+w*.185,foot,.154,.67);
    small(x,foot-.038,.157,w+.15,.077,.321,'#afa184');
  } else if(id%7===2) {
    const ax=x+w*.42,cy=foot-.32;
    small(ax,cy,.195,.776,.461,.398,'#d6d0bf');
    panel('fan',0,ax-.12,cy,.402,.407,.407);
    for(let i=0;i<6;i++)small(ax+.16,cy-.118+i*.049,.406,.158,.013,.017,'#66645d');
    small(ax+.144,cy+.174,.411,.127,.022,.015,'#245b68');
    for(const s of [-1,1]){
      small(ax+s*.308,cy-.271,.202,.061,.037,.395,'#625947');
      small(ax+s*.308,cy-.336,.126,.043,.255,.023,'#675d4e',0,.79);
    }
    rod(ax+.429,cy+.177,.078,.038,.661,.038,white);
    rod(ax+.367,cy-.108,.102,.037,.125,.037,white,Math.PI/2);
  } else if(id%7===3) {
    for(let i=0;i<5;i++)small(x,y+h*.5-.023-i*.042,.117,w+.07,.019,.197,color,0,.46);
  }
}
