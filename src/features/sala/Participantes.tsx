import { useId } from 'react';
import { Icon } from '../../components/ui/Icon';
import { Avatar } from '../auth/Avatar';
import type { UsuarioConectado } from '../tiempo-real/contrato';
import type { EstadoMedios } from '../video/contratoVideo';

interface ParticipantesProps {
  presentes: UsuarioConectado[];
  miUid: string;
  anfitrionUid: string;
  /** US-09 · Cámara y micrófono de quienes están en el video (por uid). */
  medios?: Map<string, EstadoMedios>;
  /** Uids de quienes están hablando ahora. */
  hablando?: ReadonlySet<string>;
}

/** Lista de quienes están conectados ahora en la sala (US-10). El anfitrión y «tú» van primero. */
export function Participantes({ presentes, miUid, anfitrionUid, medios, hablando }: ParticipantesProps) {
  const idTitulo = useId();
  const ordenados = [...presentes].sort((a, b) => {
    const peso = (u: UsuarioConectado) => (u.uid === anfitrionUid ? 0 : u.uid === miUid ? 1 : 2);
    return peso(a) - peso(b) || a.username.localeCompare(b.username, 'es');
  });

  return (
    <section aria-labelledby={idTitulo} className="rounded-card border border-line bg-surface p-5">
      <h2 id={idTitulo} className="text-lg font-bold text-ink">
        Participantes <span className="font-normal text-muted">({presentes.length} {presentes.length === 1 ? 'conectado' : 'conectados'})</span>
      </h2>
      {ordenados.length === 0 ? (
        <p className="mt-3 text-muted">Cargando participantes…</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {ordenados.map((u) => (
            <li key={u.uid} className="flex items-center gap-3">
              <Avatar id={u.avatar} iniciales={u.username.slice(0, 2).toUpperCase()} className="size-8 text-sm" />
              {/* El nombre nunca se parte: va en una línea y, si no cabe, termina en «…» (completo en title y
                  para el lector). «(tú)» y «Anfitrión» van juntos y, si falta espacio, bajan debajo del nombre. */}
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span title={`@${u.username}`} className="max-w-full min-w-0 truncate font-bold text-ink">@{u.username}</span>
                {' '}
                {(u.uid === miUid || u.uid === anfitrionUid) && (
                  <span className="flex shrink-0 items-center gap-2 whitespace-nowrap">
                    {u.uid === miUid && <span className="text-muted">(tú)</span>}
                    {u.uid === miUid && u.uid === anfitrionUid && ' '}
                    {u.uid === anfitrionUid && (
                      <span className="rounded-full bg-primary-50 px-2 py-0.5 text-xs font-bold text-primary-700 ring-1 ring-primary-200">
                        Anfitrión
                      </span>
                    )}
                  </span>
                )}
              </span>
              <EstadoMediosParticipante medios={medios?.get(u.uid)} hablando={!!hablando?.has(u.uid)} />
              <span className="sr-only">, conectado</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Íconos de micrófono y cámara apagados (con texto para el lector de pantalla). */
function EstadoMediosParticipante({ medios, hablando }: { medios?: EstadoMedios; hablando: boolean }) {
  const habla = hablando && !!medios?.microfono;
  if (!medios || (medios.camara && medios.microfono && !habla)) return null;
  return (
    <span className="flex shrink-0 items-center gap-1 text-muted">
      {habla && <Icon name="volume" className="size-4 text-primary-700" />}
      {!medios.microfono && <Icon name="micOff" className="size-4" />}
      {!medios.camara && <Icon name="videoOff" className="size-4" />}
      <span className="sr-only">
        {[habla && ', hablando', !medios.microfono && ', micrófono apagado', !medios.camara && ', cámara apagada'].filter(Boolean).join('')}
      </span>
    </span>
  );
}
