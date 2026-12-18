import { searchAudius } from './audius.js';

export function mountCatalog({page,player,t,icon,format,art}) {
  const q=selector=>page.querySelector(selector);
  const scroller=q('.music-scroll');
  const prompt=t('搜歌名、歌手 · Audius','Song or artist · Audius');
  scroller.insertAdjacentHTML('beforebegin',
    '<form class="music-search" role="search">'+
      '<button type="button" data-back hidden>'+icon('back')+t('歌单','List')+'</button>'+
      '<label>'+icon('search')+'<input type="search" autocomplete="off" spellcheck="false" maxlength="100" enterkeyhint="search" aria-label="'+prompt+'" placeholder="'+prompt+'"></label>'+
      '<button type="submit">'+t('搜索','Search')+'</button>'+
    '</form>');
  scroller.insertAdjacentHTML('beforeend',
    '<section class="music-catalog" hidden>'+
      '<div class="music-ideas">'+['Lo-Fi','Synthwave','Jazz'].map(term=>'<button type="button">'+term+'</button>').join('')+'</div>'+
      '<p class="catalog-status" role="status"></p>'+
      '<div class="catalog-results"></div>'+
      '<p class="music-tip">'+t('曲目来自 Audius 社区。收听范围取决于上传者和地区许可。','Community uploads on Audius. Access varies by uploader and region.')+'</p>'+
    '</section>');

  const form=q('.music-search'),input=q('.music-search input'),back=q('.music-search [data-back]');
  const catalog=q('.music-catalog'),status=q('.catalog-status'),results=q('.catalog-results');
  let request=null;
  function close() {
    request?.abort();
    request=null;
    results.replaceChildren();
    input.value='';
    back.hidden=catalog.hidden=true;
    page.classList.remove('music-browsing');
    scroller.scrollTop=0;
  }
  function backToPlaylist() {
    close();
    q('.phone-home-button').focus({preventScroll:true});
  }
  function sync() {
    if(catalog.hidden)return;
    const current=player.tracks[player.stats().track];
    const ids=new Set(player.tracks.map(song=>song.id));
    for(const row of results.children) {
      const queued=ids.has(row.dataset.song);
      row.querySelector('[data-listen]').setAttribute('aria-current',String(row.dataset.song===current.id));
      const add=row.querySelector('[data-queue]');
      if(!add||queued===add.disabled)continue;
      add.disabled=queued;
      add.innerHTML=icon(queued?'check':'plus');
      add.setAttribute('aria-label',queued?t('已加入','Queued'):t('加入歌单','Add to playlist'));
    }
  }
  function result(song) {
    const row=document.createElement('div');
    row.dataset.song=song.id;
    const listen=document.createElement('button');
    listen.type='button';
    listen.dataset.listen='';
    listen.disabled=!song.src;
    listen.innerHTML='<img alt=""><span><b></b><small></small></span><time></time>';
    art(listen.querySelector('img'),song);
    listen.querySelector('b').textContent=song.title;
    listen.querySelector('small').textContent=song.artist;
    listen.querySelector('time').textContent=song.src?(song.duration?format(song.duration):'—'):t('受限','Locked');
    listen.title=song.title+' · '+song.artist;
    listen.onclick=()=>{
      if(player.tracks[player.stats().track].id===song.id)player.toggle();
      else player.addStream(song);
      scroller.scrollTop=0;
    };
    row.append(listen);
    if(song.src) {
      const add=document.createElement('button');
      add.type='button';
      add.dataset.queue='';
      add.setAttribute('aria-label',t('加入歌单','Add to playlist'));
      add.innerHTML=icon('plus');
      add.onclick=()=>player.addStream(song,false);
      row.append(add);
    }
    return row;
  }
  async function search() {
    request?.abort();
    request=null;
    results.replaceChildren();
    scroller.scrollTop=0;
    back.hidden=catalog.hidden=false;
    page.classList.add('music-browsing');
    const term=input.value.trim();
    if(!term) {
      status.textContent=t('输入歌名或歌手，或点上方风格在线搜索。','Type a song or artist, or try a genre above.');
      input.focus();
      return;
    }
    if(navigator.onLine===false) {
      status.textContent=t('网络已断开，返回歌单可听本机音乐。','Offline. Return to your playlist for local music.');
      return;
    }
    const controller=request=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    status.textContent=t('正在搜索 Audius…','Searching Audius…');
    try {
      const songs=await searchAudius(term,{signal:controller.signal});
      if(request!==controller)return;
      status.textContent=songs.length?
        t('Audius · 点歌播放，＋加入歌单','Audius · Tap to play, + to queue'):
        t('Audius 没有匹配曲目，换个歌名或歌手试试。','No matches on Audius. Try another song or artist.');
      results.replaceChildren(...songs.map(result));
      sync();
    } catch(error) {
      if(request!==controller)return;
      status.textContent=error.status===429?
        t('搜索过于频繁，请稍后再试。','Too many searches. Try again later.'):
        t('暂时连不上 Audius。请重试或返回歌单听本机音乐。','Audius unavailable. Try again or return to your local playlist.');
    } finally {
      clearTimeout(timer);
      if(request===controller)request=null;
    }
  }
  form.onsubmit=event=>{
    event.preventDefault();
    // Keep focus in the phone so Enter finishes text entry and Home, P, K
    // and L work immediately without an extra click outside the input.
    q('.music-search button[type="submit"]').focus({preventScroll:true});
    search();
  };
  back.onclick=backToPlaylist;
  q('.music-ideas').onclick=event=>{
    const suggestion=event.target.closest('button');
    if(suggestion){input.value=suggestion.textContent;search();}
  };
  input.addEventListener('keydown',event=>{
    event.stopPropagation();
    if(event.key==='Escape'&&!event.isComposing) {
      event.preventDefault();backToPlaylist();
    }
  });
  return {sync,close};
}
