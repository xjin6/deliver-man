// Sample the *decoded* voice once. An envelope describes mouth aperture,
// not a phoneme transcript. Frame-rate, playback pauses and the slower
// physics clock have no effect on the alignment of the jaw with a phrase.
const cache=new WeakMap();
const hz=60;
const clamp=n=>Math.max(0,Math.min(1,n));
export const rest=Object.freeze({open:0,round:0,stress:0});

export function articulation(buffer){
  if(!buffer?.getChannelData)return null;
  if(cache.has(buffer))return cache.get(buffer);
  const samples=buffer.getChannelData(0), rate=buffer.sampleRate;
  const count=Math.ceil(samples.length/rate*hz);
  const power=new Float32Array(count),low=new Float32Array(count);
  const alpha=1-Math.exp(-2*Math.PI*770/rate);
  let bass=0;
  for(let i=0;i<count;i++){
    const end=Math.min(samples.length,Math.round(rate*(i+1)/hz));
    const start=Math.round(rate*i/hz);
    let energy=0,sub=0;
    for(let j=start;j<end;j++){
      const s=samples[j];
      bass+=alpha*(s-bass);
      energy+=s*s;sub+=bass*bass;
    }
    power[i]=Math.sqrt(energy/Math.max(1,end-start));
    low[i]=Math.sqrt(sub/Math.max(1,end-start));
  }
  const peak=Math.max(.014,power.slice().sort()[Math.floor(count*.94)]||0);
  const frames=[];
  let stress=0;
  for(let i=0;i<count;i++){
    const level=(.27*(power[i-1]||0)+.46*power[i]+.27*(power[i+1]||0))/peak;
    const vowel=clamp((low[i]/(.00001+power[i])-.32)*1.8);
    const open=clamp((Math.sqrt(level)-.17)*1.23)*(.28+.72*vowel);
    stress+=(open-stress)*(open>stress?.36:.095);
    frames.push({open,round:open*clamp((vowel-.50)*2),stress});
  }
  const read=seconds=>seconds<0||seconds>=buffer.duration?rest:frames[Math.floor(seconds*hz)]??rest;
  cache.set(buffer,read);return read;
}
