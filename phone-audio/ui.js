import covers from './covers.json' with { type:'json' };
import { createMusicPlayer } from './player.js';
import { artworkURL } from './audius.js';
import { mountCatalog } from './catalog.js';
import { airwaves } from '../story/airwaves.js';
const radioCover='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(
  airwaves.replace('0 0 410 135','224 0 135 135').replace('width="100%" height="100%"','width="512" height="512"'));

const shapes = {
  home:'<path d="M3 10 12 3l9 7v10H3zM9 20v-7h6v7"/>',
  close:'<path d="m6 6 12 12m0-12L6 18"/>',
  note:'<path fill="currentColor" stroke="none" d="M9 5 21 2v14a3.5 3.5 0 1 1-2-3.2V7L11 9v10a3.6 3.6 0 1 1-2-3.2z"/>',
  offers:'<path d="m3 11 9-7 9 7M5 10v10h14V10m-9 4h4m-2-3v6"/>',
  orders:'<path d="M5 8h14l2 13H3L5 8Zm4 2V6a3 3 0 0 1 6 0v4"/>',
  inbox:'<path fill="currentColor" stroke="none" d="M12 3c5.6 0 10.1 3.9 10.1 8.6S17.6 20 12 20c-1.1 0-2.4-.2-3.4-.4L3 22l1.2-5.1a8.1 8.1 0 0 1-2.3-5.3C1.9 6.9 6.4 3 12 3z"/><path stroke="#37a477" stroke-width="2.45" d="M7.8 11.5h.1m4 0h.1m4 0h.1"/>',
  map:'<path d="M4 11.4 21 3l-8 17.6-1.8-7.7Z" fill="currentColor"/>',
  previous:'<path fill="currentColor" d="M18 4 7 12l11 8zM5 4h1v16H5z"/>',
  next:'<path fill="currentColor" d="m6 4 11 8-11 8zM19 4h-1v16h1z"/>',
  play:'<path fill="currentColor" d="m7 4 12 8-12 8z"/>',
  pause:'<path fill="currentColor" d="M6 4h4v16H6zM15 4h4v16h-4z"/>',
  import:'<path d="M4 15v5h16v-5M8 8l4-4 4 4m-4-4v11"/>',
  search:'<circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  check:'<path d="m4 13 5 5L20 6"/>',
  back:'<path d="m15 5-7 7 7 7"/>',
  volume:'<path d="M3 9h4l5-5v16l-5-5H3zM16 8q3.5 4 0 8m2.7-11q6 7 0 14"/>',
  time:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  arrow:'<path d="m9 6 6 6-6 6"/>',
  remove:'<path d="M3 6h18M8 6V3h8v3M6 7l1 14h10l1-14m-8 4v6m4-6v6"/>',
  sun:'<circle cx="12" cy="12" r="4.8" fill="#ffe59d"/><path d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  cloud:'<path d="M7 15H5a4 4 0 1 1 1-8 6 6 0 0 1 12 1 3.6 3.6 0 0 1 0 7h-1m-8 3-1 3m5-4-1 3m5-2-1 3"/>',
};
const icon = name=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+shapes[name]+'</svg>';
const format=seconds=>Number.isFinite(seconds)&&seconds>0?
  Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0'):'0:00';
const write=(node,value)=>{if(node.textContent!==String(value))node.textContent=value;};

