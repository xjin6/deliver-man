import * as T from 'three';
import { roomBounds } from './layout.js';
const metal=0xbca987, black=0x252c2a, ivory=0xffeaca;
const districts = {
  beijing:[0x427465,0xe5c393,'京','BEIJING'], shanghai:[0x505e74,0xd7b8a1,'沪','SHANGHAI'],
  guangzhou:[0x148278,0xbecab0,'粤','GUANGZHOU'], qinghe:[0x376b77,0xe7c99d,'海','QINGHE'],
};
export function palette(city,plan) {
  const [wall,trim,symbol,district]=districts[city];
  const shop=plan.area==='shop',office=plan.variant===3 && !shop;
  const accent=shop?[0,0x992f1e,0x226655,0xa36a28][plan.variant]:office?0x273d4a:wall;
  return {wall,trim,symbol,district,accent,office, shop, flat:plan.area==='flat',
    wood:office?0xb4ae9b:plan.variant===2?0xfbe2b3:0xedb582, metal, black, ivory};
}

export function architecture(scene, art, plan, palette, windowMap, english) {
  const {box,cylinder,sign,frame}=art;
  const {wood,wall,accent,flat,shop,office}=palette;
  const {x:w,z:d,ceiling:h}=roomBounds;
  const size=2*w, length=2*d;
  box(0xfaf6ed,0,-.10,0,size+.2,.20,length+.1,flat?'boards':office||plan.variant===3?'stone':'floor');
  box(0xfff9e9,0,h+.07,0,size,.14,length,'plaster');
  const windows=[];
  for (let side=0;side<4;side++) {
    const wide=side%2?length:size, roomDepth=side%2?w:d;
    frame(0,0,0,side*Math.PI/2,()=>{
      const front=-roomDepth;
      const base=shop?1.12:flat?.79:1.37;
      box(0xfff7e5,0,h/2,front-.09,wide,.18+h,.18,'plaster');
      box(flat?0xe4d2b8:shop?wood:wall,0,base/2,front+.02,wide,base,.043,shop||flat?'wood':'plaster');
      box(black,0,.077,front+.045,wide,.154,.09);
      box(office?metal:shop?0x4e2a1b:0x41554d,0,base,front+.056,wide,.068,.08);
      box(wood,0,h-.16,front+.064,wide,.30,.16,'wood');
      box(0xffbf61,0,h-.32,front+.089,wide,.036,.055,'light');
      if (shop) for(let j=-18;j<=18;j++) box(0x4a3020,j*.28,.58,front+.048,.019,1.07,.02);
      if (side!==2) return;
      for (const dir of [-1,1]) {
        const x=dir*2.97;
        const mesh=new T.Mesh(new T.PlaneGeometry(3.52,2.17),new T.MeshBasicMaterial({
          color: windowMap ? 0xedf3ff : 0xb9dcea,map:windowMap
        }));
        mesh.position.set(-x,1.83,d-.123);
        mesh.rotation.y=Math.PI;
        if (windowMap) for (let i=0;i<4;i++) {
          const uv=mesh.geometry.attributes.uv;
          uv.setX(i,(dir===1 ? .55:0)+uv.getX(i)*.45);
        }
        scene.add(mesh);windows.push(mesh);
        for(let j=-2;j<=2;j++) box(black,x+j*.883,1.83,front+.16,.054,2.29,.1);
        for(const y of [.73,2.32,2.95]) box(black,x,y,front+.16,3.62,.08,.11);
        box(wood,x,.69,front+.17,3.76,.092,.35,'wood');
        for(let j=0;j<6;j++) box(0xe8d0aa,x,2.49+j*.075,front+.215,3.50,.032,.09,'paint',[.23,0,0]);
      }
      if(!flat) {
        box(black,0,1.36,front+.07,2.12,2.72,.11);
        for(const s of [-1,1]) {
          box(0x618c90,s*.498,1.38,front+.14,.932,2.5,.08,'china');
          box(metal,s*.16,1.16,front+.25,.04,.6,.075,'metal');
        }
        sign(0,2.94,front+.16,1.22,.29,[english?'EXIT  ↓':'安全出口   ↓'],{bg:'#147959',lit:true});
        box(0x404c4a,0,.008,4.99,2.84,.016,1.20);
      }
    });
  }

  // Light from street-facing shop windows. The emissive strip and pendants
  // share a small number of real light sources with the counter.
  const ambient = new T.HemisphereLight(0xffeee0,0xcbaa8a,1.40);
  const key = new T.DirectionalLight(0xffebca,2.32);
  key.position.set(3,6,6);
  key.castShadow=true;
  key.shadow.mapSize.set(1536,1536);
  Object.assign(key.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:.1,far:24});
  key.shadow.normalBias=.012;key.shadow.bias=-.0004;
  // The ceiling and walls enclose the room. Cast shadows only from the contents.
  art.finish(false);
  const lamps=[];
  for(const x of [-2.92,2.72]) {
    const lamp=new T.PointLight(0xffc486,15,8,1.84);
    lamp.position.set(x,2.81,shop?-1.54:-1.98); lamps.push(lamp);
    for (const z of [-1.62,1.96]) {
      cylinder(black,x,3.17,z,.025,.77);
      cylinder(black,x,2.86,z,.16,.24,'metal');
      cylinder(shop?accent:0xac8854,x,2.67,z,.52,.23,'metal',[Math.PI,0,0],true);
      cylinder(0xffdfa4,x,2.555,z,.46,.052,'light');
    }
  }
  for(const x of [-4.4,0,4.4]) {
    box(0x4b4234,x,3.469,0,.107,.151,length);
    for(const z of [-4,0,4]) {
      cylinder(black,x,3.31,z,.155,.17);
      cylinder(ivory,x,3.223,z,.141,.018,'light');
    }
  }
  scene.add(ambient,key,key.target,...lamps);
  function update(night,rain) {
    key.color.set(night?0x91baff:0xffebca);
    key.intensity=night?.57:2.19-rain*.68;
    ambient.intensity=night?.84:1.54;
    for(const light of lamps) light.intensity=night?22:14;
  }
  return {update,dispose(){
    key.shadow.dispose();
    for(const mesh of windows){mesh.geometry.dispose();mesh.material.dispose();}
  }};
}
