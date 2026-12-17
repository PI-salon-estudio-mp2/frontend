import { Card } from '../components/ui/Card';
import { PageHeader } from '../components/ui/PageHeader';
import { usePageTitle } from '../hooks/usePageTitle';

export function Accesibilidad() {
  usePageTitle('Declaración de accesibilidad');

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <PageHeader
        title="Declaración de accesibilidad de Salón de Estudio"
        description="El equipo de Salón de Estudio quiere que cualquier estudiante pueda estudiar en grupo con la aplicación, también si usa teclado, lector de pantalla o ampliación. Esta declaración explica qué tan accesible es hoy y qué hacer si encuentras una barrera."
      />
      <Card className="space-y-8">
        <section>
          <h2 className="text-xl font-bold">Nivel de conformidad</h2>
          <p className="mt-2">
            Salón de Estudio cumple parcialmente las Pautas de Accesibilidad para el Contenido Web
            (WCAG) 2.2 en el nivel AA. Las excepciones están en «Limitaciones conocidas».
          </p>
        </section>
        <section>
          <h2 className="text-xl font-bold">Cómo lo comprobamos</h2>
          <p className="mt-2">
            Revisamos los criterios de WCAG 2.2 A y AA en todas las pantallas, hicimos las tareas
            principales solo con teclado y con el lector de pantalla NVDA, y medimos las pantallas
            principales con Lighthouse.
          </p>
          <p className="mt-2 text-muted">Última revisión: diciembre de 2026.</p>
        </section>
        <section>
          <h2 className="text-xl font-bold">Qué puedes hacer en la aplicación</h2>
          <ul className="mt-3 list-disc space-y-2 pl-6">
            <li>Usar todas las funciones con el teclado; el foco siempre se ve.</li>
            <li>
              Usar un lector de pantalla: cada control dice su nombre y su estado, y los cambios de
              la llamada (micrófono, cámara, quién presenta) y los mensajes nuevos se anuncian.
            </li>
            <li>
              Ampliar el texto hasta el 200 % y usar la aplicación en celular, en vertical y en horizontal.
            </li>
            <li>Entrar con correo y contraseña o con Google, sin pruebas de memoria ni captcha.</li>
          </ul>
        </section>
        <section>
          <h2 className="text-xl font-bold">Limitaciones conocidas</h2>
          <ul className="mt-3 list-disc space-y-2 pl-6">
            <li>
              Las llamadas de video no tienen subtítulos automáticos; el chat de la sala sirve como
              alternativa escrita.
            </li>
            <li>
              Compartir pantalla no está disponible en los navegadores de celular, porque estos no
              lo permiten. La sala lo explica y se puede presentar desde un computador.
            </li>
            <li>
              Los recuadros de video no reciben el foco con Tab porque no tienen acciones; su estado
              se lee en la lista de Participantes.
            </li>
          </ul>
        </section>
        <section>
          <h2 className="text-xl font-bold">¿Encontraste una barrera?</h2>
          <p className="mt-2">
            Escríbenos a{' '}
            <a
              href="mailto:micolta.daniel@correounivalle.edu.co"
              className="break-words font-bold text-primary-700 underline underline-offset-4"
            >
              micolta.daniel@correounivalle.edu.co
            </a>{' '}
            y te respondemos en un máximo de 5 días hábiles.
          </p>
        </section>
      </Card>
    </div>
  );
}
