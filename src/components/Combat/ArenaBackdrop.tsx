import React from 'react';

interface ArenaBackdropProps {
  /** Color de ambiente, como «r,g,b». */
  rgb: string;
}

/** Posición (%), tamaño (px), duración y desfase (s) de cada pavesa. */
const EMBERS = [
  [8, 3, 7, 0], [21, 2, 9, 3.5], [34, 4, 8, 6], [47, 2, 10, 1.5],
  [58, 3, 7.5, 4.6], [69, 2, 9.5, 7.2], [81, 4, 8.5, 2.4], [92, 2, 7, 5.3],
];

/** Barrio en ruinas de noche: silueta fija, bruma y pavesas. Solo anima `transform` y `opacity`. */
export const ArenaBackdrop: React.FC<ArenaBackdropProps> = React.memo(({ rgb }) => (
  <div
    aria-hidden="true"
    className="arena-backdrop absolute inset-0 overflow-hidden pointer-events-none"
    style={{ '--fx': rgb } as React.CSSProperties}
  >
    <svg className="absolute inset-x-0 bottom-[22%] w-full h-[58%]" viewBox="0 0 400 200" preserveAspectRatio="none">
      <path
        fill={`rgba(${rgb},0.16)`}
        d="M0 200V92h26V70h30v36h18V48l12-8 10 10v44h24V74h34v30h16V38h8V22h4v16h26v58h20V66l16 8 14-12v42h22V54h30v40h18V80h28v22h20V62h24v138Z"
      />
      <path
        fill="#05070c"
        d="M0 200v-62l14-6 12 10v-28h34v22l10 8 8-10v-32h40v44h22v-20l12-10 12 14v18h28v-36h10v-14h4v14h20v40h26v-26h36v18l12-8 10 12v-40h38v46h16v-24h36v80Z"
      />
      <path
        fill={`rgba(${rgb},0.5)`}
        d="M34 124h5v6h-5zM47 136h5v6h-5zM88 116h5v6h-5zM103 130h5v6h-5zM205 126h5v6h-5zM258 142h5v6h-5zM318 122h5v6h-5zM334 136h5v6h-5zM378 148h5v6h-5z"
      />
    </svg>
    <div className="arena-ground absolute inset-x-0 bottom-0 h-[23%]" />
    <div className="arena-mist absolute bottom-[8%] -left-1/2 w-[200%] h-[34%]" />
    {EMBERS.map(([left, size, duration, delay]) => (
      <span
        key={left}
        className="arena-ember"
        style={{ left: `${left}%`, width: size, height: size, animationDuration: `${duration}s`, animationDelay: `-${delay}s` }}
      />
    ))}
  </div>
));
ArenaBackdrop.displayName = 'ArenaBackdrop';
