let ctx = null, master = null, enabled = null;

function readPref() {
  if (enabled === null) {
    try { enabled = localStorage.getItem('bday:sound') !== '0'; } catch { enabled = true; }
  }
  return enabled;
}

function init() {
  if (typeof window === 'undefined') return false;
  readPref();
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return true;
}

function tone(freq, dur, type = 'sine', vol = 0.14, delay = 0) {
  if (!readPref() || !init()) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}

export const sound = {
  get on() { if (typeof window === 'undefined') return true; return readPref(); },
  toggle() {
    enabled = !readPref();
    try { localStorage.setItem('bday:sound', enabled ? '1' : '0'); } catch {}
    if (enabled) tone(880, 0.1, 'sine', 0.1);
    return enabled;
  },
  flap() { tone(950 + Math.random() * 450, 0.035, 'square', 0.04); },
  good() { tone(523, 0.12, 'sine', 0.13); tone(784, 0.14, 'sine', 0.11, 0.09); tone(1047, 0.2, 'sine', 0.09, 0.18); },
  bad() { tone(233, 0.16, 'triangle', 0.09); tone(185, 0.2, 'triangle', 0.07, 0.07); },
  unlock() { tone(880, 0.09, 'sine', 0.1); tone(1175, 0.16, 'sine', 0.1, 0.08); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.4, 'sine', 0.11, i * 0.11)); tone(262, 0.9, 'triangle', 0.05, 0.1); },
};