export function createPhoneApps({overlay,english,navigate}) {
  const t=(cn,en)=>english?en:cn;
  const screen=overlay.querySelector('.phone-screen');
  const q=selector=>screen.querySelector(selector);
  const home=t('主屏幕','Home');
  const music=t('潮汐音乐','Tide Music');
  const close=t('收起手机','Put phone away');
  const glyph=(button,label)=>'<button type="button" data-player="'+button+'" aria-label="'+label+'">'+icon(button)+'</button>';
  const control=(button,label)=>'<button type="button" class="os-app-icon" data-app="'+button+'" aria-label="'+label+'">'+
    '<span class="os-tile">'+icon(({map:'map',music:'note',messages:'inbox',dispatch:'orders'})[button])+
    '<b hidden></b></span><span>'+label+'</span></button>';
  const top=(label)=>'<header class="os-bar"><button type="button" class="phone-home-button" data-app="home" aria-label="'+home+'">'+icon('home')+
    '<span>'+home+'</span></button><strong>'+label+'</strong><button type="button" data-action="close" aria-label="'+close+'">'+icon('close')+'</button></header>';
  const marker=q('.phone-home-indicator');
  // Keep the navigation and courier panels mounted to preserve unfinished
  // orders, map selection and scroll position when switching applications.
  marker.insertAdjacentHTML('beforebegin',
    '<section class="os-page os-home" hidden aria-label="'+home+'">'+
      '<button type="button" class="os-hide" data-action="close" aria-label="'+close+'">'+icon('close')+'</button>'+
      '<div class="os-day"><strong></strong><div><span></span><small></small></div></div>'+
      '<div class="os-widgets">'+
        '<button type="button" class="os-trip" data-app="deliveries"><span class="os-trip-mark">'+icon('orders')+'</span>'+
        '<span><b></b><small></small></span>'+icon('arrow')+'</button>'+
        '<div class="os-quick-music"><button type="button" data-app="music"><img alt=""><span><b></b><small></small></span></button>'+
          glyph('play',t('播放','Play'))+glyph('next',t('下一首','Next track'))+'</div>'+
      '</div>'+
      '<div class="os-dock">'+control('dispatch',t('青禾快送','Dispatch'))+control('map',t('地图','Map'))+
        control('messages',t('消息','Inbox'))+control('music',music)+'</div>'+
    '</section>'+
    '<section class="os-page os-music" hidden aria-label="'+music+'">'+top(music)+
      '<div class="music-scroll">'+
        '<div class="music-cover"><img alt=""><span class="music-chip">TIDE&nbsp;&nbsp; / &nbsp;&nbsp;01</span></div>'+
        '<div class="music-info"><h2></h2><p></p>'+
          '<div class="music-credit" hidden><span></span><a target="_blank" rel="noopener noreferrer">Audius ↗</a>'+
          '<a target="_blank" rel="noopener noreferrer" href="https://openaudiofoundation.org/open-music-license.pdf" title="Open Music License">OML</a></div>'+
        '</div>'+
        '<input type="range" class="music-seek" min="0" max="100" value="0" step=".1" aria-label="'+t('歌曲进度','Playback position')+'">'+
        '<div class="music-times"><time>0:00</time><time>0:00</time></div>'+
        '<div class="music-controls">'+glyph('previous',t('上一首','Previous track'))+glyph('play',t('播放','Play'))+glyph('next',t('下一首','Next track'))+'</div>'+
        '<label class="music-level">'+icon('volume')+'<input type="range" class="music-volume" min="0" max="100" step="1" value="42" aria-label="'+t('音乐音量','Music volume')+'"><span></span></label>'+
        '<p class="music-error" role="status" hidden></p>'+
        '<div class="music-library"><div class="music-section"><strong>'+t('随行歌单','Ride playlist')+'<span></span></strong>'+
          '<button type="button" data-player="import">'+icon('import')+t('添加本机音乐','Add local audio')+'</button>'+
          '<input class="music-files" type="file" multiple accept="audio/*,.mp3,.m4a,.aac,.flac,.wav,.ogg,.opus,.webm" hidden></div>'+
          '<div class="music-queue"></div>'+
          '<p class="music-tip">'+t('收起手机也能听。本机音乐仅在本次打开的游戏中使用。','Music continues on the road. Local audio stays on this device for this session.')+'</p>'+
        '</div>'+
      '</div>'+
    '</section>');
  const headerButton=document.createElement('button');
  headerButton.type='button';
  headerButton.className='phone-home-button';
  headerButton.dataset.app='home';
  headerButton.setAttribute('aria-label',home);
  headerButton.innerHTML=icon('home')+'<span>'+home+'</span>';
  q('.phone-close').before(headerButton);
  const indicator=document.createElement('button');
  indicator.type='button';
  indicator.className='phone-home-indicator';
  indicator.dataset.app='home';
  indicator.setAttribute('aria-label',home);
  indicator.innerHTML='<i></i>';
  marker.replaceWith(indicator);
  screen.style.setProperty('--home-art','url("'+covers.home+'")');
  let app='home', data={}, lastArt, lastPlaying, renderedCount=-1, flagged, queuedTitle;
  const audio=document.createElement('audio');
  audio.hidden=true;
  audio.className='music-audio';
  q('.os-music').append(audio);
  const player=createMusicPlayer({english,audio,onChange:renderPlayer});
  const nowTitle=q('.music-info h2'),nowCredit=q('.music-info p'),cover=q('.music-cover img');
  const chip=q('.music-chip'), quick=q('.os-quick-music img'), queue=q('.music-queue');
  const elapsed=q('.music-times time'), duration=q('.music-times time:last-child');
  const position=q('.music-seek'), volume=q('.music-volume'), alert=q('.music-error');
  const playControls=screen.querySelectorAll('[data-player="play"]');
  const credit=q('.music-credit');
  const catalog=mountCatalog({page:q('.os-music'),player,t,icon,format,art});

  function art(image,song,large=false) {
    const url=artworkURL(song.art,large);
    let retried=false;
    image.referrerPolicy='no-referrer';
    image.onerror=url?()=>{
      if(retried){image.onerror=null;image.src=covers.home;}
      else {retried=true;image.src=artworkURL(song.art,large,true);}
    }:null;
    image.src=song.id.startsWith('radio-')?radioCover:url??covers[song.id]??covers.home;
  }
  function renderQueue(){
    queue.replaceChildren();
    for(const [i,song] of player.tracks.entries()){
      const row=document.createElement('div');
      const track=document.createElement('button');
      track.type='button';
      track.dataset.track=i;
      track.innerHTML='<img alt=""><span><b></b><small></small></span><time></time>';
      art(track.querySelector('img'),song);
      write(track.querySelector('b'),song.title);
      write(track.querySelector('small'),song.artist+(song.provider?' · '+song.provider:''));
      row.append(track);
      if(song.key||song.audiusId){
        const remove=document.createElement('button');
        remove.type='button';
        remove.dataset.remove=i;
        remove.setAttribute('aria-label',t('移除 ','Remove ')+song.title);
        remove.innerHTML=icon('remove');
        row.append(remove);
      }
      queue.append(row);
    }
    renderedCount=player.tracks.length;
    queuedTitle=null;
    write(q('.music-section strong span'),' / '+renderedCount);
  }
  function slider(input,n,max) {
    input.max=String(max||1);
    input.value=String(n);
    input.style.setProperty('--filled',Math.min(100,n/(max||1)*100)+'%');
  }
  function renderPlayer(s) {
    const song=player.tracks[s.track];
    if(s.tracks!==renderedCount)renderQueue();
    if (lastArt!==song.id) {
      art(cover,song,true);
      art(quick,song);
      write(nowTitle,s.title);
      write(nowCredit,s.artist+'  ·  '+song.genre);
      credit.hidden=!song.audiusId;
      if(song.audiusId) {
        write(credit.querySelector('span'),'© '+song.copyright);
        credit.querySelector('a').href=song.page;
      }
      write(chip,(song.audiusId?'AUDIUS':song.key?'LOCAL':'TIDE')+'   /   '+String(s.track+1).padStart(2,'0'));
      write(q('.os-quick-music b'),s.title);
      write(q('.os-quick-music small'),music+'   ·   '+s.artist);
      screen.dataset.album=song.audiusId?'audius':song.key?'home':song.id;
      lastArt=song.id;
    }
    if(lastPlaying!==s.playing){
      for (const button of playControls){
        button.innerHTML=icon(s.playing?'pause':'play');
        button.setAttribute('aria-label',s.playing?t('暂停','Pause'):t('播放','Play'));
      }
      screen.classList.toggle('os-playing',s.playing);
      lastPlaying=s.playing;
    }
    if(queuedTitle!==song.id || flagged!==s.duration || queue.children.length!==s.tracks) {
      for(const [i,row] of Array.from(queue.children).entries()){
        row.querySelector('[data-track]').setAttribute('aria-current',String(i===s.track));
        const length=player.tracks[i].duration;
        write(row.querySelector('time'),length?format(length):'—');
      }
      flagged=s.duration;
      queuedTitle=song.id;
      catalog.sync();
    }
    write(elapsed,format(s.elapsed));write(duration,format(s.duration));
    slider(position,s.elapsed,s.duration);
    slider(volume,Math.round(s.volume*100),100);
    write(q('.music-level span'),Math.round(s.volume*100)+'%');
    alert.hidden=!s.alert&&!s.loading;
    alert.classList.toggle('music-loading',s.loading);
    write(alert,s.loading?t('正在缓冲 Audius…','Buffering Audius…'):s.alert);
  }
  function choose(next) {
    const previous=app;
    app=next;
    screen.dataset.screen=app;
    q('.os-home').hidden=app!=='home';
    q('.os-music').hidden=app!=='music';
    indicator.disabled=app==='home';
    if(app==='music'&&previous!==app)q('.music-scroll').scrollTop=0;
    if(overlay.classList.contains('phone-is-open')&&previous!==app)focus();
  }
  function focus(){
    const el=app==='dispatch'?headerButton:app==='music'?q('.os-music .phone-home-button'):q('.os-hide');
    el.focus({preventScroll:true});
  }
  function setData(next) {
    data=next;
    write(q('.os-day strong'),data.clock);
    write(q('.os-day small'),data.weather);
    const rainy=/雨|rain|shower/i.test(data.weather);
    if(q('.os-day span').dataset.rain!==String(rainy)) {
      q('.os-day span').dataset.rain=String(rainy);
      q('.os-day span').innerHTML=icon(rainy?'cloud':'sun');
    }
    const amount=data.orders?.length??0;
    const unread=data.messages?.filter(m=>!m.read).length??0;
    for(const [name,count] of [['dispatch',amount||data.offers?.length],['messages',unread]]) {
      const badge=q('.os-dock [data-app="'+name+'"] b');
      badge.hidden=!count;
      write(badge,count>9?'9+':count||'');
    }
    const active=data.orders?.find(o=>o.id===data.selectedId)??data.orders?.[0];
    const target=active?.status==='delivering'?active.customerId:active?.restaurantId;
    const place=target&&(data.placesById?.get?.(target)??data.placesById?.[target]);
    const head=active?place?.name||active.title:data.online?t('正在接单','On duty'):t('休息中','Off duty');
    const detail=active? t('取餐码 '+active.pickupCode+'  ·  '+amount+' 单配送中','Code '+active.pickupCode+'  ·  '+amount+' active'):
      t('已送 '+data.delivered+' 单   ·   收入 ¥'+Number(data.money||0).toFixed(2),'Delivered '+data.delivered+'   ·   ¥'+Number(data.money||0).toFixed(2));
    write(q('.os-trip b'),head);
    write(q('.os-trip small'),detail);
  }
  function keydown(e) {
    if(e.key==='Home' && !e.target.matches('input')) {
      e.preventDefault();e.stopPropagation();choose('home');
    } else if(e.target.matches('input[type="range"]')&&['ArrowRight','ArrowLeft','ArrowUp','ArrowDown','Home','End'].includes(e.key)) {
      e.stopPropagation();
    }
  }
  overlay.addEventListener('keydown',keydown);
  overlay.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button||button.disabled)return;
    const {app:next,player:cmd,track,remove}=button.dataset;
    if(next==='music'||next==='home') choose(next);
    else if(next==='dispatch'||next==='deliveries')navigate(data.orders?.length?'deliveries':'offers');
    else if(next==='messages'||next==='map')navigate(next);
    else if(track!==undefined)player.select(Number(track));
    else if(remove!==undefined) {
      player.remove(Number(remove));
      if (player.tracks.length===3)q('.music-scroll').scrollTop=0;
    }
    else if(cmd==='play') player.toggle();
    else if(cmd==='previous')player.select(player.stats().track-1);
    else if(cmd==='next')player.select(player.stats().track+1);
    else if(cmd==='import')q('.music-files').click();
  });
  q('.music-files').addEventListener('change',event=>{
    player.addFiles(event.target.files);
    event.target.value='';
  });
  position.addEventListener('input',()=>player.seek(Number(position.value)));
  volume.addEventListener('input',()=>player.setVolume(Number(volume.value)/100));
  function reset(next='home') {
    catalog.close();
    player.reset();
    choose(next==='home'?'home':'dispatch');
    if (next!=='home')navigate(next);
  }
  choose('home');
  renderPlayer(player.stats());
  return {choose,setData,focus,reset,setDucked:player.setDucked,setPaused:player.setPaused,
    musicToggle:player.toggle, musicNext:()=>player.select(player.stats().track+1),broadcast:player.broadcast,
    stats:()=>({app,...player.stats()}),dispose(){catalog.close();player.dispose();},get app(){return app;}};
}
