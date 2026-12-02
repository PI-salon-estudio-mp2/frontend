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
  return [
    ...ahora.filter((p) => !idsAntes.has(p.peerId)).map((p) => ({
      titulo: `${nombre(p)} entró a la sala`,
      mensaje: 'Ya aparece en la cuadrícula de video.',
    })),
    ...antes.filter((p) => !idsAhora.has(p.peerId)).map((p) => ({
      titulo: `${nombre(p)} salió de la sala`,
      mensaje: 'Su recuadro ya no está en la cuadrícula.',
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
