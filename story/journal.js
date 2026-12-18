import {createCampaign} from './campaign.js';
import {goals,main,side,lines,speakerNames} from './script.js';
import {airwaves} from './airwaves.js';

const $=id=>document.getElementById(id);
const clock=n=>Math.floor(Math.ceil(n)/60)+':'+String(Math.ceil(n)%60).padStart(2,'0');
const hints={
  travel:['沿路线前往，骑车可按 R 巡航','Follow the route • R for scooter assist'],
  busy:['结束当前互动后再继续','Finish the current interaction'],
  outside:['按 T 回到街上','T • Return to the street'],
  lobby:['按 W 直走到电梯前','W • Walk straight to the lift'],
  lift:['按 B 乘电梯上楼','B • Ride the lift up'],
  visit:['沿走廊直走，靠近屋里的小花','Walk straight in to reach Hua'],
  enter:['按 B 进楼，直走到电梯前','B • Enter and walk to the lift'],
  stop:['在门前停稳','Stop at the entrance'],
  foot:['按 G 下车步行','G • Dismount'],
  ride:['骑上电动车测量信号','Test from your scooter'],
  car:['按 X 下车','X • Leave the car'],
  night:['按 N 等到入夜','N • Wait for night'],
  day:['按 N 回到白天','N • Wait for daylight'],
  aim:['拖动视角，让招牌或楼门入镜','Drag to frame the storefront or entrance'],
  rain:['按 Y 等一场雨','Y • Wait for rain'],
};
const descriptions={
  tape:['循着一段求助录音，找到失主','Find the owner of a lost tape'],
  voice:['去小花家，决定这盘磁带的命运','Ask Hua which sounds to keep'],
  signal:['调频，在夜色中骑车测试两处信号','Tune the radio and test two signals by night'],
  air:['决定社区电台首播的第一分钟','Choose the opening voice of the first show'],
  aid:['取药后开始计时，亲手送到楼上','A timed run upstairs after pickup'],
  cat:['步行靠近，保持安静，等猫咪放松','Approach on foot and stay still'],
  album:['亲自拍下三处街景，留在手账里','Save three street photos to your journal'],
  rain:['在雨天，给值班的门卫捎把伞','Take a spare umbrella to a guard in the rain'],
};
const symbols={aid:'✚',cat:'♧',album:'▣',rain:'☂'};
const ending={kin:['留盏灯','Leave a light on'],crew:['夜班来电','The riders call in'],both:['两个人的晚安','Two voices, one night']};

