import type { Coordinates } from '../../src/types/game';

/** GPS simulado: `gps.moveTo` coloca al jugador en cualquier punto (partidas en modo GPS). */
class FakeGps {
  private watchers = new Map<number, PositionCallback>();
  private nextId = 1;

  install() {
    this.watchers.clear();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        watchPosition: (cb: PositionCallback) => {
          this.watchers.set(this.nextId, cb);
          return this.nextId++;
        },
        clearWatch: (id: number) => this.watchers.delete(id),
        getCurrentPosition: (_ok: PositionCallback, ko?: PositionErrorCallback) =>
          ko?.({ message: 'GPS desactivado en el test' } as GeolocationPositionError),
      },
    });
  }

  moveTo({ lat, lng }: Coordinates) {
    if (this.watchers.size === 0) throw new Error('La app no está escuchando el GPS');
    this.watchers.forEach((cb) =>
      cb({ coords: { latitude: lat, longitude: lng, accuracy: 3 } } as GeolocationPosition)
    );
  }
}

export const gps = new FakeGps();

/** Últimas props recibidas por el mapa: lo que el jugador vería y podría tocar. */
export const map: { current: any } = { current: null };
