import type { Coordinates, MapStructure } from '../types/game';
import { getDestinationPoint, getDistanceMeters } from './geoUtils';

/**
 * Radio de acción, protección y curación táctica del Hospital de Campaña en metros (20m).
 * Equilibra la frontera de recuperación ciñéndola fielmente a la edificación física.
 */
export const HOSPITAL_RADIUS_METERS = 20;

/**
 * Coordenadas maestras fijas e inmutables de estructuras en el sector operativo Las Meriendas.
 * 1 Hospital de Campaña central (radio 20m) y 4 Refugios Tácticos de guarecimiento y cobertura.
 */
export const MASTER_LAS_MERIENDAS_STRUCTURES: MapStructure[] = [
  {
    id: 'hospital-main',
    type: 'hospital',
    name: 'Hospital de Campaña',
    lat: 37.401,
    lng: -2.1558,
    radius: HOSPITAL_RADIUS_METERS, // 20m
  },
  {
    id: 'shelter-1',
    type: 'shelter',
    name: 'Refugio Alfa',
    lat: 37.4028,
    lng: -2.1548,
    radius: 14,
  },
  {
    id: 'shelter-2',
    type: 'shelter',
    name: 'Refugio Bravo',
    lat: 37.4005,
    lng: -2.1542,
    radius: 14,
  },
  {
    id: 'shelter-3',
    type: 'shelter',
    name: 'Refugio Charlie',
    lat: 37.4008,
    lng: -2.1582,
    radius: 14,
  },
  {
    id: 'shelter-4',
    type: 'shelter',
    name: 'Refugio Delta',
    lat: 37.4032,
    lng: -2.1578,
    radius: 14,
  },
];

/**
 * Coloca el Hospital de Campaña y los 4 Refugios de la partida, siempre enteros dentro de la zona de juego.
 * En Las Meriendas usa las coordenadas maestras si todas caben en la zona; si no, los reparte alrededor del centro.
 * Solo depende del centro y del radio: así todos los jugadores ven los mismos edificios en el mismo sitio, entren
 * cuando entren (el cofre cambia de sitio en cada fase y no sirve de referencia).
 */
export function generateMapStructures(center: Coordinates, playAreaRadius: number): MapStructure[] {
  const masterLayoutFits = MASTER_LAS_MERIENDAS_STRUCTURES.every(
    (s) => getDistanceMeters(center, s) + s.radius <= playAreaRadius
  );
  if (masterLayoutFits) {
    return MASTER_LAS_MERIENDAS_STRUCTURES.map((s) => ({ ...s }));
  }

  // Radio de interacción adaptativo para hospital en zonas compactas (20m estándar)
  const effectiveHospitalRadius = Math.min(
    HOSPITAL_RADIUS_METERS,
    Math.max(12, Math.round(playAreaRadius * 0.15))
  );

  // Radio de refugio adaptativo para zonas compactas
  const effectiveShelterRadius = Math.min(14, Math.max(10, Math.round(playAreaRadius * 0.1)));

  // Hospital de Campaña único (al sur del centro, a ~55% del radio)
  const hospitalDistance = Math.max(15, Math.min(playAreaRadius * 0.55, playAreaRadius - 15));
  const hospitalPos = getDestinationPoint(center, hospitalDistance, 180);

  const hospital: MapStructure = {
    id: 'hospital-main',
    type: 'hospital',
    name: 'Hospital de Campaña',
    lat: hospitalPos.lat,
    lng: hospitalPos.lng,
    radius: effectiveHospitalRadius,
  };

  // Refugios tácticos distribuidos radialmente
  const shelterOffsets = [
    { name: 'Refugio Alfa', bearing: 65, distRatio: 0.45 },
    { name: 'Refugio Bravo', bearing: 125, distRatio: 0.70 },
    { name: 'Refugio Charlie', bearing: 235, distRatio: 0.50 },
    { name: 'Refugio Delta', bearing: 295, distRatio: 0.65 },
  ];

  const shelters: MapStructure[] = shelterOffsets.map((s, index) => {
    const distance = Math.max(15, Math.min(playAreaRadius * s.distRatio, playAreaRadius - 15));
    const pos = getDestinationPoint(center, distance, s.bearing);
    return {
      id: `shelter-${index + 1}`,
      type: 'shelter',
      name: s.name,
      lat: pos.lat,
      lng: pos.lng,
      radius: effectiveShelterRadius,
    };
  });

  return [hospital, ...shelters];
}
