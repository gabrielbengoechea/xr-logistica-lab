// Sonido sintetizado con Web Audio (sin archivos): motor eléctrico, bocina, alarma de retroceso, avisos y confirmaciones.
// Arranca con el primer gesto del usuario (los navegadores bloquean el audio hasta entonces).

export function crearSonido() {
  let ctx = null, master = null, motor = null, motorGain = null, hyd = null, hydGain = null;
  let activo = true, reversaT = 0;

  function iniciar() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = activo ? 0.5 : 0; master.connect(ctx.destination);
    // motor eléctrico: zumbido de dos osciladores que sube con la velocidad
    motor = [ctx.createOscillator(), ctx.createOscillator()];
    motor[0].type = 'sawtooth'; motor[1].type = 'triangle';
    const filtro = ctx.createBiquadFilter(); filtro.type = 'lowpass'; filtro.frequency.value = 900;
    motorGain = ctx.createGain(); motorGain.gain.value = 0;
    motor.forEach((o) => { o.connect(filtro); o.start(); });
    filtro.connect(motorGain); motorGain.connect(master);
    // bomba hidráulica
    hyd = ctx.createOscillator(); hyd.type = 'square'; hyd.frequency.value = 118;
    const fh = ctx.createBiquadFilter(); fh.type = 'bandpass'; fh.frequency.value = 400; fh.Q.value = 2;
    hydGain = ctx.createGain(); hydGain.gain.value = 0;
    hyd.connect(fh); fh.connect(hydGain); hydGain.connect(master); hyd.start();
  }
  for (const ev of ['pointerdown', 'keydown', 'touchstart']) addEventListener(ev, iniciar, { passive: true });

  function tono(frecs, dur, tipo = 'sine', vol = 0.25, retardo = 0) {
    if (!ctx || !activo) return;
    const t0 = ctx.currentTime + retardo;
    for (const f of frecs) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = tipo; o.frequency.value = f;
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
      g.gain.setValueAtTime(vol, t0 + dur - 0.04); g.gain.linearRampToValueAtTime(0, t0 + dur);
      o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.02);
    }
  }

  return {
    iniciar,
    get activo() { return activo; },
    set activo(v) { activo = v; if (master) master.gain.value = v ? 0.5 : 0; },
    actualizar(dt, { kmh = 0, encendido = false, hidraulica = false, reversa = false } = {}) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const base = encendido ? 0.025 + Math.min(1, kmh / 11) * 0.08 : 0;
      motorGain.gain.setTargetAtTime(base, t, 0.08);
      motor[0].frequency.setTargetAtTime(70 + kmh * 18, t, 0.1);
      motor[1].frequency.setTargetAtTime(140 + kmh * 36, t, 0.1);
      hydGain.gain.setTargetAtTime(hidraulica && encendido ? 0.05 : 0, t, 0.05);
      // alarma de retroceso: pitido cada 0,9 s mientras se mueve en reversa
      if (reversa && kmh > 0.3) { reversaT -= dt; if (reversaT <= 0) { tono([1180], 0.32, 'square', 0.07); reversaT = 0.9; } }
      else reversaT = 0;
    },
    bocina() { tono([392, 494], 0.45, 'square', 0.12); },
    aviso() { tono([880], 0.12, 'sine', 0.2); tono([880], 0.12, 'sine', 0.2, 0.18); },
    critico() { tono([330], 0.35, 'sawtooth', 0.16); tono([247], 0.5, 'sawtooth', 0.16, 0.36); },
    ok() { tono([660], 0.1, 'sine', 0.18); tono([990], 0.18, 'sine', 0.18, 0.1); },
    golpe() { tono([90], 0.18, 'triangle', 0.35); },
  };
}
