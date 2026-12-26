import React from 'react';
import { AVATARS, toAvatarId } from '../services/avatars';
import type { AvatarId } from '../services/avatars';
import type { Balloon, CastMember } from '../services/chapter';
import { BalloonShape } from './BalloonShape';

const INK = '#2b1b2f';

interface Costume {
  cape: string;
  tunic: string;
  gloves: string;
  scarf: string;
  hair: string;
  skin: string;
  /** Sobre el cuerpo. */
  details: React.ReactNode;
  /** Detrás de la cabeza y delante de ella. */
  hatBack?: React.ReactNode;
  hat?: React.ReactNode;
}

const COSTUMES: Record<AvatarId, Costume> = {
  merchant: {
    cape: '#8a5a34', tunic: '#d99a2b', gloves: '#f3e2c0', scarf: '#c8432b', hair: '#3b2a22', skin: '#d9a273',
    details: (
      <>
        <path fill="#fff1d6" d="M300 610H420L432 738Q360 752 288 738Z" />
        <path fill="#e6cf9f" strokeWidth="5" d="M325 672H395V708Q360 720 325 708Z" />
        <path fill="#6b4630" d="M452 640h64v62q-32 14-64 0Z" />
      </>
    ),
    hat: <path fill="#6b4630" d="M222 262Q208 150 350 142Q500 138 500 244Q505 262 470 258Q350 226 222 262Z" />,
  },
  monster: {
    cape: '#3f6b3a', tunic: '#6fa84f', gloves: '#4f8a3c', scarf: '#9b59b6', hair: '#4f8a3c', skin: '#8cc56a',
    details: (
      <>
        <path fill="#d9ecae" d="M312 610Q360 590 408 610Q428 690 360 732Q292 690 312 610Z" />
        <path fill="none" d="M325 645Q360 658 395 645M322 680Q360 694 398 680" />
      </>
    ),
    hatBack: <path fill="#f3e2c0" d="M262 230Q190 190 196 96Q250 130 312 180ZM458 230Q530 190 524 96Q470 130 408 180Z" />,
  },
  assassin: {
    cape: '#1f1a2e', tunic: '#40365c', gloves: '#1f1a2e', scarf: '#b0263b', hair: '#1f1a2e', skin: '#e3b48f',
    details: (
      <>
        <path fill="#1f1a2e" d="M286 566L312 560L452 690L456 722Z" />
        <path fill="#d8dde0" d="M470 612L492 628L468 706L452 700Z" />
        <path fill="#b0263b" strokeWidth="5" d="M444 696L474 706L466 732L438 720Z" />
      </>
    ),
    hatBack: <path fill="#40365c" d="M190 420Q170 110 360 92Q550 110 530 420Q520 540 440 560H280Q200 540 190 420Z" />,
    hat: <path fill="#40365c" d="M205 330Q205 130 360 122Q515 130 515 330Q480 206 360 200Q240 206 205 330Z" />,
  },
  detective: {
    cape: '#7a6242', tunic: '#c9a876', gloves: '#5a4632', scarf: '#3f6f8f', hair: '#6b3f22', skin: '#e8b48c',
    details: (
      <>
        <path fill="#e2c799" d="M318 566L360 640L402 566L430 574L372 690H348L290 574Z" />
        <path fill="none" d="M360 690V740" />
        <circle cx="488" cy="628" r="30" fill="#cfe9f2" />
        <path fill="#5a4632" d="M480 658h16v48h-16Z" />
      </>
    ),
    hat: (
      <>
        <path fill="#7a6242" d="M250 240Q246 110 320 118Q360 140 400 118Q474 110 470 240Z" />
        <path fill="#3a2c20" d="M250 212Q360 184 470 212V244Q360 218 250 244Z" />
        <path fill="#7a6242" d="M172 262Q360 180 548 262Q520 290 480 274Q360 232 240 274Q200 290 172 262Z" />
      </>
    ),
  },
  captive: {
    cape: '#8d8f98', tunic: '#f1ede2', gloves: '#f1ede2', scarf: '#8d8f98', hair: '#c9822e', skin: '#f0c4a0',
    details: (
      <>
        <path fill="#5c6270" stroke="none" d="M280 592Q360 575 440 592L443 612Q360 596 277 612ZM270 700Q360 716 450 700L455 720Q360 736 265 720Z" />
        <path fill="none" stroke={INK} strokeWidth="26" d="M268 640Q360 664 452 640M268 672Q360 696 452 672" />
        <path fill="none" stroke="#d8b06a" strokeWidth="14" d="M268 640Q360 664 452 640M268 672Q360 696 452 672" />
      </>
    ),
    hat: (
      <>
        <path fill="#fff" d="M232 268Q360 200 488 268L484 306Q360 240 236 306Z" />
        <path fill="#e0574a" stroke="none" d="M396 232l12 4l-4 14l14 5l-4 12l-14-5l-5 13l-12-4l5-13l-14-5l4-12l14 5Z" />
      </>
    ),
  },
  mage: {
    cape: '#3d2b78', tunic: '#6a4bb0', gloves: '#7fd1c7', scarf: '#7fd1c7', hair: '#d9d3e6', skin: '#b87c55',
    details: <path fill="#ffe28a" strokeWidth="5" d="M360 598l12 25l27 4l-20 19l5 27l-24-13l-24 13l5-27l-20-19l27-4Z" />,
    hat: (
      <>
        <path fill="#6a4bb0" d="M256 236Q320 130 392 20Q404 90 470 236Q360 200 256 236Z" />
        <path fill="#ffe28a" strokeWidth="5" d="M352 124l8 17l18 2l-13 13l3 18l-16-9l-16 9l3-18l-13-13l18-2Z" />
        <path fill="#3d2b78" d="M176 262Q360 170 544 262Q520 292 470 272Q360 226 250 272Q200 292 176 262Z" />
      </>
    ),
  },
  jester: {
    cape: '#f2b632', tunic: '#d9482b', gloves: '#fff1d6', scarf: '#2f7f86', hair: '#5b3524', skin: '#e8b48c',
    details: (
      <path fill="#f2b632" strokeWidth="5" d="M300 610l14 20l-14 20l-14-20ZM360 622l14 20l-14 20l-14-20ZM420 610l14 20l-14 20l-14-20Z" />
    ),
    hat: (
      <>
        <path fill="#f2b632" d="M236 270Q210 170 120 190Q190 80 330 130Q300 200 300 246Z" />
        <path fill="#2f7f86" d="M484 270Q510 170 600 190Q530 80 390 130Q420 200 420 246Z" />
        <path fill="#d9482b" d="M282 252Q290 130 360 60Q430 130 438 252Q360 226 282 252Z" />
        <g fill="#ffe28a" strokeWidth="5">
          <circle cx="120" cy="194" r="17" />
          <circle cx="600" cy="194" r="17" />
          <circle cx="360" cy="56" r="17" />
        </g>
      </>
    ),
  },
  bandit: {
    cape: '#7a4a2a', tunic: '#4f6b35', gloves: '#6b4630', scarf: '#d9482b', hair: '#241a18', skin: '#c98d62',
    details: (
      <>
        <path fill="#c98a4b" d="M283 566L308 560L452 672L455 700Z" />
        <path fill="#ffe28a" strokeWidth="4" d="M318 586l14 10l-10 14l-14-10ZM352 612l14 10l-10 14l-14-10ZM386 638l14 10l-10 14l-14-10Z" />
      </>
    ),
    hat: (
      <>
        <path fill="#d9482b" d="M480 262Q560 250 580 318Q540 312 512 300Q530 340 508 366Q480 320 470 290Z" />
        <path fill="#d9482b" d="M226 290Q216 150 360 142Q504 150 494 290Q360 226 226 290Z" />
        <g fill="#fff1d6" stroke="none">
          <circle cx="300" cy="206" r="9" />
          <circle cx="360" cy="176" r="9" />
          <circle cx="420" cy="206" r="9" />
          <circle cx="332" cy="236" r="7" />
          <circle cx="392" cy="236" r="7" />
        </g>
      </>
    ),
  },
};

