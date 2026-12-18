import {wordmark} from './wordmark.js';

const $=id=>document.getElementById(id);
const icon=path=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+path+'</svg>';
const guide=[
  ['移动','W A S D'],['刹车 / 加速','空格 / Shift'],['上下车 / 巡航','G / R'],
  ['骑手手机 / 地图','P / M'],['交接 / 切单','E / Q'],['进门和电梯 / 回街','B / T'],
  ['街坊手账 / 互动','J / H'],['交谈 / 造型','F / I'],['播放 / 下一首','K / L'],
  ['切换视角 / 界面','V / U'],['昼夜 / 雨天','N / Y'],['汽车 / 骑手车','X / Z'],
  ['出拳 / 格挡','左键 / 右键'],['快捷操作 / 暂停','Tab / Esc'],
];
function menu(root) {
  const buttons=[...root.children];
  function select(button) {
    for(const b of buttons)b.classList.toggle('chosen',b===button);
  }
  select(buttons[0]);
  for(const button of buttons) {
    button.addEventListener('pointerenter',()=>{if(!button.disabled)select(button);});
    button.addEventListener('focus',()=>select(button));
  }
  return {
    reset(){select(buttons[0]);buttons[0].focus({preventScroll:true});},
    key(event) {
      if(event.metaKey||event.altKey||event.ctrlKey)return false;
      const key=event.key.toLowerCase();
      const items=buttons.filter(b=>!b.disabled);
      const current=root.querySelector('.chosen');
      if(key==='enter'&&!event.repeat&&current&&
        (root.contains(event.target)||event.target===document.body||!event.target.getClientRects?.().length)){
        event.preventDefault();current.click();return true;
      }
      if(!['arrowup','arrowdown','w','s'].includes(key))return false;
      const dir=['w','arrowup'].includes(key)?-1:1;
      event.preventDefault();items[(items.indexOf(current)+dir+items.length)%items.length]?.focus();return true;
    }
  };
}

