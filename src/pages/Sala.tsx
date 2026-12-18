import { useEffect, useId, useRef, useState, type CSSProperties, type HTMLAttributes } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { Alert } from '../components/ui/Alert';
import { Button, ButtonLink } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Icon } from '../components/ui/Icon';
import { PageHeader } from '../components/ui/PageHeader';
import { PantallaCarga } from '../components/ui/PantallaCarga';
import { useAuth } from '../features/auth/AuthContext';
import { Chat } from '../features/sala/Chat';
import { Participantes } from '../features/sala/Participantes';
import { contarNoLeidos, idPanel, idPestana, PestanasSala, type Pestana } from '../features/sala/PestanasSala';
import { useAnunciosSala } from '../features/sala/useAnunciosSala';
import { AvisoExitoSala, avisoIdCopiado, avisoNombreActualizado } from '../features/salas/AvisoExitoSala';
import { mensajeDeError, normalizarIdSala, type SalaEnVivo } from '../features/tiempo-real/contrato';
import { EstadoConexion } from '../features/tiempo-real/EstadoConexion';
import { useSalaEnVivo } from '../features/tiempo-real/useSalaEnVivo';
import { ControlesLlamada, SalaVideo } from '../features/video/SalaVideo';
import { useLlamada } from '../features/video/useLlamada';
import { useAltoBarraFija } from '../hooks/useAltoBarraFija';
import { useEsComputador } from '../hooks/useEsComputador';
import { usePageTitle } from '../hooks/usePageTitle';
import { RUTAS, rutaEditarSala } from '../routes/rutas';

export function Sala() {
  const { id = '' } = useParams();
  const { estado } = useAuth();
  if (estado.status !== 'autenticado') return null;
  const roomId = normalizarIdSala(id);
  return <InteriorSala key={`${estado.user.uid}:${roomId}`} id={roomId} miUid={estado.user.uid} />;
}

/** 99rem de página = 1110 px de video + su marco + separación + chat de 22,5rem. */
const COLUMNAS_LLAMADA = 'lg:grid-cols-[minmax(0,1fr)_18rem] min-[99rem]:grid-cols-[minmax(0,1fr)_22.5rem]';

/**
 * Interior de la sala: se entra validando el ID en el servidor de tiempo real (US-08) y
 * tiene cuatro zonas: video (US-09/US-12), chat (US-10/US-11), participantes y datos de la sala.
 */
