export const between = (min: number, max: number) => min + Math.random() * (max - min);
export const oneOf = <T,>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)];