export function createJournal({english,places,city,voices,travelSeconds,context,notify,sync,freeze,photo,log,respond,chime,start,broadcast}) {
  const t=(cn,en)=>english?en:cn;
  const local=pair=>pair[english?1:0];
  const title=id=>local(goals[id].title);
  const head=t('末班频率','Last Frequency');
  const campaign=createCampaign({city,store:()=>localStorage,travelSeconds});
  const dialog=document.createElement('dialog');
  dialog.id='story-window';
  dialog.setAttribute('aria-label',head);
  document.body.append(dialog);
  let view,waiting=null,frequency=95.5,nearby=null,visitLine=null;
  for(const show of campaign.data.programs)broadcast(show);
  const id=()=>campaign.data.tracked;
  const point=()=>places[campaign.stage()?.site]??null;
  // Invitations are local to their actual door. Never take over the map,
  // a customer's order, or the player's waypoints without accepting one.
  function invitation() {
    if(id())return null;
    const c=context(null);
    if(c.blocked||c.room||c.car||c.cruise||c.navigating||Math.abs(c.speed)>3)return null;
    for(const k of [...main,'aid','cat','rain','album']){
      const step=campaign.stage(k);
      if(!step||step.rain&&!(c.rain>.12))continue;
      const p=places[step.site];
      if(Math.hypot(c.x-p.x,c.z-p.z)<=6.9&&context(p).clear)return k;
    }
    return null;
  }
  const current=()=>context(point());
  const status=()=>campaign.status(current());
  const speaker=key=>local(speakerNames[lines[key][0]]);
  const caption=key=>lines[key][english?2:1];
  const chapter=key=>main.includes(key)?t('主线 ','Chapter ')+String(main.indexOf(key)+1).padStart(2,'0'):t('街坊委托','Side story');
  const verb=()=>local(campaign.stage().verb);
  function hint(reason) {
    return reason==='ready'?'H · '+verb():hints[reason]?local(hints[reason]):'';
  }
  function show(page,html) {
    view=page;
    visitLine=null;
    dialog.removeAttribute('data-visit');
    if(!dialog.open)freeze(true);
    dialog.dataset.page=page;
    dialog.innerHTML=html+`<button class="sf-close" data-close aria-label="${t('关闭','Close')}">×</button>`;
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
    const primary=dialog.querySelector('[data-tuner],[data-answer],[data-continue],[data-track]');
    (primary??dialog.querySelector('button'))?.focus({preventScroll:true});
  }
  function close() {
    if(!dialog.open)return;
    dialog.close();
    if(view==='board')voices.stopStory();
    freeze(false);
  }
  function banner(label,subtitle) {
    return `<header class="sf-banner"><div aria-hidden="true">${airwaves}</div><small>FM 97.3　/　${label}</small><h2>${head}</h2><p>${subtitle}</p></header>`;
  }
  function board() {
    waiting=null;
    const d=campaign.data;
    const cleared=d.done.filter(k=>main.includes(k)).length;
    const list=(ids,label)=>`<section><h3>${label} <small>${ids.filter(k=>d.done.includes(k)).length} / 4</small></h3>${ids.map(k=>{
      const done=d.done.includes(k),locked=!done&&!campaign.available(k);
      const flag=done?'✓':locked?'·':id()===k?'◎':symbols[k]??'0'+(main.indexOf(k)+1);
      const brief=done?endText(k):d.steps[k]?places[campaign.stage(k).site].name+' · '+local(campaign.stage(k).verb):local(descriptions[k]);
      const attrs=done?'data-history="'+k+'"':locked?'disabled':'data-track="'+k+'"';
      const action=done?t('回听','Play'):id()===k?t('继续','Resume'):locked?'':d.steps[k]?t('追踪','Track'):t('接取','Start');
      return `<button class="sf-row ${id()===k?'chosen':''} ${done?'filed':''}" ${attrs}>
      <i>${flag}</i><span><strong>${title(k)}</strong><small>${brief}</small></span><b>${action} ${locked?'':done?'▷':'↗'}</b></button>`;
    }).join('')}</section>`;
    const subtitle=cleared===4?t('已播出 · ','On air · ')+local(ending[d.answers.air]??ending.kin):
      t('收摊后，一盘没人认领的磁带，串起了整条街。','One forgotten tape connects an entire street.');
    show('board',banner(t('街坊手账','Journal'),subtitle)+
      `<div class="sf-grid">${list(main,t('主线故事','The broadcast'))}${list(side,t('街坊委托','Neighbors'))}</div>
       <footer>${d.aidLeft!==null?'<b>'+t('药袋 · ','Medicine · ')+(d.aidLeft?clock(d.aidLeft):t('楼下接应','At the gate'))+'</b>':''}
       <span>${!campaign.persistent?t('仅本次有效','Session only'):t('本街区自动保存','Autosaved by district')}　·　${t('阅读时暂停','Paused while reading')}</span>
       ${d.photos.length?`<button data-roll>${t('相册','Photos')} ${d.photos.length}/3</button>`:''}
       ${id()?`<button data-untrack>${t('收起路线','Untrack')}</button>`:''}
       ${d.done.length?`<button data-reset>${t('重玩','Restart')}</button>`:''}
       <button data-close>${t('回到街上','Back')}　J</button></footer>`);
  }
  function endText(k) {
    const a=campaign.data.answers;
    if(k==='air')return local(ending[a.air]??ending.kin);
    if(k==='aid')return a.aid==='thanks'?t('亲手交药 · 解锁共同主持','Delivered · Co-host unlocked'):t('已交给接应人','Passed to the guard');
    if(k==='tape')return a.tape==='gate'?t('先核实了门牌','Checked the address'):t('循着封口机的声音','Followed the sound');
    if(k==='voice')return a.voice==='cut'?t('保留了街声','Kept the street sounds'):t('录下了新的街声','Recorded new sounds');
    return t('已完成','Complete');
  }
  function track(k) {
    if(!campaign.track(k))return;
    waiting=nearby=null;close();sync();
    if(!k)return;
    const key=goals[k].intro;
    if(!campaign.data.steps[k]) {
      voices.story(key);
      log(speaker(key),caption(key));
      notify(speaker(key)+' · '+title(k),caption(key),7);
    }else notify(title(k),hint(status()),4);
  }
  function dialogue(k,key,controls,details='',visit=false) {
    const quote=key?`<div class="sf-quote"><button data-play="${key}" aria-label="${t('重听','Replay')}">▷</button>
      <span><strong>${speaker(key)}</strong><p>${caption(key)}</p></span></div>`:'';
    show('talk',`<div class="sf-talk"><small>FM 97.3　 /　${chapter(k)}</small><h2>${title(k)}</h2>
      ${quote}${details}<div class="sf-controls">${controls}</div></div>`);
    if(visit){
      visitLine=key;
      dialog.setAttribute('data-visit','');
    }
    if(key)voices.story(key);
  }
  function radioButton() {
    return `<button data-radio>▷ ${t('收听整期','Full show')} · FM 97.3</button>`;
  }
  function history(k) {
    const a=campaign.data.answers;
    const key=({tape:a.tape,voice:a.voice==='erase'?'street':a.voice,aid:a.aid,air:a.air})[k]??goals[k].steps.at(-1).line;
    dialogue(k,key,(k==='air'?radioButton():'')+`<button data-board>${t('回手账','Journal')}</button>`,
      `<p class="sf-after">${endText(k)}</p>`+(k==='album'?pictures():''));
  }
  function pictures() {
    const roll=campaign.data.photos;
    const selected=`<img class="sf-shot" src="${roll.at(-1)}" alt="${title('album')}">`;
    if(roll.length===1)return selected;
    return selected+'<div class="sf-roll">'+roll.map((src,i)=>`<button data-image="${i}"><img alt="${i+1}" src="${src}"></button>`).join('')+'</div>';
  }
  function finish(proof) {
    const c=current();
    const result=campaign.advance(c,proof);
    if(!result)return;
    waiting=null;
    const {id:k,line,finished,pay}=result;
    if(c.room)respond();
    sync();
    const d=campaign.data;
    let after=finished?(pay?'+ ¥'+pay+'　·　':'')+endText(k):
      t('下一步　','Next　')+point().name+'　·　'+verb();
    if(k==='aid'&&!finished)after+='　'+clock(d.aidLeft);
    if(k==='signal'&&d.relayLeft)after+=t('　限时奖励 +¥8　','　Bonus +¥8　')+clock(d.relayLeft);
    const next=main[main.indexOf(k)+1];
    let controls=`<button data-continue>${t('继续','Continue')} ↗</button>`;
    if(k==='air'){
      broadcast(d.answers.air);
      after+=t('　·　已加入潮汐音乐','　·　Added to Tide Music');
      controls+=radioButton();
    }
    if(finished&&main.includes(k)&&next)controls+=`<button data-track="${next}">${t('下一章','Next')} · ${title(next)}</button>`;
    if(finished&&k==='tape'&&!d.done.includes('aid')&&!d.steps.aid) {
      log(speaker('aid'),caption('aid'));
      controls+=`<button data-track="aid">✚ ${t('先帮小花取药','Help Hua first')}</button>`;
    }
    if(finished)controls+=`<button data-board>${t('手账','Journal')}</button>`;
    const details=`<p class="sf-after">${after}</p>`+(k==='album'?pictures():'')+
      (k==='air'?`<div class="sf-sunset">${airwaves}</div>`:'');
    log(title(k),after,pay);
    chime(finished?[523,659,784]:[440,660]);
    dialogue(k,k==='cat'&&!finished?'purr':line,controls,details,!!c.room);
  }
  function act() {
    if(!id()) {
      const k=invitation();
      if(!k)return board();
      if(campaign.data.steps[k])return track(k);
      return dialogue(k,goals[k].intro,
        `<button data-track="${k}">${t('接下委托','Start story')}　↗</button><button data-close>${t('稍后再说','Maybe later')}</button>`,
        `<p class="sf-after">${local(descriptions[k])}</p>`);
    }
    if(waiting)return;
    const stage=campaign.stage(),reason=status();
    if(reason!=='ready')return notify(title(id()),hint(reason),3);
    if(stage.choices) {
      const options=campaign.choices();
      const locked=id()==='air'&&options.length===2;
      return dialogue(id(),stage.line,options.map(([key,...label],i)=>`<button data-answer="${key}">${i+1}　${local(label)}</button>`).join(''),
        locked?`<p class="sf-after">${t('亲手把药交给小花，可邀请她共同主持。','Deliver the medicine in person to unlock co-hosting.')}</p>`:'',!!stage.flat);
    }
    if(stage.tune) {
      dialogue(id(),stage.line,`<button disabled data-lock>${t('锁定电台','Lock signal')}</button>`,
        `<div class="sf-tuner"><output></output><input data-tuner type="range" min="930" max="1020" value="${Math.round(10*frequency)}" aria-label="FM">
        <div><span>93.0</span><meter max="20"></meter><span>102.0</span></div></div>`);
      tune();return;
    }
    if(stage.hold||stage.record) {
      const c=current();
      waiting={x:c.x,z:c.z,still:0};
      if(stage.hold)voices.story(stage.line);
      notify(title(id()),t('别动，保持安静三秒。','Stay still for three seconds.'),3);return;
    }
    if(stage.photo) {
      const src=photo();
      if(!src)return notify(title(id()),t('相机未就绪，请重试','Camera unavailable, try again'),2);
      return finish({photo:src});
    }
    finish();
  }
  function tune() {
    frequency=Number(dialog.querySelector('[data-tuner]').value)/10;
    const match=frequency===97.3;
    dialog.querySelector('output').textContent=frequency.toFixed(1)+' MHz';
    dialog.querySelector('meter').value=Math.max(0,20-Math.round(Math.abs(97.3-frequency)*10));
    dialog.querySelector('[data-lock]').disabled=!match;
    voices.tune?.(frequency);
  }
  function tick(dt) {
    const d=campaign.data,urgent=d.aidLeft>0;
    if(campaign.tick(dt)&&urgent&&d.aidLeft===0) {
      log(speaker('backup'),caption('backup'));
      notify(title('aid'),caption('backup'),6);
    }
    if(!waiting)return;
    const c=current();
    if(campaign.status(c)!=='ready'||Math.hypot(waiting.x-c.x,waiting.z-c.z)>.16||Math.abs(c.speed)>.3){
      waiting=null;
      notify(head,t('动静太大，停下按 H 重试。','Too much movement. Stop and press H again.'),3);
    }else if((waiting.still+=dt)>=3)finish({still:waiting.still});
  }
  function paint(active) {
    const k=id(),d=campaign.data;
    document.body.classList.toggle('story-observe',!!waiting&&active);
    nearby=active?invitation():null;
    const button=$('story-action'),timer=$('story-clock');
    timer.hidden=!active||(d.aidLeft===null&&d.relayLeft===null);
    if(!timer.hidden)timer.textContent=(d.aidLeft!==null?'✚ '+title('aid')+' '+(d.aidLeft?clock(d.aidLeft):t('楼下接应','At gate')):'')+
      (d.relayLeft>0?'　+¥8 '+clock(d.relayLeft):'');
    if(d.aidLeft===null&&!d.relayLeft)timer.hidden=true;
    button.hidden=true;
    if(nearby){
      button.hidden=false;
      button.textContent='H · '+title(nearby);
    }
    if(!k)return;
    const reason=status(),step=campaign.stage(),index=(d.steps[k]??0)+1;
    const instruction=hint(reason);
    $('mission-title').textContent=title(k);
    $('mission-chapter').textContent=chapter(k)+'　/　'+index+' · '+goals[k].steps.length;
    $('mission-symbol').textContent=symbols[k]??'◎';
    $('mission-phase').textContent=verb();
    $('mission-place').textContent=point().name;
    $('mission-route').textContent=instruction;
    $('mission-pay').textContent=d.paid.includes(k)?'':'¥'+(step.line==='backup'?12:goals[k].pay);
    $('mission-note').textContent=local(descriptions[k]);
    if(current().room)$('room-tip').textContent=instruction;
    if(active&&reason==='ready') {
      button.hidden=false;
      button.textContent=waiting?(step.record?t('正在采音，请保持安静','Recording · Stay still'):t('安抚橘子，请保持安静','Calming Marmalade · Stay still'))+'　'+Math.floor(100*waiting.still/3)+'%':instruction;
    }
  }
  function keypress(event) {
    const key=event.key.toLowerCase();
    if(!dialog.open)return false;
    const dial=dialog.querySelector('[data-tuner]');
    if(dial&&(key==='arrowleft'||key==='arrowright')) {
      event.preventDefault();
      if(key==='arrowleft')dial.stepDown();else dial.stepUp();
      tune();
      return true;
    }
    if(dial&&key==='enter'&&event.target===dial){
      event.preventDefault();
      dialog.querySelector('[data-lock]').click();
      return true;
    }
    if(key==='j'||key==='escape'||key==='h'||/^[1-3]$/.test(key)) {
      event.preventDefault();
      if(!event.repeat) {
        if(key==='j'||key==='escape')close();
        if(key==='h')dialog.querySelector('[data-continue]')?.click();
        if(/^[1-3]$/.test(key))dialog.querySelectorAll('[data-answer]')[Number(key)-1]?.click();
      }
    }
    return true;
  }
  dialog.addEventListener('input',e=>{if(e.target.matches('[data-tuner]'))tune();});
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  dialog.addEventListener('click',e=>{
    const b=e.target.closest('button');
    if(!b)return;
    const a=b.dataset;
    if(a.track)track(a.track);
    else if(a.history)history(a.history);
    else if(a.answer)finish({answer:a.answer});
    else if(a.play)voices.story(a.play);
    else if('image' in a)dialog.querySelector('.sf-shot').src=campaign.data.photos[Number(a.image)];
    else if('roll' in a)dialogue('album',null,`<button data-board>${t('回手账','Journal')}</button>`,pictures());
    else if('radio' in a){voices.stopStory();close();broadcast(campaign.data.answers.air,true);}
    else if('lock' in a)finish({frequency});
    else if('board' in a)board();
    else if('untrack' in a)track(null);
    else if('reset' in a)show('talk',`<div class="sf-talk"><h2>${t('重玩这个街区？','Restart this district?')}</h2><p>${t('清除这里的故事进度与相册，已领过的报酬不会重复发放。','Erase this district’s story and photos. Paid rewards cannot be earned twice.')}</p><div class="sf-controls"><button data-board>${t('取消','Cancel')}</button><button data-erase>${t('清除并重玩','Erase and restart')}</button></div></div>`);
    else if('erase' in a){campaign.restart();sync();board();}
    else close();
  });
  function button(parent,tag,text,run) {
    const b=document.createElement('button');
    b.id=tag;b.innerHTML=text;
    b.addEventListener('click',run);
    parent.append(b);return b;
  }
  $('story-start').addEventListener('click',start);
  $('story-start').disabled=false;
  button(document.querySelector('.top-actions'),'story-list',t('手账','Stories')+' <kbd>J</kbd>',board);
  button($('hud'),'story-action','',act);
  button($('hud'),'story-clock','',board);
  button(document.querySelector('.os-dock'),'story-phone',`<span class="os-tile"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="2" y="7" width="20" height="14" rx="3"/><path d="M5 7L19 2M5 11h14m-9-2v4m2 3h6m-6 2h6"/><circle cx="7" cy="16" r="2.2"/></svg></span><span>${t('手账','Stories')}</span>`,board).className='os-app-icon';
  function stats() {
    const d=campaign.data;
    return {id:id(),open:dialog.open,step:d.steps[id()]??0,ready:status()==='ready',reason:status(),
      remaining:d.aidLeft,done:[...d.done],answers:{...d.answers},photos:d.photos.length,frequency};
  }
  return {board,act,point,keypress,paint,tick,stats,save:campaign.save,
    reset(){waiting=nearby=null;close();},
    untrack(){if(id()){campaign.track(null);waiting=null;}},
    get hasMedicine(){return campaign.data.steps.aid===1;},
    get hasUmbrella(){return campaign.data.steps.rain===1;},
    get quietSeconds(){return waiting?.still??0;},
    get visitLine(){return dialog.open?visitLine:null;},
    get open(){return dialog.open;},get stage(){return campaign.stage(id()??nearby)?.prop;},
    get scenePoint(){return point()??places[campaign.stage(nearby)?.site];},get frequency(){return frequency;}};
}