const DrawnHead: React.FC<{ costume: Costume; longHair?: boolean; mean?: boolean; isCrying?: boolean }> = ({
  costume: { hair, skin }, longHair, mean, isCrying,
}) => (
  <>
    <path
      fill={hair}
      d={
        longHair
          ? 'M225 330Q205 170 360 160Q515 170 495 330Q520 440 500 530Q360 560 220 530Q200 440 225 330Z'
          : 'M225 330Q205 170 360 160Q515 170 495 330Q490 400 470 420H250Q230 400 225 330Z'
      }
    />
    <path fill={skin} d="M248 330a26 30 0 1 0 0 60ZM472 330a26 30 0 1 1 0 60Z" />
    <path fill={skin} d="M250 300Q360 230 470 300Q485 520 360 535Q235 520 250 300Z" />
    <path fill={hair} d="M240 330Q250 210 360 205Q470 210 480 330Q430 300 400 262Q340 320 240 330Z" />
    <g fill={INK} stroke="none">
      <ellipse cx="312" cy="384" rx="11" ry="16" />
      <ellipse cx="408" cy="384" rx="11" ry="16" />
    </g>
    <path
      fill="none"
      strokeLinecap="round"
      d={
        isCrying
          ? 'M290 356Q306 338 334 346M430 356Q414 338 386 346M360 397Q372 420 356 422'
          : mean
          ? 'M318 478Q360 440 402 462M286 340L334 362M434 340L386 362M360 397Q372 420 356 422'
          : 'M318 452Q360 492 402 452M292 348Q312 336 332 348M388 348Q408 336 428 348M360 397Q372 420 356 422'
      }
    />
    {isCrying && (
      <>
        <path fill="#8c2f39" d="M320 478Q360 420 400 478Q360 496 320 478Z" />
        <g className="story-tears" fill="#7fc4ec" strokeWidth="5">
          <path d="M296 408Q274 446 296 456Q318 446 296 408Z" />
          <path d="M424 408Q402 446 424 456Q446 446 424 408Z" />
        </g>
      </>
    )}
  </>
);

