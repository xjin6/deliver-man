import {guest,previewScan,persistScan,release} from './identity.js';
import {guestFace,isImported,personalFace} from '../local.js';

const copy=({scans,team})=>({scans:[...scans],team:[...team]});
const label=n=>'照片 '+(n+1);
const teams=['阿峻','小海'];

export function createPhotoStudio({dialog,preview,read,template,message}){
  const q=s=>dialog.querySelector(s);
  const input=q('#scan-image'),workspace=q('#studio-controls');
  let original,selected=0,job=0,busy=false,keepPlayer;
  const labelFor=n=>guest().scans[n]?label(n):'空位';
  function open(){
    original=guest();
    keepPlayer=null;
    previewScan(copy(original));
    selected=isImported(read().face)?read().face-guestFace:0;
  }
  function commit(ok){
    job++;
    const next=guest(),discard=ok?original:next;
    const dirty=next.scans.some((v,i)=>v!==original.scans[i]||next.team[i]!==original.team[i]);
    if(!ok)previewScan(original);
    const saved=!ok||!dirty||persistScan();
    for(const scan of discard.scans)release(scan);
    original=null;busy=false;
    return saved;
  }
  function render(){
    const {scans,team}=guest();
    const available=scans[selected];
    const where=team.indexOf(selected);
    const buttons=scans.map((v,n)=>'<button data-bank="'+n+'" aria-pressed="'+(selected===n)+'"><small>0'+(n+1)+'</small>'+labelFor(n)+'</button>');
    const assign=teams.map((name,i)=>'<button data-teammate="'+i+'" aria-pressed="'+(where===i)+'">'+name+'</button>');
    return '<div class="photo-box"><p>选同一个人的 1 到 3 张照片，正脸最重要。睁眼、嘴巴自然合拢，避开遮挡和强光。</p>'+
      '<div class="scan-bank">'+buttons.join('')+'</div>'+
      '<button id="scan-browse">'+(available?'更换照片':'选择照片')+'</button>'+
      '<span id="scan-status" role="status"></span>'+
      (available?
        '<div class="scan-line"><strong>设为我的面容</strong><button id="scan-wear" aria-pressed="'+(read().face===guestFace+selected)+'">'+(read().face===guestFace+selected?'预览中':'试用')+'</button></div>'+
        '<div class="scan-line"><strong>设为同行骑手</strong>'+assign.join('')+'</div>'+
        '<p>再点一次名字可取消分配。阿峻在面馆附近，小海在自由探索起点附近。</p>'+
        '<button id="scan-delete">删除此面容</button>':'')+
      '<p class="scan-note">请只用本人或已获许可的照片。应用后，拟合的模型和纹理只保存在此浏览器。原照片不会上传或保存。</p></div>';
  }
  function refresh(){workspace.innerHTML=render();}
  function tryFace(){
    keepPlayer??={...read()};
    preview(guestFace+selected);
  }
  function step(button){
    const d=button.dataset;
    if(d.bank!=null){
      selected=+d.bank;
      if(guest().scans[selected])tryFace();
      refresh();
    }else if(d.teammate!=null){
      const who=+d.teammate;
      const {team}=guest();
      const active=team[who]===selected;
      for(let i=0;i<team.length;i++)if(team[i]===selected)team[i]=null;
      team[who]=active?null:selected;
      if(!active&&read().face===guestFace+selected&&keepPlayer){
        preview(keepPlayer.face,keepPlayer);
        keepPlayer=null;
      }
      refresh();message(active?'已取消，应用后生效':'将用于同行骑手'+teams[who]+'，应用后生效');
    }else if(button.id==='scan-wear'){
      tryFace();refresh();
    }else if(button.id==='scan-browse'){
      input.value='';input.click();
    }else if(button.id==='scan-delete'){
      const {scans,team}=guest();
      const prior=scans[selected];scans[selected]=null;
      for(let i=0;i<team.length;i++)if(team[i]===selected)team[i]=null;
      if(read().face===guestFace+selected)preview(personalFace);
      if(!original.scans.includes(prior))release(prior);
      refresh();message('已移除，取消可撤销');
    }else return false;
    return true;
  }
  input.addEventListener('change',async()=>{
    const files=[...input.files];input.value='';
    if(!files.length||!dialog.open||busy)return;
    const token=++job;
    const status=text=>{if(token===job&&q('#scan-status'))q('#scan-status').textContent=text;};
    busy=true;
    dialog.setAttribute('aria-busy','true');
    status('正在读取照片…');
    try{
      const {readPhotos}=await import('./import.js');
      const scan=await readPhotos(files,template(),status);
      if(token!==job){release(scan);return;}
      const cache=guest();
      const prev=cache.scans[selected];
      cache.scans[selected]=scan;
      tryFace();
      if(!original.scans.includes(prev))release(prev);
      refresh();status('已完成拟合，转动角色检查正面和侧面。');
      message('选择「应用造型」保存');
    }catch(err){
      if(token===job)status(/[\u4e00-\u9fa5]/.test(err.message)?err.message:'无法处理照片，请换一张清晰正脸或升级浏览器。');
    }finally{if(token===job){busy=false;dialog.removeAttribute('aria-busy');}}
  });
  return {open,commit,render,step,get busy(){return busy;},labelFor};
}
