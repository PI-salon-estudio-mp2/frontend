import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Icon } from '../../components/ui/Icon';
import { Spinner } from '../../components/ui/Spinner';
import { Avatar } from '../auth/Avatar';
import { AvisoExitoSala } from '../salas/AvisoExitoSala';
import { mensajeDeError } from '../tiempo-real/contrato';
import { AVATAR_RECUADRO, CuadriculaVideo } from './CuadriculaVideo';
import { MenuDiseno } from './MenuDiseno';
import { TEXTOS_PANTALLA, TEXTOS_SIN_MEDIOS } from './medios';
import { useAvisosLlamada } from './useAvisosLlamada';
import type { useLlamada } from './useLlamada';

export type Llamada = ReturnType<typeof useLlamada>;

interface SalaVideoProps {
  llamada: Llamada;
  /** Mi nombre de usuario y avatar (de la presencia de la sala). */
  yo: { username: string; avatar: string };
  sala: { id: string; nombre: string };
  /** Muestra el aviso «ID copiado» de la sala (null si falló). */
  notificarCopia?: (id: string | null) => void;
  /** Celular: los controles van en una barra fija abajo (la sala la dibuja), no dentro del video. */
  controlesFuera?: boolean;
}

const iniciales = (username: string) => username.slice(0, 2).toUpperCase() || '?';

/** Mueve el foco al título del panel cuando cambia (lo anuncia el lector de pantalla). */
function useFocoAlCambiar(clave: string) {
  const titulo = useRef<HTMLHeadingElement>(null);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) { primera.current = false; return; }
    titulo.current?.focus();
  }, [clave]);
  return titulo;
}

/**
 * US-12 · Sección «Video» de la sala. Antes de entrar explica para qué se usan la cámara y el
 * micrófono; si el navegador los bloquea explica cómo habilitarlos, y siempre se puede seguir solo
 * con el chat. Ya dentro, muestra la cuadrícula (US-09) y los controles.
 */
export function SalaVideo({ llamada, yo, sala, notificarCopia, controlesFuera = false }: SalaVideoProps) {
  const { fase } = llamada;
  const titulo = useFocoAlCambiar(fase.fase);
  const miAvatar = <Avatar id={yo.avatar} iniciales={iniciales(yo.username)} className={AVATAR_RECUADRO} />;
  // Antes de entrar el recuadro es grande también en celular: avatar grande.
  const miAvatarPrevio = <Avatar id={yo.avatar} iniciales={iniciales(yo.username)} className="size-20 text-2xl" />;

  if (fase.fase === 'preparando') {
    return (
      <p className="mb-6 flex items-center gap-3 text-muted"><Spinner className="size-5" />Preparando el video…</p>
    );
  }

  if (fase.fase === 'previa' || fase.fase === 'pidiendo' || fase.fase === 'sin-medios') {
    const textoPropio = fase.fase === 'sin-medios' && fase.motivo === 'denegado'
      ? 'Sin permiso para usar la cámara'
      : 'Tu cámara todavía está apagada';
    return (
      <Card className="mb-6 grid items-center gap-6 p-5! sm:p-6! lg:grid-cols-2 lg:gap-10">
        <RecuadroPrevio username={yo.username} texto={textoPropio} avatar={miAvatarPrevio} />
        <div>
          {fase.fase === 'previa' && <AntesDeEntrar llamada={llamada} titulo={titulo} />}
          {fase.fase === 'pidiendo' && <EsperandoPermiso llamada={llamada} titulo={titulo} />}
          {fase.fase === 'sin-medios' && <SinMedios llamada={llamada} titulo={titulo} motivo={fase.motivo} />}
        </div>
      </Card>
    );
  }

  return (
    <EnLlamada llamada={llamada} yo={yo} sala={sala} notificarCopia={notificarCopia} controlesFuera={controlesFuera} miAvatar={miAvatar} titulo={titulo} />
  );
}

