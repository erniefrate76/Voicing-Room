import { tuning, voicing } from './theory.mjs';

let context;
let output;
let pluckNoise;

export async function enableAudio() {
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Audio) throw new Error('Audio is unavailable in this browser.');
  if (!context) {
    context = new Audio();
    output = context.createGain();
    output.gain.value = .68;
    output.connect(context.destination);
    pluckNoise = context.createBuffer(1, Math.ceil(context.sampleRate * .025), context.sampleRate);
    const samples = pluckNoise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length);
  }
  if (context.state !== 'running') await context.resume();
  return context;
}

export function pluck(midi, time, duration) {
  const note = 440 * Math.pow(2, (midi - 69) / 12);
  const envelope = context.createGain();
  envelope.gain.setValueAtTime(.0001, time);
  envelope.gain.exponentialRampToValueAtTime(.093, time + .007);
  envelope.gain.exponentialRampToValueAtTime(.025, time + .14);
  envelope.gain.exponentialRampToValueAtTime(.0001, time + duration + .03);
  envelope.connect(output);
  const string = context.createOscillator();
  string.setPeriodicWave(context.createPeriodicWave(
    new Float32Array(7), new Float32Array([0,1,.46,.24,.13,.07,.035]), { disableNormalization: false },
  ));
  string.frequency.value = note;
  string.connect(envelope);
  string.start(time);
  string.stop(time + duration + .04);
  const pick = context.createBufferSource();
  const band = context.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = note * 5;
  pick.buffer = pluckNoise;
  pick.connect(band).connect(envelope);
  pick.start(time);
  string.onended = () => { string.disconnect(); envelope.disconnect(); band.disconnect(); };
  return () => {
    const now = context.currentTime;
    envelope.gain.cancelScheduledValues(now);
    envelope.gain.setTargetAtTime(.0001, now, .008);
    string.stop(now + .045);
    pick.stop(now + .045);
  };
}

export function strum(chord, time, duration = 1.35) {
  const stops = voicing(chord).flatMap((fret, index) => fret < 0 ? [] :
    [pluck(tuning[index] + fret, time + index * .021, duration)]);
  return () => stops.forEach((stop) => stop());
}

export function tick(time, accent) {
  const oscillator = context.createOscillator();
  const envelope = context.createGain();
  oscillator.frequency.value = accent ? 1050 : 740;
  envelope.gain.setValueAtTime(.09, time);
  envelope.gain.exponentialRampToValueAtTime(.0001, time + .07);
  oscillator.connect(envelope).connect(output);
  oscillator.start(time);
  oscillator.stop(time + .075);
  oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
  return () => { oscillator.stop(context.currentTime); };
}
