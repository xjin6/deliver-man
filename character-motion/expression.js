import { MathUtils } from 'three';

// A small articulatory score. Rounded vowels, narrow consonants and actual
// closed-mouth rests each use separate channels. Times are in syllable units.
const shapes = [
  [0,0,.11], [.36,.05,.20], [.13,.07,.16], [.21,.33,.09],
  [.04,.02,.07], [.32,.02,.19], [.09,.15,.15], [.27,.26,.08],
  [.08,.01,.08], [0,0,.11], [0,0,.09], [.22,.11,.07],
  [.41,.06,.20], [.11,.03,.14], [.25,.30,.04], [0,0,.09],
  [0,0,.17], [0,0,.14], [0,0,.13],
];
const smooth=MathUtils.smoothstep;
const lerp=MathUtils.lerp;

function closeLids(t) {
  // Closing takes about half as long as the easing back open.
  return smooth(t,0,.068)*(1-smooth(t,.089,.217));
}

export function facialPerformance({skin,eyes,lashes,role,choice,phase}) {
  const exp=skin.morphTargetDictionary, weights=skin.morphTargetInfluences;
  const cadence=5.55+((choice+2)%5)*.35;
  const offset=choice+({player:0,guard:6,clerk:2,rider:4,civilian:1}[role]??0);
  const squint={player:.073,guard:.153,clerk:.032,rider:.112}[role]??.08;
  const response={jaw:0,nod:0,yaw:0,gesture:0};
  return function sample(t,{talk,argue,scuffle,ride},flinch,turn,impact,articulation,portrait=false) {
    const textureTime=t+phase*1.5;
    const cycle=textureTime%(8.13+.27*(choice%5));
    const blink=Math.max(closeLids(cycle),closeLids(cycle-3.38),closeLids(cycle-5.75),.69*closeLids(cycle-6.12));
    const emphasis=Math.min(1,argue+scuffle);
    const eyelids=Math.min(1,squint+.13*emphasis+.075*ride+.025*Math.sin(t*2.7+phase)+.31*impact);
    weights[exp.blink]=lerp(eyelids,1,blink);
    lashes.morphTargetInfluences[0]=weights[exp.blink];
    const beat=(Math.max(0,t)*cadence+offset*.87)%shapes.length;
    const frame=Math.floor(beat), from=shapes[frame], to=shapes[(frame+1)%shapes.length];
    const f=smooth(beat-frame,.05,.86);
    const voice=Math.min(1.3,talk+argue*1.21);
    const open=articulation ? .47*articulation.open : voice*lerp(from[0],to[0],f);
    weights[exp.speech]=open*.86;
    weights[exp.roundedMouth]=articulation ? .27*articulation.round : voice*lerp(from[1],to[1],f);
    weights[exp.smile]=(role==='clerk'?.17:.072)*(1-emphasis)+talk*lerp(from[2],to[2],f);
    weights[exp.tense]=.42*argue+.7*scuffle+.28*flinch+.64*impact;
    weights[exp.browLift]=.16*open+.17*flinch+.10*talk*(.5+.5*Math.sin(t*3+phase));
    // Fast saccades lead slower head turns. Keep the eyes on the other
    // speaker during a response, then let them check the street again.
    const glance=.33*Math.tanh(8*Math.sin(t*.91+phase))+.17*Math.tanh(9*Math.sin(t*1.83+phase*1.6));
    eyes.morphTargetInfluences[0]=(glance+.47*turn*ride)*(1-.70*Math.min(1,talk+argue));
    eyes.morphTargetInfluences[1]=-.08+.09*Math.tanh(6*Math.sin(t*.70+phase))+.12*flinch;
    if(portrait) {
      eyes.morphTargetInfluences[0]*=.36;
      eyes.morphTargetInfluences[1]=.34+.03*Math.sin(t*1.6+phase);
    }
    response.gesture=smooth(beat,0,2)*(1-smooth(beat,6.2,9.4))+.73*smooth(beat,9.6,12)*(1-smooth(beat,13,16.4));
    if(articulation)response.gesture=.16*response.gesture+.78*articulation.stress;
    response.nod=.009*Math.sin(textureTime*2.07)-.034*open
      + talk*((role==='clerk'?.063:role==='player'?-.043:0)+.021*Math.sin(t*3.55+phase));
    response.yaw=.093*Math.sin(t*.87+phase)*(.95-.65*voice-.72*ride)+.024*response.gesture;
    if(portrait){response.yaw*=.16;response.nod+=.033;}
    response.jaw=-.050*open;
    return response;
  };
}
