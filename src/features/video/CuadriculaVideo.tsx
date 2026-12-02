import type { ReactNode } from 'react';
import { Avatar } from '../auth/Avatar';
import { RecuadroVideo } from './RecuadroVideo';
import type { Llamada } from './SalaVideo';

interface CuadriculaVideoProps {
  llamada: Llamada;
  yo: { username: string; avatar: string };
  sala: { id: string; nombre: string };
  miAvatar: ReactNode;
}

const iniciales = (username: string) => username.slice(0, 2).toUpperCase() || '?';

/** US-12 · Mi recuadro y el de cada participante de la llamada. */
export function CuadriculaVideo({ llamada, yo, miAvatar }: CuadriculaVideoProps) {
  const { medios, participantes, reintentarPeer } = llamada;
  return (
    <div className="mt-4 flex flex-wrap justify-center gap-4">
      <RecuadroVideo
        esPropio
        username={yo.username}
        stream={medios.stream}
        camara={medios.camara}
        microfono={medios.microfono}
        sinVideo={miAvatar}
        textoSinVideo={medios.stream ? 'Cámara apagada' : 'Solo con el chat'}
        className="w-full sm:w-[calc(50%-0.5rem)]"
      />
      {participantes.map((p) => (
        <RecuadroVideo
          key={p.peerId}
          username={p.username}
          stream={p.stream}
          camara={p.camara}
          microfono={p.microfono}
          estado={p.estado}
          sinVideo={<Avatar id={p.avatar} iniciales={iniciales(p.username)} className="size-20 text-2xl" />}
          textoSinVideo="Cámara apagada"
          onReintentar={() => reintentarPeer(p.peerId)}
          className="w-full sm:w-[calc(50%-0.5rem)]"
        />
      ))}
    </div>
  );
}
