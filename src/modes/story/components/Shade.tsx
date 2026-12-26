import React from 'react';
import type { ShadeKind } from '../services/chapter';

const DRAWINGS: Record<ShadeKind, React.ReactNode> = {
  plants: (
    <>
      <path fill="#6f8f45" d="M8 94Q2 60 20 46Q18 30 32 26Q48 30 46 46Q58 60 50 94Z" />
      <path fill="#7fa050" d="M46 94Q42 66 58 54Q58 38 72 36Q86 40 84 54Q96 66 90 94Z" />
      <path fill="none" strokeWidth="3" d="M28 90Q26 60 32 40M20 74L28 80M38 64L30 72M68 90Q66 66 72 48M60 78L68 84M78 70L69 78" />
    </>
  ),
  tractor: (
    <>
      <path fill="#c8432b" d="M10 58V38H46V20H78V58Z" />
      <path fill="#cfe9f2" d="M52 26H72V40H52Z" />
      <path fill="#5c6270" d="M18 38V22H24V38Z" />
      <circle cx="68" cy="70" r="25" fill="#3a3140" />
      <circle cx="68" cy="70" r="12" fill="#f2f4ff" />
      <circle cx="22" cy="78" r="17" fill="#3a3140" />
      <circle cx="22" cy="78" r="8" fill="#f2f4ff" />
    </>
  ),
  scarecrow: (
    <>
      <path fill="#8a5a34" d="M46 60H54V98H46Z" />
      <path fill="#3b7fc4" d="M8 44L36 38H64L92 44L90 54L66 54V78H34V54L10 54Z" />
      <circle cx="50" cy="26" r="15" fill="#e6cf9f" />
      <path fill="#d9962b" d="M24 18H76L64 12Q62 0 50 0Q38 0 36 12Z" />
      <path fill="none" strokeWidth="3" strokeLinecap="round" d="M43 24V26M57 24V26M42 33Q50 38 58 33M8 44L2 38M8 50L0 52M92 44L98 38M92 50L100 52" />
    </>
  ),
  sheep: (
    <>
      <path fill="#3a3140" d="M28 74H36V94H28ZM62 74H70V94H62Z" />
      <path fill="#fff6e0" d="M22 78Q8 74 14 60Q8 46 24 42Q30 28 46 34Q60 26 68 38Q84 38 82 54Q92 66 78 76Q66 86 52 80Q36 88 22 78Z" />
      <path fill="#5c4a50" d="M66 40Q80 32 92 42Q96 60 82 64Q68 60 66 40Z" />
      <circle cx="82" cy="48" r="3" fill="#fff" stroke="none" />
    </>
  ),
  bag: (
    <>
      <path fill="none" stroke="#6b4630" strokeWidth="7" strokeLinecap="round" d="M50 98V56M50 72L26 50M50 64L78 40" />
      <path fill="#fff" d="M20 50Q16 20 34 18Q32 4 42 8L46 18L54 6Q64 4 60 18Q82 22 78 50Q50 66 20 50Z" />
      <path fill="none" stroke="#d9482b" strokeWidth="4" d="M36 34H62M38 42H60" />
    </>
  ),
  sign: (
    <>
      <path fill="#8a5a34" d="M44 50H56V98H44Z" />
      <path fill="#d9a273" d="M8 14H78L94 32L78 50H8Z" />
      <path fill="none" strokeWidth="4" strokeLinecap="round" d="M20 26H66M20 38H56" />
    </>
  ),
  stump: (
    <>
      <path fill="#6b4630" d="M22 96Q30 70 24 40H76Q70 70 80 96Z" />
      <ellipse cx="50" cy="40" rx="27" ry="11" fill="#d9a273" />
      <ellipse cx="50" cy="40" rx="13" ry="5" fill="none" strokeWidth="3" />
      <path fill="#d9482b" d="M66 66Q66 54 78 54Q90 54 90 66Z" />
      <path fill="#fff6e0" d="M74 66H82V78H74Z" />
    </>
  ),
};

/** Una cosa corriente que de noche parece otra: hasta que se sabe qué es, solo se ve la sombra. */
export const Shade: React.FC<{ kind: ShadeKind; isKnown?: boolean }> = ({ kind, isKnown }) => (
  <svg
    viewBox="0 0 100 100"
    className={`story-shade ${isKnown ? 'is-known' : ''}`}
    aria-hidden="true"
    stroke="#2b1b2f"
    strokeWidth="4.5"
    strokeLinejoin="round"
  >
    {DRAWINGS[kind]}
  </svg>
);