// Only the most relevant prompt occupies the street. All shortcuts are
// always active. Clicking the dots reveals the other nearby interactions.
export function createShell({mode,resume,pause,ready,phone,map}){
  const body=document.body;
  $('game-title').innerHTML=wordmark;
  $('start-options').innerHTML=icon('<circle cx="12" cy="12" r="3"/><path d="m10 2-.6 2.5-2.2 1.3L4.7 5 2.5 9l1.9 1.8v2.4L2.5 15l2.2 4 2.5-.8 2.2 1.3L10 22h4l.6-2.5 2.2-1.3 2.5.8 2.2-4-1.9-1.8v-2.4L21.5 9l-2.2-4-2.5.8-2.2-1.3L14 2Z"/>');
  const startMenu=menu(document.querySelector('.start-actions')), pauseMenu=menu($('pause-menu'));
  const panel=document.querySelector('.mission-panel');
  let area,items,more,expanded=false,signature='',bare=false,fromRide=false;
  const settings=$('options'),district=$('district-select'),quick=$('quick');
  document.querySelector('.keys-list').innerHTML=guide.map(([label,key])=>'<div><span>'+label+'</span><b>'+key+'</b></div>').join('');
  const open=dialog=>{dialog.showModal();dialog.querySelector('button[aria-pressed="true"],.controls-group button,.top-actions button')?.focus({preventScroll:true});};
  $('district-picker').onclick=()=>open(district);
  for(const b of document.querySelectorAll('[data-open-settings]'))b.onclick=()=>open(settings);
  for(const b of document.querySelectorAll('.folio-close'))b.onclick=()=>b.closest('dialog').close();
  for(const d of [settings,district,quick])d.addEventListener('click',e=>{
    if(e.target!==d)return;
    const r=d.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();
  });
  function applyDisplay() {
    body.classList.toggle('no-hud',bare);
    $('hud-style').querySelector('b').textContent=bare?'沉浸':'简洁';
    $('hud-style').setAttribute('aria-pressed',String(bare));
  }
  function toggle(){
    bare=!bare;applyDisplay();
    try{localStorage.setItem('courier.hud',bare?'immersive':'normal');}catch{}
  }
  try{bare=localStorage.getItem('courier.hud')==='immersive';}catch{}
  applyDisplay();$('hud-style').onclick=toggle;
  function showQuick(instant){
    fromRide=instant;
    if(instant)pause();
    $('story-list').disabled=$('studio-pause').disabled;
    open(quick);
  }
  $('open-quick').onclick=()=>showQuick(false);
  quick.addEventListener('close',()=>{
    if(fromRide&&mode()==='paused')resume();
    fromRide=false;
  });
  quick.addEventListener('click',e=>{
    if(!e.target.closest('.top-actions button:enabled'))return;
    fromRide=false;quick.close();resume();
  },true);
  $('quick-map').onclick=map;
  $('quick-phone').onclick=phone;

  function expand(on){
    expanded=on;
    area.classList.toggle('unfold',on);
    more.setAttribute('aria-expanded',String(on));
  }
  function connect(group){
    area=group;items=[...group.children];
    more=document.createElement('button');more.id='more-nearby';
    more.setAttribute('aria-label','其他互动');more.title='其他互动';
    more.innerHTML=icon('<path d="M5 12h.1m6.9 0h.1m6.9 0h.1" stroke-width="3.5"/>');
    more.hidden=true;more.onclick=()=>expand(!expanded);group.append(more);
    document.addEventListener('pointerdown',e=>{if(expanded&&!area.contains(e.target))expand(false);});
    group.addEventListener('click',e=>{if(!more.contains(e.target))expand(false);});
  }
  function key(e){
    if(document.querySelector('dialog[open]'))return true;
    if(!ready())return false;
    if(mode()==='intro')return startMenu.key(e);
    if(mode()==='paused')return pauseMenu.key(e);
    if(e.metaKey||e.ctrlKey||e.altKey)return false;
    if(e.key==='Escape'&&expanded){e.preventDefault();expand(false);return true;}
    if(e.key==='Tab'||e.key.toLowerCase()==='u'){
      e.preventDefault();if(!e.repeat)e.key==='Tab'?showQuick(true):toggle();return true;
    }
    return false;
  }
  function paint({state,place,current,story,room,blocked}){
    body.dataset.phase=state.mode;
    panel.hidden=!place||room||blocked;
    const hint=story?$('mission-route').textContent:'';
    $('mission-tip').textContent=story&&!room&&!hint.startsWith('H')&&!state.cruise?hint:
      current?.status==='waiting'&&!story?'等候出餐':current&&current.status!=='delivering'&&!story?'取餐码　'+current.pickupCode:'';
    $('world-status').hidden=room||!['red','amber'].includes(state.signal?.phase);
    $('cruise-button').disabled=!place||blocked||body.classList.contains('in-car');
    $('mount-button').disabled=room||blocked;
    $('quick-phone').disabled=$('quick-map').disabled=blocked;
    const auto=state.cruise||Math.abs(state.speed)>3.2;
    body.classList.toggle('moving',auto);
    if(!items)return;
    const visible=items.filter(n=>!n.hidden);
    const priority=story?['story-action','door-button','interaction','talk-prompt','use-car','use-bike']:
      ['interaction','story-action','door-button','talk-prompt','use-car','use-bike'];
    const score=n=>{const i=priority.indexOf(n.id);return i<0?6:i;};
    visible.sort((a,b)=>score(a)-score(b));
    const updated=visible.map(n=>n.id).join('|');
    if(signature!==updated||auto&&expanded){signature=updated;expand(false);}
    for(const n of items)n.classList.toggle('secondary',n!==visible[0]);
    more.hidden=visible.length<=1;
  }
  return {connect,key,paint,paused:pauseMenu.reset,get immersive(){return bare;}};
}
