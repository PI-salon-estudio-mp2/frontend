import { useEffect, useRef, useState } from 'react';
import type { ParticipanteVideo } from './gestorLlamada';

export interface AvisoLlamada {
  titulo: string;
  mensaje: string;
}

/**
 * US-09 · Aviso flotante cuando alguien entra o sale de la llamada (prototipo D-10 y D-10b).
 * Es visual: el lector de pantalla ya lo escucha en la región de anuncios de la sala.
 * Los que ya estaban al entrar no se anuncian.
 */
export function avisosEntreListas(antes: ParticipanteVideo[], ahora: ParticipanteVideo[]): AvisoLlamada[] {
  const idsAntes = new Set(antes.map((p) => p.peerId));
  const idsAhora = new Set(ahora.map((p) => p.peerId));
  const nombre = (p: ParticipanteVideo) => `@${p.username || 'participante'}`;
  // US-14 · Quien ya estaba y empieza o deja de compartir su pantalla.
  const presentaba = new Map(antes.map((p) => [p.peerId, !!p.presentando]));
  const empezaron = ahora.filter((p) => presentaba.has(p.peerId) && !presentaba.get(p.peerId) && p.presentando);
  const terminaron = ahora.filter((p) => presentaba.get(p.peerId) === true && !p.presentando);
  return [
    ...ahora.filter((p) => !idsAntes.has(p.peerId)).map((p) => ({
      titulo: `${nombre(p)} entró a la sala`,
      mensaje: 'Ya aparece en la cuadrícula de video.',
    })),
    ...antes.filter((p) => !idsAhora.has(p.peerId)).map((p) => ({
      titulo: `${nombre(p)} salió de la sala`,
      mensaje: 'Su recuadro ya no está en la cuadrícula.',
    })),
    ...empezaron.map((p) => ({
      titulo: `${nombre(p)} está presentando su pantalla`,
      mensaje: 'Su pantalla ocupa el recuadro principal.',
    })),
    ...terminaron.map((p) => ({
      titulo: `${nombre(p)} dejó de presentar`,
      mensaje: 'Todos vuelven a verse en la cuadrícula.',
    })),
  ];
}

export function useAvisosLlamada(participantes: ParticipanteVideo[], activo: boolean) {
  const [aviso, setAviso] = useState<{ aviso?: AvisoLlamada; version: number }>({ version: 0 });
  const anteriores = useRef<ParticipanteVideo[] | null>(null);

  useEffect(() => {
    if (!activo) {
      anteriores.current = null;
      return;
    }
    const antes = anteriores.current;
    anteriores.current = participantes;
    // La primera lista (los que ya estaban) no se anuncia.
    if (antes === null) return;
    const nuevos = avisosEntreListas(antes, participantes);
    if (nuevos.length > 0) setAviso((a) => ({ aviso: nuevos.at(-1), version: a.version + 1 }));
  }, [participantes, activo]);

  return aviso;
}
