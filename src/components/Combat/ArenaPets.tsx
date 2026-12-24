import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { Pet, PetType } from '../../types/game';
import { isPetActive } from '../../services/petPowers';
import { centerWithin, prefersReducedMotion, type ArenaFxHandle, type FxPoint } from './ArenaFx';

type LabelTone = 'hit' | 'hurt' | 'power' | 'heal';

export interface ArenaPetsHandle {
  /** La mascota golpea al enemigo; las del rival, hacia la pantalla. */
  strike: (petId: string, damage: number) => void;
  /** La mascota se pone delante y recibe el golpe por su dueño. */
  guard: (petId: string, damage: number, isKnockedOut: boolean) => void;
  dodge: (petId: string) => void;
  stun: () => void;
  heal: (petId: string, amount: number) => void;
}

interface ArenaPetsProps {
  pets: Pet[];
  fxRef: React.RefObject<ArenaFxHandle>;
  areaRef: React.RefObject<HTMLElement>;
  targetRef: React.RefObject<HTMLElement>;
  /** Las del rival se colocan arriba y atacan hacia la pantalla. */
  isRival?: boolean;
}

const LABEL_MS = 1100;
const LABEL_TONES: Record<LabelTone, string> = {
  hit: 'text-amber-300 border-amber-500/50',
  hurt: 'text-red-400 border-red-500/60',
  power: 'text-cyan-200 border-cyan-400/70',
  heal: 'text-emerald-300 border-emerald-400/60',
};
/** Centro de cada puesto, en % del ancho. El primero y el segundo flanquean al enemigo. */
const SLOTS = [13, 87, 33];
const MELEE: PetType[] = ['dog', 'cat', 'rabbit'];
/** Momento de la embestida en que la mascota llega al enemigo. */
const IMPACT_MS = 170;

const iconOf = (pet: Pet) => (pet.icon ? pet.icon.replace(/^\/+/, '/') : '/assets/icons/pets/pet-dog.png');

