import { localMenu } from '../real-maps/orders.js';

export function furnish(art, plan, site, city, palette, english) {
  const {frame, box:b, cylinder:c, ball, sign}=art;
  const {wood, ivory, black, metal, accent, flat, shop, district, office, wall} = palette;
  const {variant} = plan;
  const text=(cn,en)=>english?en:cn;
  const theme = '#' + accent.toString(16).padStart(6,'0');
  const tea = variant===2, bakery = variant===3;
  const porcelain=0xe5eadc, iron=0x353b37, brass=0xbc9052;
  function seat(x,y,z,w,h,d,col) {
    b(col,x,y,z,w,h,d,'paint',[],.055);
  }
  function plant(x,z,s) {
    c(0xdfccab,x,.246*s,z,.48*s,.49*s,'china',[],true);
    c(0x4b3426,x,.49*s,z,.437*s,.018);
    for(let i=0;i<14;i++) {
      const a=i*2.40, r=.26*(1-i/20)*s, h=(.39+i*.056)*s;
      const u=Math.cos(a), v=Math.sin(a);
      c(0x455832,x+r*.43*u,.48*s+h*.4,z+r*.43*v,.013*s,h*.85,'paint',[r*v/h,0,-r*u/h]);
      ball([0x3b6337,0x678348,0x25472e][i%3],x+r*u,.48*s+h*.84,z+r*v,.165*s,.425*s,.044*s,'paint',[.0,-a,-.91+i*.046]);
    }
  }
  function food(x,y,z,id) {
    c(porcelain,x,y+.019,z,.275,.032,'china');
    if (id===3) {
      for(const side of [-1,1]) {
        ball(0xcf7829,x+side*.055,y+.071,z,.112,.104,.205,'paint',[0,side*.26,0]);
        for (let i=-1;i<=1;i++) ball(0xf1b960,x+side*.055,y+.12,z+i*.044,.073,.008,.018,'paint',[0,.5,0]);
      }
    } else if(id===2) {
      c(0xf0dfb2,x,y+.137,z,.146,.217,'china',[],true);
      c(accent,x,y+.153,z,.144,.09);
      c(0xfdf3d9,x,y+.252,z,.163,.024);
      c(0x6b442c,x,y+.329,z,.015,.156,'paint',[0,0,.23]);
    } else {
      c(porcelain,x,y+.099,z,.236,.138,'china',[],true);
      c(0x8f421c,x,y+.164,z,.215,.011,'china');
      for(let j=-3;j<=3;j++) {
        ball(j%2?0x669044:0xedbb73,x+j*.021,y+.174,z+.028*Math.sin(4*j),.048,.019,.047);
      }
      for(let i=0;i<2;i++) b(0xb88c57,x+.045,y+.177,z-.023+i*.017,.335,.009,.009,'paint',[0,.2,-.036]);
    }
  }
  function boxes(x,y,z,w,d,count) {
    for (let i=0;i<count;i++) {
      const ox=x+w*((i+.5)/count-.5), h=.20+(.136*i% .20);
      b(i%2?0xbc8851:0xd6aa71,ox,y+h/2,z,w/count*.93,h,d);
      b(0xe3bf86,ox,y+h+.002,z,.07,.005,d+.007);
      b(0xebdfbf,ox+.043,y+.128,z+d/2+.002,.134,.078,.006);
      for(let j=0;j<5;j++) b(black,ox+j*.013,y+.134,z+d/2+.006,.006,.037,.003);
    }
  }
  function terminal(x,y,z) {
    b(black,x,y+.027,z,.4,.05,.29);
    b(black,x,y+.194,z,.06,.33,.065);
    b(iron,x,y+.317,z,.468,.329,.049,'metal',[-.06,0,0],.018);
    sign(x,y+.32,z+.035,.425,.277,['▣   08   '+text('取餐','OPEN'),'¥ 18.00'],{bg:'#142c2c',ink:'#beefd0',lit:true,border:false});
  }
  function chair(dir) {
    seat(0,.458,0,.46,.085,.457,accent);
    b(wood,0,.794,dir*.208,.45,.143,.05,'wood');
    for(const x of [-.18,.18]) for(const z of [-.18,.18]) {
      const h=dir*z>0?.86:.45;
      c(0x482d20,x,h*.5,z,.038,h);
    }
  }
  function table(h) {
    b(wood,0,h-.046,0,1.47,.092,.88,'wood',[],.027);
    for(const x of [-.58,.58]) for(const z of [-.31,.31]) b(black,x,h/2,z,.082,h-.05,.065,'metal');
    food(-.32,h,.1,variant); food(.29,h,-.13,flat?2:variant);
    b(0xc09764,.57,h+.07,.25,.19,.14,.12);
    b(ivory,.57,h+.159,.25,.102,.052,.036);
    c(0xa43620,.48,h+.052,-.26,.089,.105,'china');
  }
  function sofa(length=3.74) {
    const fabric=office?0x394a54:0x495e51;
    const width=(length-.36)/3;
    seat(0,.31,0,1.04,.40,length-.1,fabric);
    seat(.46,.65,0,.25,.85,length-.14,fabric);
    for (const s of [-1,1]) seat(0,.55,s*(length/2-.08),1.12,.52,.22,fabric);
    for(let j=-1;j<=1;j++) {
      seat(-.06,.525,j*width,.91,.18,width-.009,0x73837b);
      seat(.25,.82,j*width,.21,.57,width-.009,0x758678);
    }
    for (const s of [-1,1]) b(s>0?0xc07643:0xe2c68a,.06,.847,s*width,.168,.54,.54,'paint',[.3,0,-.27],.075);
  }
  function bread() {
    b(wood,0,.39,0,1.52,.78,2.01,'wood');
    for(const z of [-.96,.96]) for(const x of [-.7,.7]) b(iron,x,1.12,z,.044,.75,.044);
    for(const y of [.79,1.127]) {
      b(wood,0,y,0,1.57,.05,2.06,'wood');
      for(let i=-2;i<=2;i++) for(let j=-1;j<=1;j++) {
        const x=j*.456,z=i*.354;
        ball(y<1?0xcd8439:0xe4a25b,x,y+.124,z,.403,.19,.271);
        for(let k=-1;k<=1;k++) ball(0xffdfaa,x+k*.093,y+.206,z,.035,.021,.127,'paint',[0,.47,0]);
      }
    }
    b(0xb5dfe3,0,1.499,0,1.53,.022,2.04,'glass');
    sign(0,.58,1.021,1.24,.337,[text('手 工 烘 焙','FRESH BREAD')],{bg:theme});
  }
  function bookcase() {
    b(wood,-.21,1.24,0,.56,2.48,5.85,'wood');
    for(let n=0;n<5;n++) {
      const y=.26+n*.442;
      b(wood,.22,y,0,.56,.04,5.85,'wood');
      for(let i=-26;i<=26;i++) {
        const h=.308+.064*Math.sin(i*56+n);
        if((i+n*21)%17===0)continue;
        b([0x233947,ivory,accent,0x604535,0x356963][(i+35+n)%5],.245,y+.021+h/2,i*.105,.311,h,.09);
        b(metal,.403,y+.096,i*.105,.01,.017,.089);
      }
    }
  }
  function counter() {
    b(wood,0,.515,0,6.17,1.02,.80,'wood');
    for (let j=-24;j<=24;j++) b(0x4d3020,j*.125,.51,.417,.019,.96,.034);
    b(accent,0,.135,.46,6.16,.19,.094);
    b(ivory,0,1.012,0,6.32,.103,.927,'stone',[],.024);
    b(0xffc77e,0,.928,.437,6.1,.036,.037,'light');
    sign(0,.575,.456,1.9,.456,[text('外 卖 取 餐   01','PICKUP   /   01')],{bg:theme});
    terminal(1.47,1.063,0);
    for(let i=0;i<3;i++) food(-1.85+i*.54,1.064,-.06,variant);
    for(let i=0;i<4;i++) {
      c(0xf3e7cb,-2.65+i*.145,1.28,0,.129,.43,'paint',[],true);
      c(0x763726,-2.65+i*.145,1.49,0,.132,.02);
    }
    if(bakery) {
      b(0xabcadd,-1.46,1.334,.26,2.1,.54,.023,'glass');
      b(0xabcadd,-1.46,1.614,0,2.1,.023,.52,'glass');
      for (const x of [-2.49,-.42]) b(brass,x,1.337,.26,.042,.56,.042,'metal');
    }
    for(let k=0;k<2;k++) b(ivory,2.38+k*.28,1.232,.18,.227,.336,.15);
    for(let k=0;k<2;k++) b(accent,2.38+k*.28,1.259,.26,.09,.09,.009);
  }
  function pantry() {
    const menu=localMenu[city]?.[site.id]?.[0];
    const dish=menu?.dish ?? [null,text('红烧牛肉面','Beef noodles'),text('鲜柠檬果茶','Lemon tea'),text('黄油可颂','Croissant')][variant];
    const side=menu?.side ?? [null,text('卤蛋','Tea egg'),text('茉莉奶茶','Jasmine tea'),text('热拿铁','Latte')][variant];
    const slogan=tea?text('原 叶 现 泡','FRESH TEA'):bakery?text('今 日 出 炉','BAKED TODAY'):text('现 擀 鲜 面','HANDMADE NOODLES');
    b(wood,0,.52,.005,9.52,1.04,.74,'wood');
    b(metal,0,1.04,.01,9.54,.07,.83,'metal');
    for(let j=-7;j<=7;j++) {
      b(0x2f2d29,j*.61,.49,.39,.01,.92,.01);
      b(metal,j*.61+.28,.84,.398,.17,.022,.024,'metal');
    }
    for(const x of [-3.83,3.83]) {
      for (let j=0;j<4;j++) {
        const y=1.1+.41*j;
        b(wood,x,y,-.065,1.71,.048,.56,'wood');
        for(let i=0;i<6;i++) {
          const ox=x+(i-2.5)*.256;
          c([0xd8b66f,0x436960,0x9e3925,0xeee0b6][(j+i)%4],ox,y+.159,0,.192,.27,'china');
          c(brass,ox,y+.301,0,.201,.033,'metal');
          c(ivory,ox,y+.16,0,.196,.074);
        }
      }
    }
    sign(0,2.735,.005,5.52,.75,[site.name],{bg:theme,lit:true});
    for (let j=-1;j<=1;j++) {
      const words=[[dish+'     ¥18',side+'     ¥6'],[slogan,'●   '+district+'   ●'],[text('取餐请出示取餐码','Show pickup code'),text('早 07:00   晚 22:00','07:00  —  22:00')]][j+1];
      sign(j*1.85,1.978,0,1.76,.70,words,{bg:j?'#eee3c8':theme,ink:j?'#46241c':'#ffdf98',lit:true});
    }
    for (let i=0;i<7;i++) {
      const x=-2.25+i*.737;
      if (tea) { c(metal,x,1.33,.12,.328,.5,'metal'); c(black,x,1.6,.12,.351,.044); }
      else if (bakery) food(x,1.1,.12,3);
      else {
        c(iron,x,1.22,.108,.411,.298,'metal');c(metal,x,1.385,.108,.445,.042,'metal');
        c(black,x,1.44,.108,.125,.067);
      }
    }
    for(const s of [-1,1]) {
      frame(s*5.15,0,1.5,-s*Math.PI/2,()=>{
        sign(0,2.02,0,2.03,1.38,[slogan,site.name,'—   '+district+'   —'],{bg:s>0?'#f9e7c1':theme,ink:s>0?theme:'#fce6ac'});
      });
    }
  }
  function reception() {
    b(wood,0,.564,0,2.72,1.128,.8,'wood');
    b(0xe8d1a4,0,1.131,0,2.9,.061,.91,'stone');
    sign(0,.61,.413,1.72,.38,[text('来 访 登 记','RECEPTION')],{bg:theme});
    terminal(-.68,1.17,0); boxes(.48,1.17,0,.90,.53,2);
    sign(0,2.57,-2.045,3.02,.64,[site.name],{bg:theme,lit:true});
  }
  function mail() {
    b(iron,0,1.25,0,.39,1.86,5.61);
    for (let i=0;i<12;i++) for(let j=0;j<5;j++) {
      const z=(i-5.5)*.455, y=.56+j*.35;
      b(j%2?0x747b75:0x808884,.206,y,z,.065,.334,.439,'metal');
      b(black,.242,y+.064,z,.012,.036,.284);
      b(ivory,.244,y-.054,z,.015,.079,.171);
      c(metal,.255,y-.056,z-.152,.041,.018,'metal',[0,0,Math.PI/2]);
    }
    sign(.249,2.485,0,3.1,.386,[text('居 民 信 箱    /    01—60','MAIL   /   01—60')],{bg:theme,yaw:Math.PI/2});
  }
  function parcels() {
    for (let i=0;i<4;i++) {
      const y=.13+i*.47;
      b(metal,0,y,0,2.37,.061,.84,'metal');
      boxes(0,y+.031,.016,2.28,.68,4+i%2);
    }
    for(const x of [-1.17,1.17])for(const z of [-.39,.39]) b(iron,x,.94,z,.044,1.89,.044);
    sign(0,2.235,-.407,2.52,.364,[text('快 递 暂 存','PARCELS')],{bg:theme});
  }
  function lift(side) {
    frame(0,0,0,side===-1?0:Math.PI,()=>{
      b(black,0,1.72,0,3.18,3.41,.71,'metal');
      for(const s of [-1,1]){
        b(0x88928d,s*.587,1.258,.36,1.165,2.5,.039,'metal');
        b(metal,s*1.214,1.31,.388,.087,2.62,.11,'metal');
        b(iron,s*.552,1.17,.39,.043,2.17,.009);
      }
      b(metal,0,2.61,.386,2.516,.084,.112,'metal');
      sign(0,2.99,.389,1.27,.408,[(side<0?'▲   ':'▼   ')+'0'+plan.floor+' F'],{lit:true,border:false,bg:'#14221d',ink:'#ffb04f'});
      b(0x888579,1.397,1.216,.374,.159,.469,.04,'metal');
      c(0xffba44,1.397,1.254,.408,.092,.023,'light',[Math.PI/2,0,0]);
    });
  }
  function partition(dir) {
    b(0xf1dfc6,0,1.775,0,4.24,3.55,.20,'plaster');
    b(wall,0,.632,.02,4.23,1.26,.206,'plaster');
    b(wood,-dir*2.13,1.274,0,.124,2.548,.259,'wood');
    if(dir===1){
      b(wood,-3.145,3.037,0,2.192,1.027,.21,'wood');
      sign(-3.145,2.888,.124,1.055,.42,[office?'0'+plan.floor+'F':plan.floor+'01'],{bg:theme});
    } else {
      sign(.19,1.93,.124,1.85,.81,[site.name,text('单元公示栏','NOTICES')],{bg:theme});
      for(let i=0;i<3;i++) b(0xfffadc,-.39+i*.58,1.156,.132,.426,.556,.015);
    }
  }
  function lounge() {
    b(wood,0,.36,0,4.62,.69,.604,'wood');
    b(0x202826,0,1.56,-.18,2.61,1.41,.112);
    sign(0,1.56,-.115,2.52,1.318,[district, text('街 区 生 活','CITY LIFE')],{bg:theme,ink:'#eedca5',lit:true});
    plant(1.87,.08,.51);
    for(let i=0;i<8;i++) b(i%2?accent:wood,-2+i*.08,.89,0,.065,.34+i%3*.041,.216);
  }
  function kitchen() {
    b(wood,0,.478,0,.994,.95,5.81,'wood');
    b(ivory,0,.969,0,1.028,.046,5.89,'stone');
    for(let j=-3;j<=3;j++){
      b(wood,-.274,2.19,j*.792,.493,.84,.777,'wood');
      b(brass,-.018,1.91,j*.792,.043,.035,.36,'metal');
      if(j<1) food(.13,1.01,j*.671,1+j%2);
    }
    b(iron,.051,1.002,1.06,.537,.046,.754,'metal');
    c(metal,-.26,1.155,1.06,.043,.365,'metal');
    c(metal,-.18,1.327,1.06,.047,.19,'metal',[0,0,Math.PI/2]);
  }
  for(const item of plan.fixtures) frame(item.x,0,item.z,0,()=>{
    switch(item.kind) {
      case 'plant': plant(0,0,Math.min(1.23,item.height/1.65));break;
      case 'table': table(item.height); break;
      case 'chair': chair(item.style);break;
      case 'counter':counter();break;
      case 'pantry':pantry();break;
      case 'fridge':
        b(iron,0,1.05,0,1.16,2.1,.8,'metal');
        for(let j=0;j<4;j++){
          b(ivory,0,.31+j*.41,.397,1.081,.039,.207);
          for(let i=0;i<6;i++) c([accent,brass,ivory][i%3],i*.15-.375,.46+j*.41,.421,.119,.281,'china');
        }
        sign(0,1.91,.424,1.03,.29,[text('冷 饮','ICE')],{bg:theme,lit:true});break;
      case 'desk':reception();break;
      case 'mailboxes':mail();break;
      case 'parcels':frame(0,0,0,flat?Math.PI:0,parcels);break;
      case 'lift':lift(item.style);break;
      case 'partition':partition(item.style);break;
      case 'sofa':sofa();break;
      case 'banquette':frame(0,0,0,item.style<0?Math.PI:0,()=>sofa(item.d));break;
      case 'bread':bread();break;
      case 'bookcase':bookcase();break;
      case 'console':lounge();break;
      case 'kitchen':kitchen();break;
      case 'tea':
        b(wood,0,item.height/2,0,.96,item.height-.04,item.d,'wood',[],.051);
        b(metal,0,item.height-.012,0,1.04,.035,item.d+.02,'metal');
        food(0,item.height+.01,.37,2);food(.05,item.height+.01,-.48,shop?2:3);break;
    }
  });
  art.finish();
}