function RecuadroPrevio({ username, texto, avatar }: { username: string; texto: string; avatar: ReactNode }) {
  return (
    <div className="relative grid aspect-video place-items-center overflow-hidden rounded-2xl bg-ink p-4 text-center text-white">
      <div className="flex flex-col items-center gap-3">
        {avatar}
        <p className="text-sm text-white/80">{texto}</p>
      </div>
      <p className="absolute bottom-3 left-3 rounded-lg bg-ink/85 px-2.5 py-1 text-sm font-bold">@{username} (tú)</p>
    </div>
  );
}

type PanelProps = { llamada: Llamada; titulo: React.RefObject<HTMLHeadingElement | null> };

function AntesDeEntrar({ llamada, titulo }: PanelProps) {
  return (
    <>
      <h2 ref={titulo} tabIndex={-1} className="text-xl font-bold text-ink outline-none">Antes de entrar al video</h2>
      <p className="mt-3 text-muted">
        Para que tu grupo te vea y te escuche, la sala usa tu cámara y tu micrófono. Tu navegador te va a pedir permiso.
      </p>
      <ul className="mt-4 space-y-3 text-ink">
        <li className="flex gap-3"><Icon name="video" className="mt-0.5 size-5 shrink-0 text-primary-700" />Tu video se ve en tu recuadro y en el de los demás.</li>
        <li className="flex gap-3"><Icon name="mic" className="mt-0.5 size-5 shrink-0 text-primary-700" />Puedes silenciarte o apagar la cámara cuando quieras.</li>
        <li className="flex gap-3"><Icon name="chat" className="mt-0.5 size-5 shrink-0 text-primary-700" />Si prefieres, entra solo con el chat.</li>
      </ul>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button onClick={() => void llamada.activarMedios()}><Icon name="video" />Activar cámara y micrófono</Button>
        <Button variant="secondary" onClick={llamada.soloChat}><Icon name="chat" />Entrar solo con el chat</Button>
      </div>
    </>
  );
}

function EsperandoPermiso({ llamada, titulo }: PanelProps) {
  return (
    <>
      <h2 ref={titulo} tabIndex={-1} className="flex items-center gap-3 text-xl font-bold text-ink outline-none">
        <Spinner className="size-7" />
        Esperando tu permiso…
      </h2>
      <p className="mt-3 text-muted">Pulsa «Permitir» en el aviso del navegador. Aparece arriba, junto a la barra de direcciones.</p>
      <p className="mt-3 text-sm text-muted">Si no lo ves, revisa que esta ventana esté al frente.</p>
      <div className="mt-6">
        <Button variant="secondary" onClick={llamada.cancelar}>Cancelar</Button>
      </div>
    </>
  );
}

function SinMedios({ llamada, titulo, motivo }: PanelProps & { motivo: keyof typeof TEXTOS_SIN_MEDIOS }) {
  const textos = TEXTOS_SIN_MEDIOS[motivo];
  return (
    <>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-danger-50">
          <Icon name="lock" className="size-5 text-danger-700" />
        </span>
        <h2 ref={titulo} tabIndex={-1} className="text-xl font-bold text-ink outline-none">{textos.titulo}</h2>
      </div>
      <p className="mt-3 text-muted">{textos.detalle}</p>
      {motivo === 'denegado' && (
        <ol className="mt-4 space-y-2 text-ink">
          {[
            'Pulsa el candado que está a la izquierda de la dirección de la página.',
            'En «Cámara» y «Micrófono», elige «Permitir».',
            'Vuelve aquí y pulsa «Reintentar».',
          ].map((paso, i) => (
            <li key={paso} className="flex gap-3">
              <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-primary-50 text-sm font-bold text-primary-700">{i + 1}</span>
              <span><span className="sr-only">Paso {i + 1}: </span>{paso}</span>
            </li>
          ))}
        </ol>
      )}
      <div className="mt-4">
        <Alert title="¿No tienes cámara o no quieres usarla?">
          Puedes seguir en la sala solo con el chat y activar la cámara después.
        </Alert>
      </div>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button onClick={() => void llamada.activarMedios()}><Icon name="refresh" />Reintentar</Button>
        <Button variant="secondary" onClick={llamada.soloChat}><Icon name="chat" />Seguir solo con el chat</Button>
      </div>
    </>
  );
}

