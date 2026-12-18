// Read-only Audius REST API. Keep the stable track ID in the playlist. The
// stream endpoint re-checks access and redirects to a fresh URL on each play.
const root='https://api.audius.co/v1/tracks/';
const app='TideMusic';
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9]{1,32}$/.test(id);
const label=value=>typeof value==='string'?value.trim().slice(0,240):'';

export function streamURL(id) {
  return validId(id)?root+id+'/stream?app_name='+app:null;
}

export function artworkURL(id,large=false,mirror=false) {
  if(typeof id!=='string'||!/^[A-Za-z0-9]{32,96}$/.test(id))return null;
  const host=mirror?'creatornode2.audius.co':'creatornode.audius.co';
  return 'https://'+host+'/content/'+id+'/'+(large?'480x480':'150x150')+'.jpg';
}

export function audiusTrack(track) {
  if(!validId(track?.id)||track.is_delete||track.is_unlisted||track.is_scheduled_release)return null;
  const artist=label(track.user?.name)||label(track.user?.handle);
  const title=label(track.title);
  const path=track.permalink;
  if(!artist||!title||typeof path!=='string'||!/^\/[\w.-]+\/[^\\/?#\s]+$/.test(path))return null;
  const playable=track.is_streamable===true && track.is_available!==false &&
    !track.is_stream_gated && !track.stream_conditions && !track.allowed_api_keys?.length &&
    track.access?.stream!==false;
  return {
    id:'audius-'+track.id, audiusId:track.id, provider:'Audius', title, artist,
    genre:label(track.genre)||'Audius', duration:Number.isFinite(track.duration)&&track.duration>0?track.duration:0,
    copyright:label(track.copyright_line?.text)||label(track.copyright_line)||artist,
    page:new URL(path,'https://audius.co').href,
    art:artworkURL(track.cover_art_sizes)?track.cover_art_sizes:null,
    src:playable?streamURL(track.id):null,
  };
}

export async function searchAudius(query,{signal,request=fetch}={}) {
  const term=query.trim().slice(0,100);
  if(!term)return [];
  const url=new URL(root+'search');
  url.search=new URLSearchParams({query:term,limit:'12',app_name:app});
  const response=await request(url,{credentials:'omit',referrerPolicy:'no-referrer',signal});
  if(!response.ok)throw Object.assign(new Error('Audius search failed'),{status:response.status});
  const body=await response.json();
  if(!Array.isArray(body?.data))throw new Error('Invalid Audius response');
  const songs=new Map();
  for(const raw of body.data.slice(0,12)) {
    const song=audiusTrack(raw);
    if(song)songs.set(song.id,song);
  }
  return [...songs.values()];
}
