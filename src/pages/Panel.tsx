import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Alert } from '../components/ui/Alert';
import { Button, ButtonLink } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { Icon } from '../components/ui/Icon';
import { PageHeader } from '../components/ui/PageHeader';
import { PantallaCarga } from '../components/ui/PantallaCarga';
import { useAuth } from '../features/auth/AuthContext';
import { nombrePropio } from '../features/auth/nombres';
import { AvisoExitoSala, avisoIdCopiado, avisoNombreActualizado } from '../features/salas/AvisoExitoSala';
import { listarSalas } from '../features/salas/api';
import { TarjetaSala } from '../features/salas/TarjetaSala';
import { useConsultaSalas } from '../features/salas/useConsultaSalas';
import { usePageTitle } from '../hooks/usePageTitle';
import { mensajeErrorCarga } from '../lib/api';
import { RUTAS } from '../routes/rutas';

export function Panel() {
  usePageTitle('Mis salas');
  const { estado } = useAuth();
  if (estado.status !== 'autenticado') return null;

  const { user, perfil } = estado;
  return <PanelSalas key={user.uid} saludo={nombrePropio(perfil.nombres) || perfil.username} />;
}

function PanelSalas({ saludo }: { saludo: string }) {
  const { estado, reintentar } = useConsultaSalas(listarSalas);
  const location = useLocation();
  const navigate = useNavigate();
  const [copia, setCopia] = useState<{ id: string | null; version: number }>({ id: null, version: 0 });

  function notificarCopia(id: string | null) {
    setCopia((anterior) => ({ id, version: anterior.version + 1 }));
  }

  // La bienvenida solo aparece al llegar desde el registro y no se repite al recargar.
  const [mostrarBienvenida] = useState(
    () => typeof location.state === 'object' && location.state !== null && 'bienvenida' in location.state,
  );
  // El aviso de «Nombre actualizado» llega desde la pantalla de edición y tampoco se repite al recargar.
  const [salaRenombrada] = useState(() => {
    const estadoNavegacion: unknown = location.state;
    return typeof estadoNavegacion === 'object' && estadoNavegacion !== null
      && 'salaRenombrada' in estadoNavegacion && typeof estadoNavegacion.salaRenombrada === 'string'
      ? estadoNavegacion.salaRenombrada
      : undefined;
  });
  // US-07 · Llegan desde el interior de la sala: el anfitrión la eliminó, o la eliminaron con nosotros dentro.
  const [salaEliminada] = useState(() => textoDelEstado(location.state, 'salaEliminada'));
  const [salaCerrada] = useState(() => textoDelEstado(location.state, 'salaCerradaPorAnfitrion'));
  // US-12 · Llega al pulsar «Salir de la sala»: la cámara y el micrófono ya se apagaron.
  const [salaSalida] = useState(() => textoDelEstado(location.state, 'salioDeSala'));
  const limpiado = useRef(false);
  useEffect(() => {
    if ((mostrarBienvenida || salaRenombrada || salaEliminada || salaCerrada || salaSalida) && !limpiado.current) {
      limpiado.current = true;
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [mostrarBienvenida, salaRenombrada, salaEliminada, salaCerrada, salaSalida, navigate, location.pathname]);

  // Las salas eliminadas desde el panel desaparecen de inmediato, sin volver a cargar la lista.
  const [eliminadas, setEliminadas] = useState<{ ids: string[]; ultima?: string; version: number }>({ ids: [], version: 0 });
  const salas = estado.status === 'exito' ? estado.datos.filter((s) => !eliminadas.ids.includes(s.id)) : [];
  function alEliminar(sala: { id: string; nombre: string }) {
    setCopia((a) => ({ id: null, version: a.version }));
    setEliminadas((a) => ({ ids: [...a.ids, sala.id], ultima: sala.nombre, version: a.version + 1 }));
  }
  const nombreEliminada = eliminadas.ultima ?? salaEliminada;

  const vacio = estado.status === 'exito' && salas.length === 0;
  // Un solo botón principal por pantalla: con salas, «Entrar» (en cada tarjeta) es el principal
  // y «Unirme a una sala» y «Crear sala» del encabezado son secundarios, a la vista y con el mismo peso;
  // sin salas, «Crear mi primera sala» es el principal y «Unirme a una sala» va a su lado (usuario nuevo).
  const accionCrear = (variant: 'primary' | 'secondary', texto: string) => (
    <ButtonLink to={RUTAS.crearSala} variant={variant}>
      <Icon name="plus" />
      {texto}
    </ButtonLink>
  );
  const accionUnirse = (
    <ButtonLink to={RUTAS.unirseSala} variant="secondary">
      <Icon name="door" />
      Unirme a una sala
    </ButtonLink>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      {saludo && <p className="mb-1 text-lg text-muted">Hola, {saludo}</p>}
      <PageHeader
        title="Mis salas"
        actions={vacio ? undefined : <>{accionUnirse}{accionCrear('secondary', 'Crear sala')}</>}
      />

      <div role="status" className={mostrarBienvenida || salaCerrada ? 'mb-6' : undefined}>
        {mostrarBienvenida && (
          <Alert tone="success" title="¡Bienvenido a Salón de Estudio!">
            Tu cuenta está lista.
          </Alert>
        )}
        {salaCerrada && (
          <Alert tone="warning" title={`El anfitrión eliminó la sala «${salaCerrada}»`}>
            Te trajimos de vuelta a «Mis salas». Los mensajes de esa sala ya no están disponibles.
          </Alert>
        )}
      </div>
      <AvisoExitoSala
        aviso={copia.id ? avisoIdCopiado(copia.id) : nombreEliminada ? {
          titulo: 'Sala eliminada',
          mensaje: `Se eliminó «${nombreEliminada}» con todos sus mensajes.`,
        } : salaRenombrada ? avisoNombreActualizado(salaRenombrada) : salaSalida ? {
          titulo: 'Saliste de la sala',
          mensaje: `Saliste de «${salaSalida}». Tu cámara y tu micrófono se apagaron.`,
        } : undefined}
        version={copia.version + eliminadas.version}
      />

      {estado.status === 'cargando' && <PantallaCarga texto="Cargando salas…" />}
      <div role="alert">
        {estado.status === 'error' && (
          <Alert
            tone="danger"
            title="No pudimos cargar tus salas"
            actions={<Button onClick={reintentar}><Icon name="refresh" />Reintentar</Button>}
          >
            {mensajeErrorCarga(estado.error)}
          </Alert>
        )}
      </div>
      {estado.status === 'exito' && (vacio ? (
        <Card className="flex flex-col items-center gap-4 py-12 text-center">
          <span className="grid size-16 place-items-center rounded-2xl bg-primary-50 text-primary-700">
            <Icon name="home" className="size-8" />
          </span>
          <h2 className="text-xl font-bold">Aún no tienes salas</h2>
          <p className="max-w-md text-muted">
            Crea tu primera sala para organizar tu grupo de estudio, o únete a la de alguien más con el ID de la sala.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            {accionCrear('primary', 'Crear mi primera sala')}
            {accionUnirse}
          </div>

        </Card>
      ) : (
        <ul role="list" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {salas.map((sala) => (
            <li key={sala.id}><TarjetaSala sala={sala} notificarCopia={notificarCopia} onEliminada={alEliminar} /></li>
          ))}
        </ul>
      ))}
    </div>
  );
}

/** Lee un texto del estado de navegación (por ejemplo, el nombre de la sala eliminada). */
function textoDelEstado(estado: unknown, clave: string): string | undefined {
  if (typeof estado !== 'object' || estado === null || !(clave in estado)) return undefined;
  const valor = (estado as Record<string, unknown>)[clave];
  return typeof valor === 'string' ? valor : undefined;
}
