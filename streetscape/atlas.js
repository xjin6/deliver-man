import * as THREE from 'three';

// A single mipmapped sheet covers windows, displays and street hardware.
// Shopfront panels have physical mullions in front, so those items move
// relative to the merchandise as the player walks past.
const stores = [
  ['清汤牛肉面','ALLEY NOODLES','HAND-PULLED NOODLES','#953f2c'],
  ['街角果茶','JASMINE','TEA & FRUIT','#285e55'],
  ['麦香烘焙','OVEN NO. 7','BAKERY & COFFEE','#935a44'],
  ['云栖花房','GREENHOUSE','FLOWERS & PLANTS','#516654'],
  ['巷东便利','EAST MART','GROCERIES • 24H','#185957'],
  ['新光照相馆','LUCKY FILM','STUDIO • FILM • PRINTS','#253c45'],
  ['平安大药房','EVERGREEN','PHARMACY','#22694c'],
  ['利民五金','WEST END','HARDWARE & REPAIRS','#334d71'],
  ['城南小炒','WOK & RICE','STIR FRY • DUMPLINGS','#742821'],
  ['老张理发','ZHANG & CO.','BARBER SHOP','#563b32'],
  ['每日鲜果','HARVEST','FRUIT & VEGETABLES','#607337'],
  ['光明眼镜','CLEAR VIEW','OPTICAL','#365b65'],
  ['向阳早点','SUNRISE','BREAKFAST • SOY MILK','#a55c2a'],
  ['春风书店','SOUTH WIND','BOOKS & STATIONERY','#395145'],
  ['江畔咖啡','RIVER CLUB','COFFEE • PASTRIES','#614534'],
  ['顺通快递','SWIFT POST','PICKUP • DROP-OFF','#d0762e'],
];
const roomColors=['#cdb695','#88958e','#a8b196','#807770','#b49c88','#637680','#bca794','#8b9b95'];
function random(seed) {
  let state=seed;
  return ()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296);
}
export const isEnglish=()=>typeof document!=='undefined' && document.documentElement.lang.startsWith('en');
export function shopName(id) { return stores[id][isEnglish()?1:0]; }
export function streetAtlas(city) {
  if (typeof document==='undefined') return null;
  const sheet=document.createElement('canvas');
  sheet.width=sheet.height=2048;
  const c=sheet.getContext('2d');
  if (!c) return null;
  const en=isEnglish();
  const rand=random(861);
  const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
  const circle=(x,y,r,col)=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=col;c.fill()};
  function type(text,x,y,max,size,color='#fff6d5',face='sans-serif',weight=600) {
    c.fillStyle=color;c.textAlign='center';c.textBaseline='middle';
    c.font=weight+' '+size+'px '+face;c.fillText(text,x,y,max);
  }
  function vertical(x,y,w,h,a,b) {
    const g=c.createLinearGradient(0,y,0,y+h);g.addColorStop(0,a);g.addColorStop(1,b);
    rect(x,y,w,h,g);
  }
  function glow(x,y,r,c1) {
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,c1);g.addColorStop(1,'rgba(255,207,130,0)');
    rect(x-r,y-r,r*2,r*2,g);
  }
  function cell(x,y,w,h,paint) {
    c.save(); c.translate(x,y);c.beginPath();c.rect(0,0,w,h);c.clip();
    paint();c.restore();
  }
  function lamp(x,y) {
    glow(x,y,64,'#ffbf5680');rect(x-1,0,2,y-6,'#1d211e');
    circle(x,y-1,6,'#fffbd7');rect(x-11,y-7,22,6,'#333a34');
  }
  function produce(x,y,w,h,count,fruit=false) {
    for(let j=0;j<count;j++){
      const x0=x+j*w/count,bw=(w/count)*(.68+.24*rand()),bh=h*(.5+rand()*.48);
      const goods=['#d07441','#bd523d','#d3b153','#f2e3ae','#86a6a2','#d8885a','#c6d5c1'];
      if (fruit) circle(x0,y-3,bw*.52,['#de7b3a','#c84929','#73a948','#ecc651'][j%4]);
      else {
        rect(x0,y-bh,bw,bh,goods[Math.floor(rand()*goods.length)]);
        rect(x0+1,y-bh*.81,bw-2,bh*.42,'#ffeece85');
        rect(x0,y-bh,bw*.21,bh,'#46282445');
      }
    }
  }
  function glass(w,h) {
    vertical(0,0,w,h,'#b8edff42','#2b425747');
    c.fillStyle='#c6eeff17';
    for (let k=0;k<3;k++){
      const x=rand()*(w+80)-90;
      c.beginPath(); c.moveTo(x,0); c.lineTo(x+38,0); c.lineTo(x+138,h);c.lineTo(x+100,h);c.fill();
    }
    vertical(0,0,w,36,'#101c23af','#16232d00');
  }
  function plants(x,y,r) {
    for (let i=0;i<17;i++) {
      const a=rand()*Math.PI-.5*Math.PI;
      c.fillStyle=['#405943','#497449','#85a259','#acbd6d'][i%4];
      c.beginPath();c.ellipse(x+r*Math.sin(a)*.7,y-r*Math.cos(a),r*.18,r*.51,a,0,2*Math.PI);c.fill();
    }
    rect(x-r*.64,y,r*1.28,r*.64,'#ad6d4c');rect(x-r*.73,y-2,r*1.46,4,'#dea36f');
  }
  function shop(id) {
    const [zh,name,sub,bg]=stores[id];
    rect(0,0,512,256,'#2b2b26');
    vertical(0,55,512,190,'#242a29','#68543b');
    for(let k=0;k<3;k++){
      const x=11+172*k;
      rect(x,82,142,119,'#322f27');
      if ((id+k)%4) {
        for(let row=0;row<4;row++){
          produce(x+3,108+row*29,139,25,11+k*2,id===10||id===1);
          rect(x,108+row*29,144,3,'#b18c62');
        }
      } else {
        vertical(x,83,142,94,'#968568','#514539');
        for(let s=0;s<3;s++) {
          rect(x+7+s*44,93,37,42,'#e3d3a9');rect(x+9+s*44,95,33,38,bg);
          if(id===5)circle(x+25+s*44,114,10,'#eebe82');
          else {circle(x+25+s*44,113,13,'#f1d599');circle(x+25+s*44,113,10,'#af5032')}
        }
        rect(x,169,142,28,'#3b332b');
        rect(x,169,142,4,'#d29e73');
        for(let h=0;h<3;h++)lamp(x+26+h*44,80);
      }
      if (id===3||id===6||id===14||k===0) plants(x+103,197,20+rand()*9);
      rect(x,76,144,3,'#ffdf9a');
      glow(x+72,78,88,'#ffd48339');
    }
    glass(512,246);
    for (const x of [0,157,249,339,500]) {
      rect(x,57,10,199,'#2b3532');rect(x,57,1,199,'#b5ac98');
    }
    for(const x of [2,342]){rect(x,175,158,35,bg);type(sub,x+78,194,134,12)}
    rect(211,135,76,24,'#d4b479');type(en?'OPEN':'营业中',249,147,65,14,'#412f1e');
    rect(0,0,512,64,bg);rect(0,59,512,3,'#fbcc8d');rect(0,0,512,5,'#22292157');
    const emblem=id===6?'+':zh[0];
    circle(40,30,21,'#f4eac7');
    type(en?name[0]:emblem,40,31,34,25,bg);
    type(en?name:zh,188,31,232,37,'#fff3c8','"PingFang SC",sans-serif',700);
    type(sub,408,26,172,13);type('•  '+(id+15)+'  •',408,43,150,11);
    rect(0,63,512,8,'#22232598');rect(0,228,512,28,'#232821');
    for(let k=2;k<510;k+=9) rect(k,231,7,23,'#665345');
    rect(167,227,170,29,'#343936');
  }
  for (let i=0;i<16;i++) cell(i%4*512,Math.floor(i/4)*256,512,256,()=>shop(i));
  // The glass layer varies in both colour and furnishings, independently
  // of which floor receives a warm interior light after dark.
  function room(i) {
    const tint=roomColors[i%roomColors.length], trim=city==='guangzhou'?'#e4dfc9':'#b7bab2';
    rect(0,0,256,256,'#273738');
    vertical(15,21,226,207,'#362e2d',tint);
    if(i%2===0) {
      rect(56,64,77,66,'#3b3229');rect(60,68,69,58,'#bea682');
      circle(79,88,11,'#dfc694');rect(60,101,69,25,'#6c846a');
    } else {
      rect(115,49,94,142,'#3b2d22');
      for(let k=0;k<4;k++) {
        rect(118,78+30*k,88,3,'#b79772');produce(120,78+30*k,90,27,9);
      }
    }
    if(i%3!==1) lamp(74+(i%4)*32,53+(i%3)*11);
    rect(42,171,168,67,'#675141');rect(49,167,154,5,'#bd996f');
    if(i%3===1)plants(78,145,32);
    if(i%5===2) {
      for(let y=21;y<200;y+=10) {
        rect(14,y,228,7,'#d5d1b9');rect(14,y+6,228,2,'#645d53');
      }
    } else {
      const closed=i%7===4;
      for (const right of [0,1]){
        c.save();
        if(right){c.translate(256,0);c.scale(-1,1)}
        const width=closed?112:16+rand()*63;
        for (let x=14;x<width+14;x+=9){
          rect(x,14,10,217,tint);rect(x,14,2,217,'#231e1e30');rect(x+4,14,3,217,'#fff3dc30');
        }
        c.restore();
      }
    }
    glass(256,256);
    rect(0,0,256,11,trim);rect(0,238,256,18,trim);
    rect(1,2,10,242,trim);rect(245,2,10,242,trim);
    rect(10,79,237,6,trim);rect(125,9,8,234,trim);
    if(city==='shanghai')rect(9,179,238,6,trim);
    if(i%4===1)for(let y=152;y<240;y+=15) rect(0,y,256,3,'#2e393c');
    rect(12,11,233,3,'#243436');rect(12,85,232,4,'#243436');
    if(i%3===2) plants(183,211,38);
  }
  for(let k=0;k<16;k++)cell(k%8*256,1024+Math.floor(k/8)*256,256,256,()=>room(k));
  // Localized small displays: counter menus, apartment notices, and the
  // illuminated projecting shop blades visible from along the pavement.
  const notices=[['堂 食','DINE IN'],['鲜 茶','TEA'],['现 烤','BAKE'],['门 卫','ENTRY']];
  for(let k=0;k<4;k++)cell(k*256,1536,256,512,()=>{
    const accent=stores[k][3],bg=k===3?'#234d47':'#fff4d3';
    rect(0,0,256,512,bg);rect(7,7,242,498,accent);rect(13,13,230,486,bg);
    if(k===3){
      type(en?'NOTICE':'社区公告',128,57,202,34);
      for(let j=0;j<3;j++){
        rect(22,94+132*j,212,123,'#f7efdb');
        type((en?['RESIDENTS','MAINTENANCE','DELIVERIES']:['居民活动','电梯检修','外卖登记'])[j],
          122,116+132*j,168,18,'#6d4736');
        for(let f=1;f<6;f++)rect(36,126+132*j+14*f,80+rand()*100,2,'#898573');
      }
    } else {
      type(en?notices[k][1]:'今日推荐',128,47,188,34,accent);
      for(let j=0;j<3;j++) {
        const y=139+j*131;
        if(k===1) {
          rect(61,y-57,53,108,'#ccc5b8');
          rect(63,y-48,49,97,['#b56c35','#90ab67','#cfbb8b'][j]);
          rect(58,y-54,58,8,'#efcf96');
          rect(70,y-63,4,55,accent);
          rect(62,y-2,50,25,accent); type(en?'TEA':'茶',87,y+11,43,16);
          circle(111,y+34,18,'#e9ba57'); circle(111,y+34,14,'#ffdc74');
        } else if (k===2) {
          circle(84,y,49,'#b87b45');circle(84,y,46,'#fab659');
          for(let i=0;i<5;i++) {
            c.beginPath();c.ellipse(80+14*(i-2),y-4,5,24-Math.abs(i-2)*6,.25,0,2*Math.PI);
            c.fillStyle='#fce4af';c.fill();
          }
        } else {
          circle(87,y,56,accent);circle(87,y,53,'#c39358');circle(87,y,46,'#7b3325');
          for(let n=0;n<24;n++) {
            const a=rand()*Math.PI*2,r=rand()*38;
            circle(87+r*Math.cos(a),y+r*Math.sin(a),rand()*7+2,['#a9bd73','#fda063','#f2dc9d','#6b8b48'][n%4]);
          }
        }
        type('¥ '+[15,18,24][j],191,y,79,27,accent);
        const names=en?[['HOT','SOUP','BEEF'],['OOLONG','JASMINE','FRUIT'],['BUN','TOAST','PIE']]:
          [['汤面','拌面','牛肉面'],['乌龙','茉莉','果茶'],['欧包','吐司','鲜肉酥']];
        type(names[k][j],190,y+28,81,19,accent);
      }
    }
  });
  for(let k=0;k<4;k++)cell(1024+k*128,1536,128,512,()=>{
    const bg=stores[k][3];
    rect(0,0,128,512,bg);rect(6,6,116,500,'#ffdda8');rect(10,10,108,492,bg);
    const label=en?notices[k][1].replace(' ',''):['面馆','茶饮','面包','门岗'][k];
    for (let j=0;j<label.length;j++)type(label[j],64,58+395*(j+.5)/label.length,95,en?56:76);
    circle(64,33,5,'#fff5b1');circle(64,479,5,'#fff5b1');
  });
  cell(1536,1536,384,384,()=>{
    c.scale(.75,.75);
    rect(0,0,512,512,'#92928d');circle(256,256,248,'#333835');
    for(let j=0;j<9;j++) {
      c.strokeStyle='#8a8d84';c.lineWidth=6;c.beginPath();c.arc(256,256,28+j*25,0,Math.PI*2);c.stroke();
    }
    for(let i=0;i<16;i++){c.save();c.translate(256,256);c.rotate(i*Math.PI/8);rect(0,-3,226,6,'#7e837e');c.restore()}
    circle(256,256,47,'#676b63');
  });
  cell(1536,1920,384,128,()=>{
    rect(0,0,384,128,'#19362d');
    rect(5,5,374,118,'#ffd6a0');
    rect(9,9,366,110,'#19362d');
    type(en?'O P E N':'营 业 中',192,49,309,53,'#ffd794');
    type('07 : 00   —   22 : 00',192,94,310,22,'#ffe6b8');
  });
  cell(1920,1536,128,512,()=>{
    rect(0,0,128,512,'#18463e');
    rect(6,6,116,500,'#ffe9a0');rect(10,10,108,492,'#18463e');
    const label=en?'OPEN':'营业中';
    for (let j=0;j<label.length;j++)type(label[j],64,28+452*(j+.5)/label.length,94,77);
  });
  const texture=new THREE.CanvasTexture(sheet);
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=8;
  return texture;
}

export function atlasRect(kind,id) {
  if(kind==='placard')return [1536,1920,384,128];
  if(kind==='shop')return [id%4*512,Math.floor(id/4)*256,512,256];
  if(kind==='display')return [id%4*512+15,Math.floor(id/4)*256+72,137,101];
  if(kind==='door')return [id%4*512+174,Math.floor(id/4)*256+71,161,151];
  if(kind==='window')return [id%8*256,1024+Math.floor(id/8)*256,256,256];
  if(kind==='menu')return [id*256,1536,256,512];
  if(kind==='blade')return [id===4?1920:1024+id*128,1536,128,512];
  return [1536,1536,384,384];
}
