import { useEffect, useRef, useState } from 'react';

/**
 * Volumen (RMS de 0 a 1) desde el que se considera que hay voz: 0,01 ≈ −40 dB, la voz normal en un
 * micrófono de portátil. Con 0,04 solo se marcaba hablando duro. El ruido de fondo queda por debajo
 * (el navegador ya le aplica supresión de ruido) y los 300 ms seguidos evitan falsos positivos.
 */
export const UMBRAL_VOLUMEN = 0.01;
/** Tiempo seguido con voz para marcar a alguien como «hablando» (evita parpadeos con ruidos cortos). */
export const MS_PARA_MARCAR = 300;
/** Tiempo de silencio para quitar la marca (las pausas entre palabras no la quitan). */
export const MS_PARA_QUITAR = 1000;
/** Pausa máxima dentro de los primeros 300 ms que todavía cuenta como la misma frase. */
const PAUSA_TOLERADA_MS = 150;
const CADA_MS = 100;

/**
 * Volumen RMS (0 a 1) de una muestra de `AnalyserNode.getFloatTimeDomainData` (de −1 a 1, silencio = 0).
 * Se usa la versión en decimales: la de bytes solo distingue pasos de 0,008 y la voz baja se perdía.
 */
export function volumenRms(muestras: ArrayLike<number>): number {
  if (!muestras.length) return 0;
  let suma = 0;
  for (let i = 0; i < muestras.length; i++) suma += muestras[i] * muestras[i];
  return Math.sqrt(suma / muestras.length);
}

/**
 * Decide si una persona está hablando a partir de su volumen en el tiempo: se marca tras unos 300 ms
 * con voz y se quita tras 1 s de silencio. Quien está silenciado nunca aparece hablando.
 */
export class DetectorHablando {
  private inicioVoz: number | null = null;
  private ultimaVoz = Number.NEGATIVE_INFINITY;
  hablando = false;

  actualizar(volumen: number, ahora: number, silenciado = false): boolean {
    if (silenciado) {
      this.inicioVoz = null;
      this.ultimaVoz = Number.NEGATIVE_INFINITY;
      this.hablando = false;
      return false;
    }
    if (volumen >= UMBRAL_VOLUMEN) {
      if (this.inicioVoz === null || ahora - this.ultimaVoz > PAUSA_TOLERADA_MS) {
        if (!this.hablando) this.inicioVoz = ahora;
      }
      this.ultimaVoz = ahora;
      if (!this.hablando && this.inicioVoz !== null && ahora - this.inicioVoz >= MS_PARA_MARCAR) this.hablando = true;
    } else if (this.hablando && ahora - this.ultimaVoz >= MS_PARA_QUITAR) {
      this.hablando = false;
      this.inicioVoz = null;
    }
    return this.hablando;
  }
}

export interface FuenteAudio {
  /** «yo» o el peerId del participante. */
  id: string;
  stream: MediaStream | null;
  silenciado: boolean;
}

const NADIE: ReadonlySet<string> = new Set();

type ConstructorAudio = typeof AudioContext;

/**
 * Quién está hablando ahora, con Web Audio (un AnalyserNode por cada audio). Solo cambia el estado
 * cuando cambia el conjunto, para no volver a pintar la sala diez veces por segundo. No anuncia nada
 * al lector de pantalla: con varias personas sería muy ruidoso.
 */
export function useHablando(fuentes: FuenteAudio[]): ReadonlySet<string> {
  const [hablando, setHablando] = useState<ReadonlySet<string>>(NADIE);
  const actuales = useRef(fuentes);
  actuales.current = fuentes;
  // Se arma de nuevo solo cuando cambia algún stream (no cuando alguien se silencia).
  const clave = fuentes
    .filter((f) => f.stream && f.stream.getAudioTracks().length > 0)
    .map((f) => `${f.id}:${f.stream!.id}`)
    .join('|');

  useEffect(() => {
    const global = globalThis as unknown as { AudioContext?: ConstructorAudio; webkitAudioContext?: ConstructorAudio };
    const Contexto = global.AudioContext ?? global.webkitAudioContext;
    const conAudio = actuales.current.filter((f) => f.stream && f.stream.getAudioTracks().length > 0);
    if (!Contexto || !clave || conAudio.length === 0) {
      setHablando(NADIE);
      return;
    }

    let contexto: AudioContext;
    try {
      contexto = new Contexto();
    } catch {
      return;
    }
    // Si se entró sin un toque (entrada directa), el navegador deja el audio en pausa hasta el primero.
    const reanudar = () => { if (contexto.state === 'suspended') void contexto.resume().catch(() => undefined); };
    reanudar();
    document.addEventListener('pointerdown', reanudar);
    document.addEventListener('keydown', reanudar);

    const nodos = conAudio.flatMap((f) => {
      try {
        const fuente = contexto.createMediaStreamSource(f.stream!);
        const analizador = contexto.createAnalyser();
        analizador.fftSize = 512;
        fuente.connect(analizador);
        return [{ id: f.id, fuente, analizador, muestras: new Float32Array(analizador.fftSize), detector: new DetectorHablando() }];
      } catch {
        return [];
      }
    });

    let anterior = '';
    const intervalo = window.setInterval(() => {
      const ahora = performance.now();
      const silenciados = new Set(actuales.current.filter((f) => f.silenciado).map((f) => f.id));
      const activos: string[] = [];
      for (const n of nodos) {
        n.analizador.getFloatTimeDomainData(n.muestras);
        if (n.detector.actualizar(volumenRms(n.muestras), ahora, silenciados.has(n.id))) activos.push(n.id);
      }
      const nuevo = activos.join('|');
      if (nuevo !== anterior) {
        anterior = nuevo;
        setHablando(activos.length ? new Set(activos) : NADIE);
      }
    }, CADA_MS);

    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener('pointerdown', reanudar);
      document.removeEventListener('keydown', reanudar);
      nodos.forEach((n) => n.fuente.disconnect());
      void contexto.close().catch(() => undefined);
      setHablando(NADIE);
    };
  }, [clave]);

  return hablando;
}