/** Monstruo blando y perezoso, del color que diga el capítulo; con `tangled`, un ovillo con hilos sueltos. */
const Creature: React.FC<{ color: string; tangled?: boolean; misty?: boolean }> = ({ color, tangled, misty }) => (
  <>
    <ellipse cx="360" cy="788" rx="200" ry="16" fill={INK} fillOpacity=".25" stroke="none" />
    <path
      fill={color}
      d={
        misty
          ? 'M360 230Q520 220 560 420Q640 480 600 580Q670 640 600 700Q610 790 510 770Q450 810 400 772Q350 812 300 772Q220 812 190 750Q90 760 120 670Q50 610 122 550Q90 460 165 420Q200 240 360 230Z'
          : 'M360 250Q500 240 540 420Q600 560 570 720Q560 790 480 780Q440 760 410 782Q360 800 315 782Q280 760 240 782Q160 790 150 720Q120 560 180 420Q220 240 360 250Z'
      }
    />
    {misty && <path fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="14" strokeLinecap="round" d="M190 690Q240 650 270 690T350 700M430 700Q480 660 540 690M170 600Q200 570 224 596M500 590Q530 560 556 584M280 290Q330 262 390 272" />}
    {tangled ? (
      <>
        <g fill="none" strokeLinecap="round" strokeWidth="13" stroke={INK} strokeOpacity=".32">
          <path d="M190 470Q330 320 540 470M168 580Q360 700 560 540M210 740Q300 640 470 770M250 300Q420 330 520 420M160 690Q260 560 180 500M560 700Q450 640 560 600" />
        </g>
        <path fill="none" strokeLinecap="round" stroke={INK} strokeWidth="24" d="M160 560Q60 540 80 640T30 740Q10 790 90 780M566 560Q660 540 636 640T690 720M330 254Q290 170 350 160T370 90M400 254Q440 190 400 170" />
        <path fill="none" strokeLinecap="round" stroke={color} strokeWidth="12" d="M160 560Q60 540 80 640T30 740Q10 790 90 780M566 560Q660 540 636 640T690 720M330 254Q290 170 350 160T370 90M400 254Q440 190 400 170" />
      </>
    ) : misty ? null : (
      <path fill="none" strokeLinecap="round" d="M150 560Q90 600 120 670M570 560Q630 590 606 660" />
    )}
    <circle cx="296" cy="420" r="52" fill="#fff" />
    <circle cx="430" cy="420" r="52" fill="#fff" />
    <g fill={INK} stroke="none">
      <circle cx="304" cy="438" r="17" />
      <circle cx="422" cy="438" r="17" />
    </g>
    {/* Párpados a media asta: siempre medio dormido */}
    <path fill={color} d="M244 420A52 52 0 0 1 348 420ZM378 420A52 52 0 0 1 482 420Z" />
    <path fill="#5b1f2b" d="M272 540Q360 500 452 540Q440 640 360 640Q286 640 272 540Z" />
    <path fill="#fff" strokeWidth="5" d="M300 532L322 526L318 562ZM398 524L420 530L404 560Z" />
    <path fill="#e88a86" strokeWidth="5" d="M318 626Q360 580 404 626Q360 646 318 626Z" />
  </>
);