function EnLlamada({ llamada, yo, sala, notificarCopia, controlesFuera, miAvatar, titulo }: SalaVideoProps & PanelProps & { miAvatar: ReactNode }) {
  const { fase, medios, participantes } = llamada;
  const idTitulo = useId();
  const total = participantes.length + 1;
  // Mientras entra directo con cámara (todavía sin stream) no es «solo con el chat».
  const soloChat = !medios.stream && llamada.dentro;
  const avisos = useAvisosLlamada(participantes, fase.fase === 'en-llamada');
  // Issue #61 · El aviso de que el navegador no permite compartir pantalla se explica una sola vez y se puede cerrar.
  const [avisoSinSoporteCerrado, setAvisoSinSoporteCerrado] = useState(false);

  return (
    <section aria-labelledby={idTitulo} className="mb-6 flex flex-col lg:h-[calc(100dvh-11rem)] lg:min-h-[28rem] rounded-card border border-line bg-surface p-5 shadow-[0_1px_2px_rgba(27,31,59,0.06),0_8px_24px_-12px_rgba(27,31,59,0.12)]">
      <h2 id={idTitulo} ref={titulo} tabIndex={-1} className="text-lg font-bold text-ink outline-none">
        Video <span className="font-normal text-muted">· {total} en la sala</span>
      </h2>

      {fase.fase === 'error' && (
        <div className="mt-4">
          <Alert
            tone="danger"
            title="El video no está disponible ahora"
            actions={<Button variant="secondary" onClick={llamada.reintentarLlamada}><Icon name="refresh" />Reintentar</Button>}
          >
            {mensajeDeError(fase.error)}
          </Alert>
        </div>
      )}

      {soloChat && fase.fase !== 'error' && (
        <div className="mt-4 space-y-4">
          <Alert title="Estás en la sala solo con el chat">
            Los demás no te ven ni te escuchan. Tú sí ves y escuchas a los demás.
          </Alert>
          {/* Secundario: en la sala el único botón principal es «Enviar» del chat (prototipo D-12 y M-12). */}
          <Button variant="secondary" size="sm" onClick={() => void llamada.activarMedios()}><Icon name="video" />Activar cámara y micrófono</Button>
        </div>
      )}

      {fase.fase === 'entrando' && (
        <p className="mt-4 flex items-center gap-3 text-muted"><Spinner className="size-5" />Entrando al video…</p>
      )}

      {/* US-14 · Quién está presentando, en una línea para no quitarle alto al video.
          Quien presenta lo ve en su recuadro («Estás presentando tu pantalla»), no aquí (#60). */}
      {!llamada.presentando && llamada.presentador && (
        <p className="mt-1 flex items-center gap-2 text-sm font-bold text-primary-700">
          <Icon name="screen" className="size-4 shrink-0" />
          {`@${llamada.presentador.username || 'participante'} está presentando su pantalla`}
        </p>
      )}
      {/* #61 · Sin soporte (casi todos los celulares): no hay botón de compartir; se explica aquí, una vez. */}
      {llamada.soportaCompartir === false && !!medios.stream && !avisoSinSoporteCerrado && (
        <div className="mt-4">
          <Alert
            title="Compartir pantalla no está disponible aquí"
            actions={<Button variant="secondary" size="sm" onClick={() => setAvisoSinSoporteCerrado(true)}>Entendido</Button>}
          >
            {TEXTOS_PANTALLA['no-soportado']}
          </Alert>
        </div>
      )}

      {fase.fase !== 'error' && (
        <CuadriculaVideo llamada={llamada} yo={yo} sala={sala} miAvatar={miAvatar} notificarCopia={notificarCopia} />
      )}

      {!controlesFuera && <ControlesLlamada llamada={llamada} className="mt-4 shrink-0" />}
      <AvisoExitoSala aviso={avisos.aviso} version={avisos.version} silencioso />
    </section>
  );
}