function InteriorSala({ id, miUid }: { id: string; miUid: string }) {
  const { estado, mensajes, presentes, conexion, enviar, reintentar, reconectar, anteriores, cargarAnteriores, sesion } = useSalaEnVivo(id);
  const llamada = useLlamada(id, sesion, miUid);
  const yo = presentes.find((u) => u.uid === miUid) ?? { username: '', avatar: '' };
  // Hasta que elige cómo entrar al video solo se ve ese paso (prototipo D-01 a D-03).
  const eligiendo = !llamada.dentro;
  // US-09 · Cámara y micrófono de cada uno en la lista de participantes.
  const mediosPorUid = new Map(llamada.participantes.map((p) => [p.uid, { camara: p.camara, microfono: p.microfono }]));
  if (llamada.dentro) mediosPorUid.set(miUid, { camara: llamada.medios.camara, microfono: llamada.medios.microfono });
  // Quién habla, por uid, para la lista de participantes.
  const hablandoPorUid = new Set(llamada.participantes.filter((p) => llamada.hablando.has(p.peerId)).map((p) => p.uid));
  if (llamada.hablando.has('yo')) hablandoPorUid.add(miUid);
  // Celular: pestañas Video · Chat · Participantes; computador: video y chat lado a lado (sin pestañas).
  const esComputador = useEsComputador();
  const pestanas = !esComputador && llamada.dentro;
  // Alto real de la barra fija de abajo (0 si no está fija): el contenido deja ese espacio libre al final.
  const [altoBarra, referenciaBarra] = useAltoBarraFija();
  const [pestana, setPestana] = useState<Pestana>('video');
  const base = useId();
  // Quien entra solo con el chat empieza en la pestaña Chat.
  const [vioEntrada, setVioEntrada] = useState(false);
  if (llamada.dentro && !vioEntrada) {
    setVioEntrada(true);
    if (!llamada.medios.stream) setPestana('chat');
  }
  // «Chat (2)»: mensajes de los demás que llegaron mientras no se veía el chat.
  const ultimoId = mensajes.at(-1)?.id ?? null;
  const chatVisible = !pestanas || pestana === 'chat';
  const [vistoHasta, setVistoHasta] = useState<string | null>(ultimoId);
  if (chatVisible && vistoHasta !== ultimoId) setVistoHasta(ultimoId);
  const noLeidos = chatVisible ? 0 : contarNoLeidos(mensajes, vistoHasta, miUid);
  /** Props de cada panel: en celular son pestañas (las otras quedan ocultas, sin cortar el video). */
  const panel = (p: Pestana): HTMLAttributes<HTMLDivElement> => (pestanas
    ? { role: 'tabpanel', id: idPanel(base, p), 'aria-labelledby': idPestana(base, p), hidden: pestana !== p }
    : {});
  const anuncios = useAnunciosSala(mensajes, presentes, miUid, estado.fase === 'lista');
  const { state } = useLocation();
  const navigate = useNavigate();
  const titulo = estado.fase === 'lista' ? estado.sala.nombre : 'Sala de estudio';
  usePageTitle(titulo);
  // #40 · Copiar el ID confirma con el mismo aviso flotante que en Mis salas.
  const [copia, setCopia] = useState<{ id: string | null; version: number }>({ id: null, version: 0 });
  const notificarCopia = (copiado: string | null) => setCopia((a) => ({ id: copiado, version: a.version + 1 }));

  // US-07 · Si el anfitrión elimina la sala con nosotros dentro, volvemos al panel con un aviso.
  const ultimoNombre = useRef(titulo);
  if (estado.fase === 'lista') ultimoNombre.current = estado.sala.nombre;
  useEffect(() => {
    if (estado.fase === 'eliminada') {
      navigate(RUTAS.panel, { replace: true, state: { salaCerradaPorAnfitrion: ultimoNombre.current } });
    }
  }, [estado.fase, navigate]);

  const lista = estado.fase === 'lista' && (
    <Participantes presentes={presentes} miUid={miUid} anfitrionUid={estado.sala.anfitrionUid} medios={mediosPorUid} hablando={hablandoPorUid} />
  );
  const esAnfitrion = estado.fase === 'lista' && estado.sala.rol === 'administrador';
  const acciones = (
    <>
      {/* «Editar nombre» solo lo ve el anfitrión (a los invitados la API además les responde 403).
          Eliminar la sala no está aquí: no se puede borrar una reunión mientras ocurre; se hace desde Mis salas. */}
      {esAnfitrion && (
        <ButtonLink variant="ghost" to={rutaEditarSala(id, 'sala')} aria-label={`Editar nombre de ${titulo}`}>
          Editar nombre
        </ButtonLink>
      )}
      {/* En celular «Salir de la sala» va en la barra fija de arriba (#35).
          Al salir se cierran las conexiones y se apagan la cámara y el micrófono (US-12). */}
      <span className="hidden lg:contents">
        <ButtonLink variant="secondary" className="lg:ml-2" to={RUTAS.panel} state={{ salioDeSala: titulo }}>
          <Icon name="door" />
          Salir de la sala
        </ButtonLink>
      </span>
    </>
  );

  return (
    <div
      // Con la barra fija de micrófono y cámara (celular) se deja abajo, además del margen, el alto que mide
      // esa barra, así no tapa el video ni el campo del chat; los avisos flotantes también la esquivan.
      // En celular horizontal (pantalla baja) la barra va en el flujo de la página: se mide 0 y no sobra espacio.
      className={`mx-auto ${llamada.dentro ? 'max-w-[99rem]' : 'max-w-6xl'} px-4 pb-[calc(var(--alto-barra-inferior)+2.5rem)] sm:px-6 ${llamada.dentro ? 'lg:pt-6' : 'lg:py-14'}`}
      style={{ '--alto-barra-inferior': `${altoBarra}px` } as CSSProperties}
    >
      {/* Celular: «Salir de la sala» siempre a la vista, fijo debajo del encabezado al hacer scroll (#35). */}
      <div className="sticky top-16 z-20 corto:static -mx-4 mb-4 border-b border-line bg-canvas/95 px-4 py-2 backdrop-blur sm:-mx-6 sm:px-6 lg:hidden">
        <ButtonLink variant="secondary" size="sm" to={RUTAS.panel} state={{ salioDeSala: titulo }}>
          <Icon name="arrowLeft" />
          Salir de la sala
        </ButtonLink>
      </div>
      <PageHeader title={titulo} actions={acciones} compacto={llamada.dentro} />

      {estado.fase === 'lista' && <EstadoConexion conexion={conexion} onReintentar={reconectar} />}
      {/* Un solo aviso a la vez: el de «ID de la sala copiado» reemplaza al de «Sala creada» o «Nombre actualizado». */}
      <AvisoExitoSala
        aviso={copia.id ? avisoIdCopiado(copia.id)
          : copia.version > 0 || estado.fase !== 'lista' ? undefined
            : conEntrada(
              state?.salaCreada === id ? { titulo: 'Sala creada', mensaje: 'Comparte el ID de la sala para que tu grupo pueda entrar.' }
                : typeof state?.salaRenombrada === 'string' ? avisoNombreActualizado(state.salaRenombrada)
                  : undefined,
              llamada.entradaDirecta,
            )}
        version={copia.version}
      />

      {estado.fase === 'uniendo' && (
        <>
          <EstadoConexion conexion={conexion} onReintentar={reconectar} />
          {conexion.estado !== 'error' && <PantallaCarga texto="Entrando a la sala…" />}
        </>
      )}

      <div role="alert">
        {estado.fase === 'error' && (estado.error.code === 'ROOM_NOT_FOUND' || estado.error.code === 'VALIDATION_ERROR' ? (
          <Alert
            tone="danger"
            title="No encontramos esta sala"
            actions={(
              <>
                <ButtonLink to={RUTAS.unirseSala}>Probar con otro ID de la sala</ButtonLink>
                <ButtonLink variant="secondary" to={RUTAS.panel}>Volver a Mis salas</ButtonLink>
              </>
            )}
          >
            Revisa el enlace o pídele el ID de la sala al anfitrión. Puede que la sala ya no exista.
          </Alert>
        ) : (
          <Alert
            tone="danger"
            title="No pudimos entrar a la sala"
            actions={<Button onClick={reintentar}><Icon name="refresh" />Reintentar</Button>}
          >
            {mensajeDeError(estado.error)}
          </Alert>
        ))}
        {estado.fase === 'eliminada' && (
          <Alert
            tone="warning"
            title="El anfitrión eliminó esta sala"
            actions={<ButtonLink to={RUTAS.panel}>Volver a Mis salas</ButtonLink>}
          >
            Ya no puedes enviar mensajes aquí.
          </Alert>
        )}
      </div>

      {estado.fase === 'lista' && pestanas && (
        <PestanasSala base={base} actual={pestana} onCambiar={setPestana} noLeidos={noLeidos} totalParticipantes={presentes.length} />
      )}

      {estado.fase === 'lista' && (
        // Computador: video (2/3) con participantes y datos debajo, y el chat a la derecha con la altura de la
        // pantalla, así se ve el video y se escribe sin hacer scroll. El video no cambia de lugar al entrar.
        // Dentro de la llamada el chat tiene ancho fijo y todo lo demás es para el video.
        <div className={eligiendo ? '' : `lg:grid lg:items-start lg:gap-6 ${COLUMNAS_LLAMADA}`}>
          <div className="min-w-0">
            <div {...panel('video')}>
              <SalaVideo llamada={llamada} yo={yo} sala={{ id, nombre: titulo }} notificarCopia={notificarCopia} controlesFuera={pestanas} />
            </div>
            {!eligiendo && (
              <aside aria-label="Información de la sala" {...panel('participantes')}>
                {/* Computador: la lista va sobre el chat (a la vista, sin bajar); aquí queda solo «Datos de la sala».
                    Celular: la lista y los datos son la pestaña «Participantes». */}
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  {!esComputador && lista}
                  <DatosSala sala={estado.sala} notificarCopia={notificarCopia} />
                </div>
              </aside>
            )}
          </div>
          {!eligiendo && (
            // Computador: columna fija con la altura de la pantalla; la lista de participantes arriba y el chat debajo
            // ocupando el resto. El chat conserva su lugar al cambiar de tamaño (no se pierde lo que se está escribiendo).
            <div className="lg:sticky lg:top-20 lg:flex lg:h-[max(24rem,calc(100dvh-12rem))] lg:flex-col lg:gap-4">
              {esComputador && <div className="max-h-[min(40%,14rem)] shrink-0 overflow-y-auto">{lista}</div>}
              <div
                {...panel('chat')}
                // Celular: cabe entre las pestañas y la barra fija de abajo (se resta su alto real), con el campo de escribir a la vista.
                className="h-[max(18rem,calc(100dvh-19.5rem-var(--alto-barra-inferior)))] lg:h-auto lg:min-h-0 lg:flex-1"
              >
                <Chat
                  llenar
                  mensajes={mensajes}
                  miUid={miUid}
                  conectado={conexion.estado === 'conectado'}
                  enviar={enviar}
                  anteriores={anteriores}
                  onCargarAnteriores={() => void cargarAnteriores()}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Celular: Silenciar y Apagar cámara siempre a la vista, fijos abajo (prototipo M-04 a M-12).
          En horizontal (pantalla baja) no van fijos: ocuparían casi toda la altura y taparían el video. */}
      {estado.fase === 'lista' && pestanas && (
        <div ref={referenciaBarra} className="fixed inset-x-0 bottom-0 z-30 corto:static corto:mt-4 border-t border-line bg-surface/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
          <ControlesLlamada llamada={llamada} />
        </div>
      )}

      {/* Mensajes nuevos y entradas o salidas, anunciados sin mover el foco. */}
      <div role="log" aria-live="polite" aria-relevant="additions" className="sr-only">
        {anuncios.map((a) => <p key={a.id}>{a.texto}</p>)}
      </div>
    </div>
  );
}

const AVISO_ENTRADA_DIRECTA = {
  titulo: 'Entraste con cámara y micrófono encendidos',
  mensaje: 'Puedes silenciarte o apagar la cámara con los botones de la llamada.',
};

/** Si entró directo al video, lo avisa (junto al aviso que ya hubiera, para no taparlo). */
function conEntrada(aviso: { titulo: string; mensaje: string } | undefined, entradaDirecta: boolean) {
  if (!entradaDirecta) return aviso;
  if (!aviso) return AVISO_ENTRADA_DIRECTA;
  return { titulo: aviso.titulo, mensaje: `${aviso.mensaje} ${AVISO_ENTRADA_DIRECTA.titulo}.` };
}

function DatosSala({ sala, notificarCopia }: { sala: SalaEnVivo; notificarCopia: (id: string | null) => void }) {
  const [errorCopia, setErrorCopia] = useState(false);
  const copiando = useRef(false);

  async function copiarId() {
    if (copiando.current) return;
    copiando.current = true;
    setErrorCopia(false);
    try {
      await navigator.clipboard.writeText(sala.id);
      notificarCopia(sala.id);
    } catch {
      setErrorCopia(true);
      notificarCopia(null);
    } finally {
      copiando.current = false;
    }
  }

  return (
    <Card className="p-5!">
      <h2 className="mb-3 text-lg font-bold text-ink">Datos de la sala</h2>
      <dl className="space-y-4 text-muted">
        <div>
          <dt className="font-bold text-ink">ID de la sala</dt>
          <dd className="flex flex-wrap items-center gap-3">
            <code className="wrap-anywhere select-all">{sala.id}</code>
            <Button variant="secondary" size="sm" onClick={() => void copiarId()} aria-label={`Copiar ID de la sala «${sala.nombre}»`}>
              Copiar ID de la sala
            </Button>
          </dd>
        </div>
        <div>
          <dt className="font-bold text-ink">Tu rol</dt>
          <dd>{sala.rol === 'administrador' ? 'Administrador' : 'Invitado'}</dd>
        </div>
      </dl>
      {/* Mismo error que en la tarjeta de Mis salas (#40). */}
      <div role="alert" aria-atomic="true" className="mt-4 empty:mt-0">
        {errorCopia && (
          <Alert tone="danger" title="No pudimos copiar el ID de la sala">
            Vuelve a pulsar «Copiar ID de la sala» o selecciona el ID de la sala y cópialo manualmente.
          </Alert>
        )}
      </div>
    </Card>
  );
}