/** Mascotas en la zona de tiro. No reciben toques, para no tapar el blanco. */
export const ArenaPets = forwardRef<ArenaPetsHandle, ArenaPetsProps>(
  ({ pets, fxRef, areaRef, targetRef, isRival = false }, ref) => {
    const figuresRef = useRef(new Map<string, HTMLDivElement>());
    const petsRef = useRef(pets);
    petsRef.current = pets;
    const timersRef = useRef(new Set<ReturnType<typeof setTimeout>>());
    const [labels, setLabels] = useState<{ id: string; text: string; tone: LabelTone; at: FxPoint; icon?: string }[]>([]);

    useEffect(() => () => timersRef.current.forEach(clearTimeout), []);

    useImperativeHandle(ref, () => {
      const later = (ms: number, run: () => void) => {
        const timer = setTimeout(() => {
          timersRef.current.delete(timer);
          run();
        }, ms);
        timersRef.current.add(timer);
      };
      const area = () => areaRef.current?.getBoundingClientRect() ?? { width: 0, height: 0 };
      const petPoint = (petId: string) => centerWithin(figuresRef.current.get(petId) ?? null, areaRef.current);
      const enemyPoint = (): FxPoint =>
        isRival ? { x: area().width / 2, y: area().height - 30 } : centerWithin(targetRef.current, areaRef.current);

      const say = (text: string, tone: LabelTone, at: FxPoint, icon?: string) => {
        const id = crypto.randomUUID();
        // Dentro de la zona: en los bordes se cortaría
        const x = Math.max(52, Math.min(Math.max(52, area().width - 52), at.x));
        setLabels((prev) => [...prev, { id, text, tone, at: { x, y: Math.max(22, at.y) }, icon }]);
        later(LABEL_MS, () => setLabels((prev) => prev.filter((l) => l.id !== id)));
      };

      /** Salto hasta `to` y vuelta. jsdom no tiene `animate`. */
      const leap = (petId: string, to: FxPoint, reach: number, scale: number, ms: number) => {
        const figure = figuresRef.current.get(petId);
        if (!figure?.animate || prefersReducedMotion()) return;
        const from = petPoint(petId);
        const there = `translate(${(to.x - from.x) * reach}px, ${(to.y - from.y) * reach}px) scale(${scale})`;
        figure.animate(
          [
            { transform: 'none', easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' },
            { transform: there, offset: 0.35 },
            { transform: there, offset: 0.5, easing: 'ease-out' },
            { transform: 'none' },
          ],
          { duration: ms }
        );
      };

      return {
        strike: (petId, damage) => {
          const pet = petsRef.current.find((p) => p.id === petId);
          const to = enemyPoint();
          const icon = pet && iconOf(pet);
          if (!pet) {
            say(`-${damage}`, isRival ? 'hurt' : 'hit', to);
            return;
          }
          const from = petPoint(petId);
          const isMelee = MELEE.includes(pet.type);
          if (isMelee) leap(petId, to, 0.82, 1.2, 480);
          else leap(petId, { x: from.x, y: from.y + (isRival ? -10 : 10) }, 1, 1.15, 260);
          later(isMelee ? IMPACT_MS : 0, () => {
            fxRef.current?.petStrike(pet.type, from, to);
            const side = from.x < to.x ? -1 : 1;
            say(`-${damage}`, isRival ? 'hurt' : 'hit', { x: to.x + side * 46, y: to.y - 22 }, icon);
          });
        },
        guard: (petId, damage, isKnockedOut) => {
          const front = { x: area().width / 2, y: area().height - 58 };
          leap(petId, front, 1, 1.7, 620);
          fxRef.current?.petGuard(front);
          say(isKnockedOut ? `¡CAE! -${damage}` : `🛡️ -${damage}`, 'hurt', { x: front.x, y: front.y - 34 });
        },
        dodge: (petId) => {
          const front = { x: area().width / 2, y: area().height - 70 };
          leap(petId, front, 1, 1.9, 700);
          say('¡ESQUIVADO!', 'power', { x: front.x, y: front.y - 40 });
        },
        stun: () => {
          const at = enemyPoint();
          say('¡PARALIZADO!', 'power', { x: at.x, y: at.y - 48 });
        },
        heal: (petId, amount) => {
          const at = petPoint(petId);
          fxRef.current?.petHeal(at);
          say(`+${amount}`, 'heal', { x: at.x, y: at.y - 34 });
        },
      };
    }, [isRival]);

    const guardId = isRival ? undefined : pets.find(isPetActive)?.id;

    return (
      <>
        {pets.map((pet, index) => {
          const isActive = isPetActive(pet);
          return (
            <div
              key={pet.id}
              className={`absolute w-12 h-12 -ml-6 pointer-events-none ${isRival ? 'top-1.5 z-[5]' : 'bottom-9 z-[11]'}`}
              style={{ left: `${SLOTS[index % SLOTS.length]}%` }}
            >
              {pet.id === guardId && <div className="arena-pet-shield absolute -inset-1.5 rounded-full" />}
              <div
                ref={(el) => {
                  if (el) figuresRef.current.set(pet.id, el);
                  else figuresRef.current.delete(pet.id);
                }}
                className="w-full h-full"
              >
                <div className={`w-full h-full ${isActive ? 'arena-idle' : 'arena-pet-down'}`} style={{ animationDelay: `${index * -0.6}s` }}>
                  <img
                    src={iconOf(pet)}
                    alt={pet.name}
                    className="w-full h-full object-contain select-none"
                    draggable={false}
                  />
                </div>
              </div>
              {!isActive && <span className="absolute -top-2 right-0 text-sm">💫</span>}
            </div>
          );
        })}

        {labels.map((label) => (
          <div
            key={label.id}
            className="absolute z-30 w-0 h-0 flex items-center justify-center pointer-events-none"
            style={{ left: label.at.x, top: label.at.y }}
          >
            <span
              className={`animate-floatNotice shrink-0 flex items-center gap-1 px-2 py-0.5 rounded-full border bg-slate-950/90 font-mono font-black text-sm whitespace-nowrap ${LABEL_TONES[label.tone]}`}
            >
              {label.icon && <img src={label.icon} alt="" className="w-4 h-4 object-contain" />}
              {label.text}
            </span>
          </div>
        ))}
      </>
    );
  }
);
ArenaPets.displayName = 'ArenaPets';