/** Costura el aspecto de un personaje a partir de un disfraz. */
function dress({ base = 'merchant', hat, ...colors }: CastMember['look']): Costume {
  const costume = COSTUMES[base];
  return {
    ...costume,
    cape: colors.cape ?? costume.cape,
    tunic: colors.tunic ?? costume.tunic,
    gloves: colors.gloves ?? costume.gloves,
    scarf: colors.scarf ?? costume.scarf,
    hair: colors.hair ?? costume.hair,
    skin: colors.skin ?? costume.skin,
    details: null,
    hatBack: hat && COSTUMES[hat].hatBack,
    hat: hat && COSTUMES[hat].hat,
  };
}

interface FigureProps {
  className?: string;
  /** Solo la cabeza, para los diálogos. */
  bust?: boolean;
}

const Figure: React.FC<FigureProps & { label: string; bustBox?: string; children: React.ReactNode }> = ({
  bust, bustBox = '100 60 520 520', className, label, children,
}) => (
  <svg
    viewBox={bust ? bustBox : '90 0 540 810'}
    className={className}
    role="img"
    aria-label={label}
    stroke={INK}
    strokeWidth="7"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

const Body: React.FC<{ costume: Costume; portrait?: string | null; longHair?: boolean; mean?: boolean; isCrying?: boolean }> = ({
  costume, portrait, longHair, mean, isCrying,
}) => (
  <>
    <ellipse cx="360" cy="788" rx="180" ry="16" fill={INK} fillOpacity=".25" stroke="none" />
    <path fill={costume.cape} d="M255 560Q170 700 180 775Q360 810 540 775Q550 700 465 560Z" />
    <path fill="#4a3542" d="M285 700H350V785H270Q268 765 290 755ZM370 700H435V755Q455 765 452 785H370Z" />
    <path fill={costume.gloves} d="M205 690a26 26 0 1 0 52 0a26 26 0 1 0 -52 0ZM463 690a26 26 0 1 0 52 0a26 26 0 1 0 -52 0Z" />
    <path fill={costume.tunic} d="M275 565Q215 600 205 675Q230 690 258 680Q265 640 290 620ZM445 565Q505 600 515 675Q490 690 462 680Q455 640 430 620Z" />
    <path fill={costume.tunic} d="M275 560Q360 535 445 560Q440 650 462 730Q360 750 258 730Q280 650 275 560Z" />
    {costume.details}
    {costume.hatBack}
    {/* La bufanda tapa el cuello de la foto; la barbilla dibujada va por encima */}
    {portrait && (
      <image href={portrait} x="180" y="162" width="360" height="395" preserveAspectRatio="xMidYMax meet" />
    )}
    <path fill={costume.scarf} d="M292 520Q360 500 428 520L440 572Q360 612 280 572Z" />
    {!portrait && <DrawnHead costume={costume} longHair={longHair} mean={mean} isCrying={isCrying} />}
    {costume.hat}
  </>
);

const HeldBalloon: React.FC<Balloon> = (balloon) => (
  <g transform="translate(490 -75) scale(3)" strokeWidth="3.4">
    <path fill="none" d="M40 130Q30 195 -3 255" />
    <BalloonShape {...balloon} />
  </g>
);

interface CharacterProps extends FigureProps {
  avatar: AvatarId;
  /** Cara en dibujo; sin ella se usa la del avatar. */
  portrait: string | null;
  balloon?: Balloon;
}

/** Personaje de quien juega, en estilo cómic. */
export const Character: React.FC<CharacterProps> = ({ avatar, portrait, balloon, ...figure }) => (
  <Figure label={AVATARS.find(({ id }) => id === avatar)!.name} {...figure}>
    {balloon && !figure.bust && <HeldBalloon {...balloon} />}
    <Body costume={COSTUMES[avatar]} portrait={portrait} />
  </Figure>
);

/** Personaje de la historia. */
export const CastFigure: React.FC<FigureProps & { member: CastMember; isCrying?: boolean }> = ({ member: { name, look, balloon, person }, isCrying, ...figure }) => (
  <Figure label={person ? `${name}, ${person.nickname}` : name} bustBox={look.creature && '100 220 520 520'} {...figure}>
    {balloon && !figure.bust && <HeldBalloon {...balloon} />}
    {look.creature ? (
      <Creature color={look.creature} tangled={look.tangled} misty={look.misty} />
    ) : person ? (
      <Body costume={COSTUMES[toAvatarId(person.avatar)]} portrait={person.portrait} isCrying={isCrying} />
    ) : (
      <Body costume={dress(look)} longHair={look.longHair} mean={look.mean} isCrying={isCrying} />
    )}
  </Figure>
);
