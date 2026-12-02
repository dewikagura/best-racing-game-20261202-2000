// Sound, synthesized — no audio files. A tiny WebAudio kit: engine hum tied to
// speed, a blip on checkpoint, a two-note horn on overtake, a fanfare on finish.
// Everything starts on the first user gesture (browsers demand it) and M mutes.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return;
    started = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
    } catch {
      ctx = null;
    }
  }

  function tone(freq, seconds, type, volume, when = 0) {
    if (!ctx || muted) return;
    try {
      const osc = ctx.createOscillator();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      const start = ctx.currentTime + when;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + seconds + 0.05);
    } catch {
      // Sound is garnish; a failure never stops the race.
    }
  }

  return {
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    setMuted(value) {
      muted = value;
      if (engineGain) engineGain.gain.value = 0;
    },
    isMuted() {
      return muted;
    },
    // Called every frame while racing: engine pitch follows speed.
    engine(speedRatio, racing) {
      if (!ctx || !engineOsc || muted) return;
      const target = racing ? 0.018 + speedRatio * 0.05 : 0;
      engineOsc.frequency.setTargetAtTime(55 + speedRatio * 165, ctx.currentTime, 0.08);
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.1);
    },
    countBeep(final) {
      tone(final ? 880 : 440, 0.12, 'square', 0.08);
    },
    go() {
      tone(880, 0.35, 'square', 0.1);
      tone(1320, 0.3, 'sine', 0.08, 0.05);
    },
    checkpoint() {
      tone(660, 0.09, 'sine', 0.09);
      tone(990, 0.12, 'sine', 0.07, 0.07);
    },
    overtake() {
      tone(523, 0.1, 'triangle', 0.1);
      tone(784, 0.16, 'triangle', 0.1, 0.08);
    },
    boost() {
      tone(220, 0.25, 'sawtooth', 0.06);
      tone(440, 0.25, 'sawtooth', 0.05, 0.08);
    },
    finish(win) {
      const notes = win ? [523, 659, 784, 1047] : [392, 494, 587, 784];
      notes.forEach((freq, i) => tone(freq, 0.28, 'triangle', 0.11, i * 0.13));
    },
  };
}
