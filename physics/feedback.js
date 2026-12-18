// Translate actual contact impulse into camera motion, fork compression and
// short material-specific sounds. No audio resources exist until sound is on.
const voices = {
  cone: [235, 0.073, 'triangle'],
  stool: [430, 0.15, 'triangle'],
  parcel: [104, 0.095, 'sine'],
  wall: [76, 0.21, 'triangle'],
  traffic: [136, 0.18, 'triangle'],
};

function playContact(ctx, kind, level, pan) {
  if (!ctx || ctx.state !== 'running' || level < 0.035) return;
  const [frequency, duration, type] = voices[kind] ?? voices.parcel;
  const time = ctx.currentTime;
  const gain = ctx.createGain(),
    tone = ctx.createOscillator();
  const stereo = ctx.createStereoPanner?.();
  if (stereo) {
    stereo.pan.value = pan;
    gain.connect(stereo);
    stereo.connect(ctx.destination);
  } else gain.connect(ctx.destination);
  tone.type = type;
  tone.frequency.setValueAtTime(frequency, time);
  tone.frequency.exponentialRampToValueAtTime(frequency * 0.46, time + duration);
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.exponentialRampToValueAtTime(0.11 * level, time + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);
  tone.connect(gain);
  tone.onended = () => {
    tone.disconnect();
    gain.disconnect();
    stereo?.disconnect();
  };
  tone.start(time);
  tone.stop(time + duration + 0.01);
}

export function createContactFeedback({ runtime, driving, audio }) {
  let lastSound = -Infinity,
    lastPlayerHit = null,
    propHits = 0;
  function reset() {
    lastSound = -Infinity;
    lastPlayerHit = null;
    propHits = 0;
  }
  function impact(state, kind, level, side, point) {
    runtime.impact('scrape', state, { level, point });
    playContact(audio(), kind, level, side);
    lastSound = state.time;
  }
  function process(events, state, props, mounted, load) {
    for (const hit of events) {
      const playerHit = hit.a === 'player' || hit.b === 'player';
      const id = hit.a.startsWith('prop-') ? hit.a : hit.b;
      const kind = props.items.find((p) => p.id === id)?.kind;
      if (!kind || !Number.isFinite(hit.impulse)) continue;
      const x = hit.x - state.x,
        z = hit.z - state.z;
      const side = Math.max(-1, Math.min(1, x * Math.cos(state.heading) - z * Math.sin(state.heading)));
      const level = Math.min(1, Math.sqrt(hit.impulse) / 6);
      if (playerHit) {
        propHits++;
        lastPlayerHit = { id, kind, impulse: hit.impulse, time: state.time };
        if (mounted) driving.propContact(state, hit.impulse, side, load);
        impact(state, kind, level, side, hit);
      } else if (state.time - lastSound > 0.09) {
        const distance = Math.hypot(x, z);
        if (distance < 12 && hit.impulse > 1) {
          playContact(audio(), kind, level * (1 - distance / 12) * 0.55, side);
          lastSound = state.time;
        }
      }
    }
  }
  return { reset, process, impact, stats: () => ({ propHits, lastPlayerHit }) };
}
