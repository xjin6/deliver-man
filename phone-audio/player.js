import recordings from './recordings.json' with { type: 'json' };
import { streamURL } from './audius.js';
import programs from '../story/fm.json' with {type:'json'};

const library=[
  ['canal','河堤晚风','Canal Breeze','林间列车','Grove Line','City pop',90.828],
  ['steps','雨巷慢步','After the Rain','青瓦','Green Tile','Lo-fi jazz',97.933],
  ['flyover','凌晨高架','Midnight Flyover','夜班车','Night Bus','Synthwave',93.362],
];

export function recordingsFor(english) {
  return library.map(([id,zh,en,artist,credit,genre,duration])=>({
    id,title:english?en:zh,artist:english?credit:artist,genre,duration,src:recordings[id]
  }));
}

// One media element plays the whole queue. Track changes and ducking never
// recreate the audio context or involve the simulation/render loops.
export function createMusicPlayer({english=false,audio=new Audio(),onChange=()=>{}}={}) {
  const tracks=recordingsFor(english);
  const t=(cn,en)=>english?en:cn;
  let index=0, playing=false, paused=false, ducked=false, volume=.42;
  let loaded=null, sequence=0, alert='', localId=0, fade=null, disposed=false, buffered=0;
  let networkTimer=null;
  audio.preload='metadata';
  audio.volume=volume;
  function notify() { if (!disposed)onChange(stats()); }
  function stats() {
    const song=tracks[index];
    return {title:song.title,artist:song.artist,track:index,tracks:tracks.length,
      duration:song.duration,elapsed:loaded===song?audio.currentTime||0:0,volume,
      playing:playing&&!paused&&!audio.paused,ducked,paused,alert,
      provider:song.provider||null,loading:networkTimer!==null};
  }
  function clearWait() {
    clearTimeout(networkTimer);
    networkTimer=null;
  }
  function waitForStream() {
    if(!loaded?.audiusId||!playing||paused||networkTimer!==null)return;
    networkTimer=setTimeout(fail,24000);
    notify();
  }
  function fail() {
    sequence++;
    clearWait();
    playing=false;
    audio.pause();
    if(loaded?.audiusId) {
      // Drop any failed redirect so the next Play can request a fresh stream.
      loaded=null;
      audio.removeAttribute('src');audio.load();
      alert=t('Audius 暂时无法播放，可能受网络或地区限制。请重试或切歌。','Audius stream unavailable. Check your connection, retry or skip. Regional limits may apply.');
    } else alert=t('无法播放这首歌，请切歌或选择其他音频。','Playback failed. Try another track or file.');
    notify();
  }
  function load() {
    const song=tracks[index];
    if (loaded===song)return;
    loaded=song;
    buffered=0;
    audio.src=song.src;
  }
  async function start() {
    if (paused||disposed)return;
    const request=++sequence;
    clearWait();
    alert='';
    playing=true;
    load();
    try {
      const started=audio.play();
      waitForStream();
      await started;
      if (request===sequence){clearWait();notify();}
    } catch {
      if(request===sequence&&!disposed)fail();
    }
  }
  function stop() {
    sequence++;
    clearWait();
    playing=false;
    audio.pause();
    notify();
  }
  function select(n) {
    if(!Number.isInteger(n))return;
    const next=((n%tracks.length)+tracks.length)%tracks.length;
    if(index===next&&loaded)audio.currentTime=0;
    index=next;
    return start();
  }
  function toggle() {return playing?stop():start();}
  function seek(seconds) {
    if (!Number.isFinite(seconds))return;
    load();
    const end=tracks[index].duration;
    buffered=Math.max(0,Math.min(end,seconds));
    if(audio.readyState>0)audio.currentTime=buffered;
    notify();
  }
  function setPaused(value) {
    if (paused===!!value)return;
    paused=!!value;
    if(paused){sequence++;clearWait();audio.pause();}
    else if(playing)start();
    notify();
  }
  function adjust(smooth=false) {
    clearInterval(fade);
    const target=volume*(ducked?.26:1);
    if(!smooth||audio.paused){audio.volume=target;return;}
    const initial=audio.volume;
    let i=0;
    const ticks=ducked?6:18;
    fade=setInterval(()=>{
      const scale=++i/ticks;
      audio.volume=initial*(1-scale)+target*scale;
      if(i>=ticks)clearInterval(fade);
    },16);
  }
  function setVolume(value) {
    if(!Number.isFinite(value))return;
    volume=Math.min(1,Math.max(0,value));
    adjust();
    notify();
  }
  function setDucked(value) {
    if(ducked===!!value)return;
    ducked=!!value;
    adjust(true);
    notify();
  }
  function addFiles(files) {
    const first=tracks.length;
    let existing;
    for(const file of files) {
      if(!file.size||!(/^audio\//.test(file.type)||/\.(mp3|m4a|wav|ogg|aac|flac|opus|webm)$/i.test(file.name)))continue;
      const key=[file.name,file.size,file.lastModified].join('/');
      const duplicate=tracks.findIndex(s=>s.key===key);
      if(duplicate>=0){existing??=duplicate;continue;}
      tracks.push({id:'local-'+(++localId),key,title:file.name.replace(/\.[^.]+$/,'')||file.name,
        artist:t('本机音乐','Local music'),genre:t('本地','Local'),src:URL.createObjectURL(file),duration:0});
    }
    if(tracks.length>first)return select(first);
    if(existing!==undefined)return select(existing);
    alert=t('请选择有效的音频文件。','Choose an audio file.');
    notify();
  }
  function addStream(song,play=true) {
    if(disposed||!song?.src||song.src!==streamURL(song.audiusId)||song.id!=='audius-'+song.audiusId)return;
    let n=tracks.findIndex(item=>item.id===song.id);
    if(n<0)n=tracks.push({...song})-1;
    if(play)return select(n);
    notify();
  }
  function broadcast(ending,listen=false) {
    const shows={
      kin:t('留盏灯','Leave a light on'),
      crew:t('夜班来电','The riders call in'),
      both:t('两个人的晚安','Two voices, one night'),
    };
    if(!Object.hasOwn(shows,ending))return;
    const id='radio-'+ending;
    let n=tracks.findIndex(song=>song.id===id);
    if(n<0)n=tracks.push({id,title:shows[ending],artist:'FM 97.3',genre:t('末班频率','Last Frequency'),
      duration:60,src:programs[ending]})-1;
    if(listen)return select(n);
    notify();
  }
  function remove(n) {
    const song=tracks[n];
    if(!song?.key&&!song?.audiusId)return;
    const wasCurrent=index===n;
    if(wasCurrent){stop();loaded=null;audio.removeAttribute('src');audio.load();}
    tracks.splice(n,1);
    if(song.key)URL.revokeObjectURL(song.src);
    if(n<index)index--;
    if(index>=tracks.length)index=0;
    alert='';
    notify();
  }
  function reset() {
    stop();
    index=0;paused=false;ducked=false;loaded=null;alert='';
    audio.removeAttribute('src');audio.load();
    adjust();
    notify();
  }
  const events={
    ended:()=>{if(playing&&!paused)select(index+1);},
    loadedmetadata:()=>{
      if(!loaded)return;
      if(Number.isFinite(audio.duration)&&audio.duration>0)loaded.duration=audio.duration;
      if(buffered>0){audio.currentTime=Math.min(loaded.duration,buffered);buffered=0;}
      notify();
    },
    error:()=>{if(!disposed&&loaded&&audio.error)fail();},
    timeupdate:notify,
    waiting:waitForStream,
    playing:()=>{clearWait();notify();},
  };
  for(const [type,fn] of Object.entries(events))audio.addEventListener(type,fn);
  function dispose() {
    disposed=true;
    clearInterval(fade);
    for(const [type,fn] of Object.entries(events))audio.removeEventListener(type,fn);
    stop();
    audio.removeAttribute('src');audio.load();
    for(const song of tracks)if(song.key)URL.revokeObjectURL(song.src);
  }
  return {tracks,stats,toggle,select,seek,setVolume,setPaused,setDucked,addFiles,addStream,broadcast,remove,reset,dispose};
}
