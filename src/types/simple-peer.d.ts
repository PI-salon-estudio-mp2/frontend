/**
 * Tipos mínimos de simple-peer (lo que usa src/features/video). Se importa el bundle para navegador
 * (simplepeer.min.js) porque ya trae lo que la versión de Node necesita (Buffer, process, events),
 * así Vite no necesita polyfills.
 */
declare module 'simple-peer/simplepeer.min.js' {
  export type SignalData = Record<string, unknown>;

  export interface Options {
    initiator?: boolean;
    stream?: MediaStream;
    config?: RTCConfiguration;
    trickle?: boolean;
    offerOptions?: RTCOfferOptions;
  }

  export interface Instance {
    signal(data: SignalData): void;
    /** Cambia una pista que se envía por otra (o por null) sin renegociar. */
    replaceTrack(anterior: MediaStreamTrack, nueva: MediaStreamTrack, stream: MediaStream): void;
    /** Envía un texto por el canal de datos (solo cuando la conexión ya está lista). */
    send(dato: string): void;
    destroy(error?: Error): void;
    readonly destroyed: boolean;
    on(evento: 'signal', fn: (data: SignalData) => void): this;
    on(evento: 'stream', fn: (stream: MediaStream) => void): this;
    on(evento: 'connect' | 'close', fn: () => void): this;
    on(evento: 'data', fn: (dato: string | Uint8Array) => void): this;
    on(evento: 'error', fn: (error: Error) => void): this;
  }

  const SimplePeer: {
    new (opciones?: Options): Instance;
    readonly WEBRTC_SUPPORT: boolean;
  };
  export default SimplePeer;
}