/**
 * Silenciar / Activar micrófono, Apagar / Encender cámara y Compartir pantalla. Apagado = botón oscuro,
 * para que se note de un vistazo. El texto dice la acción y cambia con el estado; por eso no lleva
 * aria-pressed (un botón de alternar debe tener un nombre fijo): el lector lee la acción y la región de
 * estado anuncia «Micrófono silenciado», «Cámara apagada» o «Estás presentando tu pantalla» al cambiar.
 * Cada botón lleva `title`: su nombre o descripción al pasar el mouse (#59), también el de compartir cuando
 * en ventana angosta es solo el ícono.
 * US-14 · Si no se puede compartir (sin cámara o alguien más presenta) el botón queda deshabilitado y la
 * razón se lee debajo. Si el navegador no lo permite (casi todos los celulares) el botón no se muestra y
 * la sala lo explica una sola vez (#61). En celular el botón es solo el ícono (el texto queda para el
 * lector de pantalla). Mientras se presenta la cámara no se usa: su botón dice «Cámara en pausa» (#64).
 */
export function ControlesLlamada({ llamada, className = '' }: { llamada: Llamada; className?: string }) {
  const { medios } = llamada;
  const idExplicacion = useId();
  const presentando = !!llamada.presentando;
  const sinSoporte = llamada.soportaCompartir === false;
  // Deshabilitado: la razón (sin cámara, otro presenta) o, mientras presento, por qué no se usa la cámara.
  const explicacion = presentando
    ? 'Mientras compartes tu pantalla, tu cámara no se usa.'
    : sinSoporte ? undefined : llamada.sinPantalla;
  const sinCompartir = !presentando && !!llamada.sinPantalla;
  const aviso = llamada.avisoCamara ?? llamada.avisoMicrofono ?? llamada.avisoPantalla;
  const anuncio = [
    medios.stream ? `${medios.microfono ? 'Micrófono activado' : 'Micrófono silenciado'}. ${medios.camara ? 'Cámara encendida' : 'Cámara apagada'}.` : '',
    presentando ? 'Estás presentando tu pantalla.' : '',
    !presentando && llamada.presentador ? `@${llamada.presentador.username || 'participante'} está presentando su pantalla.` : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={`flex flex-wrap justify-center gap-2 sm:gap-3 max-sm:[&>button]:px-3 ${className}`}>
      <Button
        variant={medios.microfono ? 'secondary' : 'dark'}
        onClick={llamada.alternarMicrofono}
        title={medios.microfono ? 'Silenciar micrófono' : 'Activar micrófono'}
      >
        <Icon name={medios.microfono ? 'mic' : 'micOff'} />
        {medios.microfono ? 'Silenciar' : 'Activar micrófono'}
      </Button>
      <Button
        variant={medios.camara ? 'secondary' : 'dark'}
        onClick={llamada.alternarCamara}
        disabled={presentando}
        aria-describedby={presentando ? idExplicacion : undefined}
        title={presentando ? 'Mientras presentas, tu cámara no se usa' : medios.camara ? 'Apagar cámara' : 'Encender cámara'}
      >
        <Icon name={medios.camara ? 'video' : 'videoOff'} />
        {presentando ? 'Cámara en pausa' : medios.camara ? 'Apagar cámara' : 'Encender cámara'}
      </Button>
      {!sinSoporte && (
        <Button
          variant="secondary"
          onClick={() => void (presentando ? llamada.dejarDeCompartir() : llamada.compartirPantalla())}
          disabled={sinCompartir}
          aria-describedby={explicacion ? idExplicacion : undefined}
          title={presentando ? 'Dejar de compartir y volver a tu cámara' : 'Compartir tu pantalla con la sala'}
        >
          <Icon name={presentando ? 'screenOff' : 'screen'} />
          <span className="sr-only sm:not-sr-only">{presentando ? 'Dejar de compartir' : 'Compartir pantalla'}</span>
        </Button>
      )}
      <MenuDiseno />
      {explicacion && <p id={idExplicacion} className="w-full text-center text-sm text-muted">{explicacion}</p>}
      <p role="alert" className="w-full text-center text-sm font-bold text-danger-700 empty:hidden">{aviso}</p>
      {/* Va con los botones: así se anuncia aunque en celular la pestaña Video esté oculta. */}
      <p role="status" className="sr-only">{anuncio}</p>
    </div>
  );
}
