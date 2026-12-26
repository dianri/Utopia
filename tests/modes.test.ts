import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GAME_MODES } from '../src/modes/registry';
import { TREASURE_HUNT_CONTENT } from '../src/modes/treasure-hunt/content';
import { getDefaultWeapon, getMaxHpForRole, getWeaponIcon } from '../src/services/combatEngine';
import { createPet, createSequentialMonster, getMonsterVisualConfig } from '../src/services/mapEntities';
import { setModeContent, type ModeContent } from '../src/services/modeContent';
import { getPetIcon } from '../src/services/petPowers';

const SRC = resolve(__dirname, '../src');
const MODES_DIR = join(SRC, 'modes');

const sourceFiles = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file))
  .map((file) => join(SRC, file));

const modeIds = readdirSync(MODES_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

/** Modo al que pertenece un archivo o carpeta, o null si es del motor o común. */
const modeOf = (file: string) => {
  const [mode] = relative(MODES_DIR, file).split('/');
  return modeIds.includes(mode) ? mode : null;
};

const importsOf = (file: string) =>
  [...readFileSync(file, 'utf8').matchAll(/(?:from |import\(|import )['"](\.[^'"]+)['"]/g)].map((match) =>
    resolve(dirname(file), match[1])
  );

describe('Separación entre modos', () => {
  it('un modo no importa nada de otro modo', () => {
    const crossed = sourceFiles.flatMap((file) =>
      importsOf(file)
        .filter((target) => modeOf(file) && modeOf(target) && modeOf(target) !== modeOf(file))
        .map((target) => `${relative(SRC, file)} -> ${relative(SRC, target)}`)
    );
    expect(crossed).toEqual([]);
  });

  it('el motor no importa ningún modo: solo la app conoce la lista', () => {
    const allowed = ['App.tsx', 'components/ModeChooser.tsx', 'components/ModeKey.tsx', 'modes/registry.ts'];
    const coupled = sourceFiles
      .filter((file) => !modeOf(file) && !allowed.includes(relative(SRC, file)))
      .filter((file) => importsOf(file).some((target) => target.startsWith(MODES_DIR)))
      .map((file) => relative(SRC, file));
    expect(coupled).toEqual([]);
  });

  it('nadie usa los dibujos de otro modo', () => {
    const borrowed = sourceFiles.flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/\/assets\/modes\/([\w-]+)/g)]
        .filter((match) => match[1] !== modeOf(file))
        .map((match) => `${relative(SRC, file)} -> ${match[0]}`)
    );
    expect(borrowed).toEqual([]);
  });

  it.each(GAME_MODES.map((mode) => [mode.id, mode] as const))('«%s» tiene sus carpetas y todos sus dibujos', (id, mode) => {
    expect(existsSync(join(MODES_DIR, id))).toBe(true);
    const images = JSON.stringify(mode).match(/\/assets\/[^"]+\.(png|svg)/g) ?? [];
    expect(images).toContain(mode.cover);
    expect(images.filter((image) => !existsSync(join(SRC, '../public', image)))).toEqual([]);
  });
});

describe('Contenido del modo activo', () => {
  it('cambiar personajes, dibujos y números en un modo no toca los del otro', () => {
    const original = TREASURE_HUNT_CONTENT;
    const other: ModeContent = structuredClone(original);
    other.monsters[0].name = 'Monstruo de prueba';
    other.monsters[0].visual.icon = '/otro/monstruo.png';
    other.pets.dog.icon = '/otro/perro.png';
    other.icons.weapons.pistol = '/otro/arma.png';
    other.weapons.pistol.damage = 1;
    other.roles.scout.maxHp = 50;

    const look = () => {
      const monster = createSequentialMonster(1, { lat: 0, lng: 0 }, 500);
      return {
        monster: monster.name,
        monsterIcon: getMonsterVisualConfig(monster).icon,
        petIcon: getPetIcon({ ...createPet('dog'), icon: '/guardado/antes.png' }),
        weaponIcon: getWeaponIcon('pistol'),
        damage: getDefaultWeapon('scout').damage,
        maxHp: getMaxHpForRole('scout'),
      };
    };

    const before = look();
    setModeContent(other);
    expect(look()).toEqual({
      monster: 'Monstruo de prueba',
      monsterIcon: '/otro/monstruo.png',
      petIcon: '/otro/perro.png',
      weaponIcon: '/otro/arma.png',
      damage: 1,
      maxHp: 50,
    });
    setModeContent(original);
    expect(look()).toEqual(before);
  });
});

describe('Estilos', () => {
  it('no hay dos animaciones con el mismo nombre: la última cambiaría la otra sin avisar', () => {
    const names = [join(SRC, 'index.css'), join(MODES_DIR, 'story/story.css')].flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/@keyframes\s+([\w-]+)/g)].map(([, name]) => name)
    );
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });
});
