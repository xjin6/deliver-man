// Drop excess wall time after a long frame (including laptop sleep). A bounded
// accumulator keeps interpolation inside the previous/current simulation step.
export function createSimulationClock(period, maxSteps = 5) {
  let remainder = 0;
  function advance(elapsed, simulate) {
    const dt = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
    remainder += Math.min(dt, period * maxSteps);
    const count = Math.min(maxSteps, Math.floor((remainder + 1e-10) / period));
    for (let i = 0; i < count; i++) simulate(period);
    remainder = Math.max(0, remainder - count * period);
    return remainder / period;
  }
  return {
    advance,
    reset() {
      remainder = 0;
    },
  };
}
