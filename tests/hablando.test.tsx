import { describe, expect, it } from 'vitest';
import { DetectorHablando, MS_PARA_MARCAR, MS_PARA_QUITAR, UMBRAL_VOLUMEN, volumenRms } from '../src/features/video/hablando';

/** Pasa por el detector un volumen fijo durante `ms`, en pasos de 100 ms (como el hook). Devuelve el último resultado. */
function durante(d: DetectorHablando, desde: number, ms: number, volumen: number, silenciado = false) {
  let r = false;
  for (let t = desde; t <= desde + ms; t += 100) r = d.actualizar(volumen, t, silenciado);
  return r;
}

describe('quién está hablando', () => {
  it('calcula el volumen RMS: 0 es silencio', () => {
    expect(volumenRms(new Float32Array(256))).toBe(0);
    expect(volumenRms(Float32Array.from({ length: 256 }, (_, i) => (i % 2 ? -1 : 1)))).toBe(1);
  });

  it('la voz normal (≈ −35 dB) supera el umbral y el ruido de fondo (≈ −55 dB) no', () => {
    const onda = (amplitud: number) => Float32Array.from({ length: 512 }, (_, i) => amplitud * Math.sin(i / 5));
    expect(volumenRms(onda(0.025))).toBeGreaterThan(UMBRAL_VOLUMEN);
    expect(volumenRms(onda(0.0025))).toBeLessThan(UMBRAL_VOLUMEN);
  });

  it('marca a quien habla tras ~300 ms y en menos de 1 s', () => {
    const d = new DetectorHablando();
    expect(durante(d, 0, 200, 0.2)).toBe(false); // 0, 100 y 200 ms: todavía no
    expect(d.actualizar(0.2, 300)).toBe(true);
    expect(MS_PARA_MARCAR).toBeLessThan(1000);
  });

  it('no parpadea con un ruido corto', () => {
    const d = new DetectorHablando();
    expect(durante(d, 0, 200, 0.3)).toBe(false); // golpe de 200 ms
    expect(durante(d, 500, 500, 0)).toBe(false);
    expect(durante(d, 1100, 200, 0.3)).toBe(false); // otro golpe separado: vuelve a contar desde cero
  });

  it('las pausas entre palabras no quitan la marca; 1 s de silencio sí', () => {
    const d = new DetectorHablando();
    durante(d, 0, 400, 0.2);
    expect(d.hablando).toBe(true);
    expect(durante(d, 500, 600, 0)).toBe(true); // pausa de 0,6 s
    expect(durante(d, 1200, 300, 0.2)).toBe(true);
    expect(durante(d, 1600, MS_PARA_QUITAR - 200, 0)).toBe(true);
    expect(d.actualizar(0, 1500 + MS_PARA_QUITAR + 100)).toBe(false);
  });

  it('quien está silenciado nunca aparece hablando', () => {
    const d = new DetectorHablando();
    durante(d, 0, 400, 0.2);
    expect(d.actualizar(0.2, 500, true)).toBe(false);
    expect(durante(d, 600, 1000, 0.3, true)).toBe(false);
  });
});
