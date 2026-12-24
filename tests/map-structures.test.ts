import { describe, expect, it } from 'vitest';
import { getDestinationPoint, getDistanceMeters } from '../src/services/geoUtils';
import { generateMapStructures, MASTER_LAS_MERIENDAS_STRUCTURES } from '../src/services/mapStructures';
import { MAX_PLAY_AREA_RADIUS_METERS, MIN_PLAY_AREA_RADIUS_METERS } from '../src/modes/treasure-hunt/services/huntRules';

const LAS_MERIENDAS = { lat: 37.4018, lng: -2.1565 };
const MADRID = { lat: 40.3458, lng: -3.8249 };

describe('edificios de la partida', () => {
  it('caen enteros dentro de la zona, también al mover el centro cerca de Las Meriendas', () => {
    for (const origin of [LAS_MERIENDAS, MADRID]) {
      for (let radius = MIN_PLAY_AREA_RADIUS_METERS; radius <= MAX_PLAY_AREA_RADIUS_METERS; radius += 250) {
        for (let offset = 0; offset <= 6000; offset += 100) {
          for (let bearing = 0; bearing < 360; bearing += 45) {
            const center = getDestinationPoint(origin, offset, bearing);
            const structures = generateMapStructures(center, radius);
            expect(structures).toHaveLength(5);
            const farthest = Math.max(...structures.map((s) => getDistanceMeters(center, s) + s.radius));
            expect(farthest, `radio ${radius}, centro a ${offset} m, rumbo ${bearing}`).toBeLessThanOrEqual(radius);
          }
        }
      }
    }
  });

  it('en Las Meriendas siguen en sus coordenadas de siempre', () => {
    expect(generateMapStructures(LAS_MERIENDAS, 500)).toEqual(MASTER_LAS_MERIENDAS_STRUCTURES);
  });
});
