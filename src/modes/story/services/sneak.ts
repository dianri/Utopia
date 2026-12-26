import { between } from './chance';

/** Cruzar una casa de puntillas. La casa mide `ROOM`; los tiempos, en segundos. */
export const ROOM = 100;
export const MOST_NOISES = 3;
export const PUDDLE = 5;
const SPEED = 7;
const JUMP_SPEED = 21;
const JUMP = 0.55;
/** Lo que duerme, lo que avisa antes de abrir un ojo y lo que mira. */
const ASLEEP = [1.5, 3.3] as const;
const STIRRING = 0.75;
const LOOKING = [1.1, 1.9] as const;
/** Lo que tarda en poder hacer otro ruido. */
const TRUCE = 1.6;

export type Sleep = 'asleep' | 'stirring' | 'looking';

export interface Sneak {
  x: number;
  /** Lo que le queda de salto. */
  jump: number;
  /** Dónde empieza cada charco. */
  puddles: number[];
  sleep: Sleep;
  untilTurn: number;
  noises: number;
  truce: number;
}

export type SneakEvent = Sleep | 'noise' | 'splash';

export const newSneak = (): Sneak => ({
  x: 0, jump: 0, puddles: [18, 36, 54, 72, 87].map((x) => x + between(-3, 3)),
  sleep: 'asleep', untilTurn: ASLEEP[1], noises: 0, truce: 0,
});

export const isAcross = ({ x }: Sneak) => x >= ROOM;
export const isAirborne = ({ jump }: Sneak) => jump > 0;
export const startJump = (sneak: Sneak) => {
  if (sneak.jump === 0) sneak.jump = JUMP;
};
/** De 0 a 1, lo alto que va el salto. */
export const liftOf = ({ jump }: Sneak) => Math.sin((jump / JUMP) * Math.PI);

const NEXT: Record<Sleep, Sleep> = { asleep: 'stirring', stirring: 'looking', looking: 'asleep' };
const lengthOf = (sleep: Sleep) => 
  sleep === 'stirring' ? STIRRING : sleep === 'asleep' ? between(...ASLEEP) : between(...LOOKING);

export function passSneakTime(sneak: Sneak, isWalking: boolean, seconds: number): SneakEvent[] {
  const events: SneakEvent[] = [];
  sneak.truce = Math.max(0, sneak.truce - seconds);
  if ((sneak.untilTurn -= seconds) <= 0) {
    sneak.sleep = NEXT[sneak.sleep];
    sneak.untilTurn = lengthOf(sneak.sleep);
    events.push(sneak.sleep);
  }
  const isJumping = isAirborne(sneak);
  if (isJumping) {
    sneak.jump = Math.max(0, sneak.jump - seconds);
    sneak.x += JUMP_SPEED * seconds;
  } else if (isWalking) sneak.x += SPEED * seconds;
  sneak.x = Math.min(ROOM, sneak.x);

  const fail = (event: SneakEvent) => {
    sneak.noises += 1;
    sneak.truce = TRUCE;
    events.push(event);
  };
  if (sneak.truce > 0) return events;
  if (sneak.sleep === 'looking' && (isWalking || isJumping)) fail('noise');
  else if (!isAirborne(sneak) && sneak.puddles.some((from) => sneak.x > from && sneak.x < from + PUDDLE)) fail('splash');
  return events;
}
