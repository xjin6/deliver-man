import * as T from 'three';
import {createCharacter} from './character-model.js';
import {outfitNames} from './wardrobe/index.js';
import {hairColors,scanTemplate} from './portraits/index.js';
import {createPhotoStudio} from './portraits/scan/studio.js';
import {guest} from './portraits/scan/identity.js';
import {guestFace} from './portraits/local.js';
import {defaultLook,personalLook,casualLook,workLook,bodyLimits,dyes,soles,helmets,complexions,personFor,sanitizeLook,sculptKeys} from './cast.js';
import {createRider} from './rider3d.js';
import {batchRider} from './render-quality.js';

const hex=value=>'#'+value.toString(16).padStart(6,'0');
const count=n=>String(n).padStart(2,'0');
const clamp=T.MathUtils.clamp;

// This is the same character factory and skeleton used by the running game.
// The preview has its own scene but uses the existing WebGL context.
export function createFittingRoom({renderer,environment,store,english,apply,finish,saveWarning}) {
  const tr=(cn,en)=>english?en:cn;
  const dialog=document.createElement('dialog');
  dialog.id='fitting-room';
  dialog.setAttribute('aria-labelledby','studio-title');
  document.body.appendChild(dialog);
  const sections=tr(['穿搭','面容','捏脸','装备','体型'],['Clothes','Face','Sculpt','Gear','Body']);
  const views=tr(['全身','特写','步行','骑行'],['Full body','Portrait','Walk','Ride']);
  const title=tr('骑手造型','Rider studio');
  dialog.innerHTML=`
    <div class="studio-stage">
      <div class="studio-name"><h2 id="studio-title">${title}</h2></div>
      <div id="height-scale" hidden aria-hidden="true"><span id="height-readout"></span></div>
      <button id="studio-light" title="${tr('切换灯光','Change lighting')}"></button>
      <div id="studio-lens"><div>${views.map((v,i)=>'<button data-view="'+i+'">'+v+'</button>').join('')}</div>
      <small>${tr('拖动旋转 · 滚轮缩放','Drag to rotate · Scroll to zoom')}</small></div>
    </div>
    <section class="studio-panel">
      <div class="studio-panel-top"><h3 id="studio-cut"></h3>
        <button id="studio-random">${tr('随机穿搭','Shuffle')}</button>
      </div>
      <div class="studio-portraits"><button id="studio-personal">初始骑手 <small>QH-07</small></button>
        <button id="studio-scan">从照片制作</button>
        <input id="scan-image" hidden multiple type="file" accept="image/jpeg,image/png,image/webp">
      </div>
      <nav>${[0,4,1,2,3].map(i=>'<button data-section="'+i+'">'+sections[i]+'</button>').join('')}</nav>
      <div id="studio-controls"></div>
      <div class="studio-base">
        <div id="studio-slots"></div>
        <div class="studio-submit">
          <button id="studio-reset">${tr('初始造型','Reset')}</button>
          <button id="studio-cancel">${tr('取消','Cancel')}</button>
          <button id="studio-apply">应用造型 &nbsp; ↗</button>
        </div>
        <div id="studio-message" role="status"></div>
      </div>
    </section>`;
  const q=sel=>dialog.querySelector(sel);
  const stage=q('.studio-stage'), panel=q('#studio-controls');
  const scale=q('#height-scale'),readout=q('#height-readout');
  for(let cm=0;cm<=200;cm+=5){
    const tick=document.createElement('i');
    tick.style.bottom=cm/2+'%';
    if(cm>0&&cm%20===0)tick.textContent=cm;
    scale.append(tick);
  }
  const stagePosition=new T.Vector3();
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(29,1,.025,24);
  const key=new T.DirectionalLight(0xfff5ee,2.04), rim=new T.DirectionalLight(0xe7f3ff,1.85);
  key.position.set(2.7,2.15,-3.8); rim.position.set(-2.1,1.8,1.4);
  const fill=new T.HemisphereLight(0xe6efff,0xf2dcd0,1.38);
  const bounce=new T.DirectionalLight(0xe0edff,.38);
  bounce.position.set(-2,.6,-3);scene.add(bounce);
  key.castShadow=true;
  key.shadow.mapSize.set(1536,1536);
  Object.assign(key.shadow.camera,{left:-1.75,right:1.75,top:1.75,bottom:-1.75,near:.1,far:11});
  key.shadow.normalBias=.004;key.shadow.bias=-.00015;
  scene.add(fill,key,rim);
  const stageBackdrop=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{sky:{value:new T.Color()},edge:{value:new T.Color()}},
    depthTest:false,depthWrite:false,vertexShader:`
    varying vec2 pos;
    void main(){pos=uv;gl_Position=vec4(position.xy,1.,1.);}`,
    fragmentShader:`
    uniform vec3 sky,edge;
    varying vec2 pos;
    void main(){
      float falloff=length((pos-vec2(.45,.47))*vec2(1.08,.79));
      vec3 c=mix(sky,edge,smoothstep(.065,.66,falloff));
      c*=1.+.44*smoothstep(.69,1.,pos.y);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
  }));
  stageBackdrop.renderOrder=-100;stageBackdrop.frustumCulled=false;
  scene.add(stageBackdrop);
  const floor=new T.Mesh(new T.PlaneGeometry(20,20),new T.ShadowMaterial({color:0x101b23,opacity:.37}));
  floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;floor.position.y=-.004;
  scene.add(floor);
  const spot=new T.Mesh(new T.PlaneGeometry(1.43,1.32),new T.ShaderMaterial({
    transparent:true,depthWrite:false,vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 v;void main(){float f=1.-smoothstep(.0,.5,length(v-.5));gl_FragColor=vec4(.018,.027,.038,f*f*.57);}'
  }));
  spot.rotation.x=-Math.PI/2;scene.add(spot);
  let actor,bike,draft,section=0,view=0,light=0,pivot=.34,yaw=.34,zoom=1,drag=null,t=0;
  const fits=[tr('配送制服','Courier uniform'),...outfitNames.map(o=>english?o.en:o.zh)];
  const workDyes=[0x326966,0x1a75b8,0xff7028,0xffca20,0x983e3c,0x182331,0xbec9c3,0x473950];
  const stamp=tr(['纯色','横条纹','窗格','人字纹','细条纹','圆点','波纹','菱格'],
    ['Plain','Stripes','Plaid','Herringbone','Pinstripes','Dots','Wave','Argyle']);
  const hairStyles=tr(['自然短发','短碎发','偏分','卷发','短波波','后髻','棒球帽','齐耳短发'],
    ['Natural','Crop','Side part','Curls','Bob','Knot','Ball cap','Ear length']);
  const extras=tr(['无','圆框眼镜','方框眼镜','墨镜','耳机','耳饰'],['None','Round glasses','Square glasses','Sunglasses','Earpiece','Earrings']);
  const beard=tr(['无','浅胡茬','短髭','络腮胡'],['None','Stubble','Moustache','Full beard']);
  function lightRig() {
    const [name,center,edge,main,back,power]=[
      [tr('日光','Daylight'),0x88989e,0x1c272f,0xfff7ed,0xddeeff,2.06],
      [tr('黄昏','Sunset'),0xa77355,0x382936,0xffb879,0xee7667,3.15],
      [tr('冷光','Cool light'),0x526584,0x141c32,0xbcdeff,0x5cf2e5,2.27]
    ][light];
    q('#studio-light').textContent='☼  '+name;
    key.color.set(main);key.intensity=power;rim.color.set(back);
    stageBackdrop.material.uniforms.sky.value.set(center);
    stageBackdrop.material.uniforms.edge.value.set(edge);
  }
  function stepper(label,key,choices,offset=0) {
    return '<div class="studio-step"><span>'+label+'</span><button data-key="'+key+'" data-shift="-1" aria-label="'+label+' −">‹</button><b data-value="'+key+'">'+choices[draft[key]+offset]+'</b><button data-key="'+key+'" data-shift="1" aria-label="'+label+' +">›</button></div>';
  }
  function swatches(label,key,colors,indexed=false,custom=false) {
    const current=indexed?colors[draft[key]]:draft[key];
    return '<div class="studio-swatches"><div><span>'+label+'</span>'+
      (custom?'<label>'+hex(current).toUpperCase()+'<input type="color" aria-label="'+label+'" data-picker="'+key+'" value="'+hex(current)+'"></label>':'')+
      '</div><div class="studio-palette">'+colors.map((shade,i)=>
        '<button title="'+hex(shade)+'" aria-label="'+label+' '+(i+1)+'" aria-pressed="'+(current===shade)+'" style="--dye:'+hex(shade)+'" data-tint="'+key+'" data-color="'+(indexed?i:shade)+'"></button>').join('')+'</div></div>';
  }
  const choices={
    build:tr(['精瘦','标准','健壮','厚实','宽肩'],['Lean','Regular','Athletic','Full','Broad']),
    face:Array.from({length:24},(_,i)=>tr('面容 ','Face ')+count(i+1)+' / 24'),
    bottom:tr(['原版','窄脚裤','直筒牛仔','运动束脚','工装裤','阔腿裤'],
      ['Original','Slim','Straight denim','Track','Cargo','Wide leg']),
    pattern:stamp,hair:hairStyles,beard,accessory:extras,
  };
  if(personalLook){
    choices.face.push('初始骑手');
    hairStyles.push(tr('蓬松碎刘海','Tousled fringe'));
  }
  function adjustment(field,label,unit) {
    const {min,max}=bodyLimits[field];
    return `<label class="fit-range"><span>${label}</span><output>${draft[field]} ${unit}</output>
      <input type="range" data-body="${field}" min="${min}" max="${max}" step="1" value="${draft[field]}" data-unit="${unit}"></label>`;
  }
  function measure(){
    const m=actor?.measurements;
    const measurements=q('#body-stats');
    if(!measurements||!m)return;
    const rows=[['肩宽',m.shoulderCm],['胸围',m.chestCm],['腰围',m.waistCm]];
    measurements.innerHTML=rows.filter(([,v])=>Number.isFinite(v)).map(([label,value])=>
      `<div><small>${label}</small><strong>${Math.round(value)}<em> cm</em></strong></div>`).join('');
  }
  let bodyDirty=false;
  function refresh() {
    q('#studio-cut').textContent=section===4?'身材比例':section===0?fits[draft.style+1]:['','面部特征','五官微调','骑行装备','','照片面容'][section];
    q('#studio-scan').setAttribute('aria-pressed',String(section===5));
    q('#studio-apply').textContent='应用造型　↗';
    choices.face.length=guestFace;
    guest().scans.forEach((scan,n)=>{if(scan)choices.face[n+guestFace]=photo.labelFor(n);});
    q('#studio-random').hidden=section!==0;
    scale.hidden=section!==4||view!==0;
    for(const b of dialog.querySelectorAll('[data-section]'))b.setAttribute('aria-pressed',String(+b.dataset.section===section));
    for(const b of dialog.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(+b.dataset.view===view));
    const y=panel.scrollTop;
    if(section===0){
      const items=fits.map((name,i)=>'<button data-style="'+(i-1)+'" aria-pressed="'+(draft.style===i-1)+'">'+name+'</button>');
      panel.innerHTML='<div class="fit-presets"><button data-work="on" aria-pressed="'+(draft.style<0)+'">配送工装</button>'+
        (casualLook?'<button data-work="off" aria-pressed="'+(draft.style===casualLook.style)+'">针织便装</button>':'')+
        '<button id="all-outfits" aria-expanded="false">全部款式　⌄</button></div>'+
        '<div class="studio-grid" hidden>'+items.join('')+'</div>'+
        (draft.style<0?'':stepper(tr('面料图案','Pattern'),'pattern',stamp))+
        swatches(tr('上装','Top'),'shirt',draft.style<0?workDyes:dyes,false,true)+
        (draft.style<0?swatches('反光肩片','accent',workDyes,false,true):swatches(tr('滚边与印花','Details'),'accent',dyes,false,true)+
        stepper(tr('裤型','Trouser cut'),'bottom',choices.bottom))+
        swatches(tr('下装','Trousers'),'pants',draft.style<0?dyes.slice(0,8):dyes,false,true);
    }else if(section===5){
      panel.innerHTML=photo.render();
    }else if(section===4){
      panel.innerHTML=stepper('体态','build',choices.build)+adjustment('heightCm','身高','cm')+
        adjustment('weightKg','体重','kg')+
        '<section class="body-spec"><span>模型参考尺寸</span><div id="body-stats"></div></section>'+
        '<button id="body-reset">恢复初始体型</button>';
      measure();
    }else if(section===1){
      panel.innerHTML=stepper(tr('面部轮廓','Face'),'face',choices.face)+
        swatches(tr('肤色','Complexion'),'skin',complexions)+
        stepper(tr('发型','Haircut'),'hair',hairStyles)+
        swatches(tr('发色','Hair colour'),'hairTone',hairColors,true)+
        stepper(tr('胡须','Facial hair'),'beard',beard)+
        stepper(tr('面部配饰','Accessories'),'accessory',extras);
    }else if(section===2){
      const labels=tr(['下颌轮廓','脸颊饱满度','鼻翼宽度','唇形','鼻梁','颧骨与下巴'],
        ['Jawline','Cheek fullness','Nose width','Lip shape','Nose bridge','Chin & cheeks']);
      panel.innerHTML=stepper(tr('基础面容','Preset'),'face',choices.face)+sculptKeys.map((key,i)=>
        '<label class="studio-sculpt">'+labels[i]+'<input type="range" data-sculpt="'+key+'" min="-100" max="100" value="'+(draft[key]||0)+'"><output>'+(draft[key]||0)+'</output></label>'
      ).join('')+'<button id="studio-clear">'+tr('还原面部微调','Reset adjustments')+'</button>';
    }else {
      panel.innerHTML=stepper(tr('面部配饰','Accessories'),'accessory',extras)+
        swatches(tr('鞋履','Shoes'),'shoe',soles,false,true)+
        swatches(tr('头盔漆面','Helmet'),'helmet',helmets,true)+
        '<button id="studio-helmet" aria-pressed="'+(!draft.noHelmet)+'">'+
        (draft.noHelmet?'○　':'●　')+tr('步行时佩戴头盔','Wear helmet on foot')+'</button><p>'+
        tr('上车自动戴盔。切到骑行预览，检查车把和头盔搭配。','Riding always includes a helmet. Check it in Ride preview.')+'</p>';
    }
    panel.scrollTop=y;
    refreshSlots();
  }
  function refreshSlots() {
    q('#studio-slots').innerHTML='<span>'+tr('我的搭配','Saved looks')+'</span>'+
      store.slots.map((p,i)=>'<button data-load="'+i+'" '+(!p?'disabled':'')+'>'+
        (p?'<i style="background:'+hex(p.shirt)+'"></i>':'')+count(i+1)+'</button>'+
        '<button class="studio-pin" data-pin="'+i+'" title="'+tr('存至搭配 ','Save in slot ')+(i+1)+'" aria-label="'+tr('存至搭配 ','Save in slot ')+(i+1)+'">＋</button>').join('');
  }
  const message=text=>q('#studio-message').textContent=text;
  const photo=createPhotoStudio({dialog,read:()=>draft,message,
    preview(face,prior){
      if(prior)draft=sanitizeLook(prior);
      else {
        Object.assign(draft,{face,noHelmet:true,skin:personalLook.skin,beard:0,accessory:0});
        for(const key of sculptKeys)draft[key]=0;
      }
      pivot=.015;show(1,true);
    },
    template(){
      const base=createCharacter({role:'player',profile:personalLook});
      try{return scanTemplate(base);}finally{base.dispose();}
    }});
  function loadModel() {
    bodyDirty=false;
    if(view===3&&!bike){
      bike=createRider({parked:true});
      batchRider(bike.group);
      scene.add(bike.group);
    }
    if(bike){bike.setPilot(null);bike.group.visible=view===3;}
    actor?.dispose();
    actor=createCharacter({role:'player',profile:{...draft},seated:view===3});
    if(view===3)bike.setPilot(actor);
    else scene.add(actor.group);
  }
  function show(i,force=false) {
    const rebuild=force || !actor || (view===3)!==(i===3);
    view=i;
    zoom=1;
    if(rebuild)loadModel();
    refresh();
  }
  let salt=0;
  function change(key,value) {
    draft[key]=value;
    if(key==='hair'||key==='hairTone') {
      draft.noHelmet=true;
      if(view===3){view=1;zoom=1;}
    }
    if(['style','shirt','pants','accent','shoe','pattern','bottom'].includes(key)){
      if(key==='style')draft.pattern=[0,2,0,0,4,0,0,0,0,0,7,0,0,0][value+1];
      actor.wardrobe.setProfile(draft);
    } else loadModel();
    refresh();message('');
  }
  dialog.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button || button.disabled)return;
    if(photo.busy&&button.id!=='studio-cancel')return;
    if(section===5&&photo.step(button))return;
    const d=button.dataset;
    if(d.section!=null){
      section=+d.section;panel.scrollTop=0;
      if(section===1||section===2)pivot=.1;
      show(section===0||section===4?0:section===3?3:1,bodyDirty);return;
    }
    if(d.view!=null){show(+d.view);return;}
    if(d.work){
      const p=d.work==='on'?workLook:casualLook;
      const {style,shirt,pants,bottom,accent,pattern,shoe,helmet}=p;
      Object.assign(draft,{style,shirt,pants,bottom,accent,pattern,shoe,helmet});
      show(view,true);return;
    }
    if(d.style!=null){change('style',+d.style);return;}
    if(d.tint!=null){change(d.tint,+d.color);return;}
    if(d.key){
      const items=choices[d.key];
      let next=draft[d.key];
      do{next=(next+Number(d.shift)+items.length)%items.length;}while(!items[next]);
      change(d.key,next);
      return;
    }
    if(d.load!=null) {
      draft=sanitizeLook(store.slots[+d.load]);show(view,true);
      message(tr('已载入搭配 ','Loaded look ')+count(+d.load+1));return;
    }
    if(d.pin!=null){
      const stored=store.save(+d.pin,draft);
      refreshSlots();message(stored?tr('已保存至 ','Saved to ')+count(+d.pin+1):tr('仅本次可用','Available this session only'));return;
    }
    switch(button.id){
      case 'studio-scan':
        section=5;panel.scrollTop=0;pivot=.035;
        show(1,bodyDirty);message('');break;
      case 'all-outfits':{
        const grid=q('.studio-grid');
        grid.hidden=!grid.hidden;
        button.setAttribute('aria-expanded',String(!grid.hidden));
        break;
      }
      case 'body-reset':
        Object.assign(draft,{heightCm:defaultLook.heightCm,weightKg:defaultLook.weightKg,build:defaultLook.build});
        show(0,true);
        break;
      case 'studio-personal':
        if(!personalLook)return;
        draft={...personalLook,heightCm:draft.heightCm,weightKg:draft.weightKg,build:draft.build};
        section=1;panel.scrollTop=0;pivot=.08;
        show(1,true);
        message('预览中 · 选择「应用造型」保存');
        break;
      case 'studio-helmet':draft.noHelmet=!draft.noHelmet;show(1,true);break;
      case 'studio-clear':
        for(const key of sculptKeys)draft[key]=0;
        actor.sculpt(draft);refresh();break;
      case 'studio-light':light=(light+1)%3;lightRig();break;
      case 'studio-reset':draft={...workLook};show(view,true);message('');break;
      case 'studio-random':{
        const pick=personFor('closet'+Date.now()+'/'+(salt++),'tourist').profile;
        const {style,shirt,accent,pattern,pants,bottom,shoe}=pick;
        draft=sanitizeLook({...draft,style,shirt,accent,pattern,pants,bottom,shoe});show(view,true);
        message('');break;
      }
      case 'studio-cancel':close(false);break;
      case 'studio-apply':close(true);break;
    }
  });
  panel.addEventListener('change',event=>{
    const name=event.target.dataset.picker;
    if(name)change(name,parseInt(event.target.value.slice(1),16));
  });
  panel.addEventListener('input',event=>{
    const el=event.target;
    if(el.dataset.body){
      draft[el.dataset.body]=el.valueAsNumber;
      el.previousElementSibling.value=el.value+' '+el.dataset.unit;
      bodyDirty=true;message('');
      return;
    }
    const key=el.dataset.sculpt;
    if(!key)return;
    draft[key]=el.valueAsNumber;
    actor.sculpt(draft);
    el.nextElementSibling.value=String(draft[key]);
  });
  stage.addEventListener('pointerdown',e=>{
    if(e.target.closest('button'))return;
    stage.setPointerCapture(e.pointerId);drag={x:e.clientX,yaw:pivot};
  });
  stage.addEventListener('pointermove',e=>{
    if(drag)pivot=drag.yaw-(e.clientX-drag.x)*.012;
  });
  stage.addEventListener('lostpointercapture',()=>drag=null);
  stage.addEventListener('wheel',e=>{zoom=clamp(zoom*Math.exp(e.deltaY*.001),.7,1.53);e.preventDefault();},{passive:false});
  dialog.addEventListener('cancel',e=>{e.preventDefault();close(false);});
  dialog.addEventListener('keydown',e=>{
    if (e.key==='Escape') {
      e.preventDefault();e.stopPropagation();
      if(!e.repeat)close(false);
      return;
    }
    if(e.target.tagName!=='INPUT'&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){
      pivot+=(e.key==='ArrowLeft'?-1:1)*.17;e.preventDefault();
    }
  });
  function open() {
    if(dialog.open)return;
    dialog.removeAttribute('aria-busy');
    draft={...store.current};
    photo.open();
    section=0;light=0;yaw=pivot=.28;lightRig();message('');
    show(0,true);
    dialog.showModal();
    panel.scrollTop=0;
    q('#studio-apply').focus({preventScroll:true});
  }
  function close(commit) {
    if(!dialog.open)return;
    if(commit)apply(sanitizeLook(draft));
    if(bike)bike.setPilot(null);
    actor?.dispose();actor=null;
    const saved=photo.commit(commit);
    dialog.close();finish();
    if(!saved)saveWarning?.();
  }
  const focus=new T.Vector3(), viewport=new T.Vector4();
  function draw(dt) {
    if(bodyDirty){loadModel();measure();}
    t+=dt;
    yaw=T.MathUtils.damp(yaw,pivot,15,dt);
    const {left,bottom,width,height}=stage.getBoundingClientRect();
    if(width<=0||height<=0)return;
    const aspect=width/height;
    if(view===3)bike.update(0,0,t,{heave:0,lean:0});
    else actor.update(t,{motion:view===2?'walk':'idle',speed:view===2?1.48:0,floorAt:()=>0,portraitView:view===1});
    const portrait=view===1, riding=view===3;
    const stature=(draft.heightCm??175)*.01;
    const measureBody=section===4&&view===0;
    const radius=(portrait?1.19:riding?5.65:measureBody?5.56:5.34*Math.max(1,stature/1.84))*zoom*Math.max(1,(riding?1.14:portrait?.76:.55)/aspect);
    const a=yaw+(riding?.71:0);
    focus.set(0,riding?.932:measureBody?.90:stature*.445,0);
    if (portrait) {
      actor.group.getObjectByName('head').getWorldPosition(stagePosition);
      focus.copy(stagePosition);
      focus.y+=.012;
      focus.z-=.052;
    }
    camera.position.set(focus.x+Math.sin(a)*radius,focus.y+(portrait?.031:riding?.40:.12),focus.z-Math.cos(a)*radius);
    camera.fov=portrait?20:29;
    camera.aspect=aspect;camera.lookAt(focus);camera.updateProjectionMatrix();
    if(measureBody){
      camera.updateMatrixWorld();
      const top=stagePosition.set(0,2,0).project(camera).y;
      const base=stagePosition.set(0,0,0).project(camera).y;
      scale.style.height=((top-base)*50)+'%';
      scale.style.bottom=((1+base)*50)+'%';
      readout.style.bottom=(draft.heightCm/2)+'%';
      readout.textContent=draft.heightCm+' cm';
    }
    spot.scale.set(riding?1.25:1, riding?2.1:1,1);
    scene.environment=environment();
    scene.environmentIntensity=.5;
    renderer.getViewport(viewport);
    renderer.setViewport(left,innerHeight-bottom,width,height);
    renderer.setScissor(left,innerHeight-bottom,width,height);
    renderer.setScissorTest(true);
    try {renderer.render(scene,camera);}
    finally {renderer.setScissorTest(false);renderer.setViewport(viewport);}
  }
  return {open,draw,get active(){return dialog.open;},get draft(){return draft;},dispose(){
    actor?.dispose();
    key.shadow.dispose();
    for(const item of [floor,spot,stageBackdrop]){item.geometry.dispose();item.material.dispose();}
    dialog.remove();
  }};
}
