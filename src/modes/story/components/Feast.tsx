import React from 'react';

const Plates: React.FC = () => (
  <>
    <g fill="#fff">
      <ellipse cx="64" cy="149" rx="29" ry="9" />
      <ellipse cx="264" cy="152" rx="27" ry="8" />
      <ellipse cx="318" cy="142" rx="20" ry="6" />
    </g>
    <g fill="#e8c36a" strokeWidth="2">
      <circle cx="52" cy="148" r="3" />
      <circle cx="72" cy="151" r="2.5" />
      <circle cx="272" cy="152" r="3" />
      <circle cx="108" cy="160" r="3" />
      <circle cx="232" cy="162" r="2.5" />
    </g>
  </>
);

const Dishes: React.FC = () => (
  <>
    {/* Tortilla con un trozo cortado */}
    <ellipse cx="64" cy="151" rx="31" ry="9" fill="#fff" />
    <path fill="#f2b632" d="M38 140V149Q64 161 90 149V140Z" />
    <ellipse cx="64" cy="140" rx="26" ry="8" fill="#ffd45e" />
    <path fill="#c98a2b" strokeWidth="2.5" d="M64 140L82 134.5Q92 138 88 143Z" />
    {/* Pan */}
    <path fill="#d9a05b" d="M96 131Q92 117 112 116Q134 116 132 131Q114 137 96 131Z" />
    <path fill="none" strokeWidth="2.5" d="M105 120L108 127M114 119L117 126M123 120L125 126" />
    {/* Sandía */}
    <path fill="#4f9a4a" d="M238 126H292Q288 155 265 156Q242 155 238 126Z" />
    <path fill="#e0474c" strokeWidth="2.5" d="M244 126H286Q282 147 265 148Q248 147 244 126Z" />
    <path fill="none" strokeWidth="3" strokeLinecap="round" d="M256 132V135M265 137V140M274 132V135" />
    {/* Táperes apilados */}
    <path fill="#7fd1c7" d="M300 134H338V150H300Z" />
    <path fill="#e87aa8" d="M303 118H335V131H303Z" />
    <path fill="#fff" strokeWidth="3" d="M297 130H341V135H297ZM300 114H338V119H300Z" />
    {/* Botella */}
    <path fill="#3b7fc4" d="M18 142V120L23 113V103H31V113L36 120V142Z" />
    <path fill="#fff" stroke="none" d="M20 123H34V133H20Z" />
  </>
);

/** Mantel, sartén de migas y comida; vacía, solo quedan los platos. Ocupa de 0 a 360 de ancho y de 100 a 172 de alto. */
export const TableTop: React.FC<{ isEmpty?: boolean }> = ({ isEmpty }) => (
  <>
    <path fill="#fff6e0" d="M14 122H346L360 172H0Z" />
    <path fill="#c8432b" stroke="none" d="M50 124H82L70 170H34ZM130 124H162L158 170H122ZM210 124H242L246 170H210ZM290 124H318L334 170H298Z" />
    <ellipse cx="180" cy="145" rx="48" ry="13" fill="#3a3140" />
    <ellipse cx="180" cy="142" rx="39" ry="8" fill={isEmpty ? '#5c5666' : '#e8c36a'} />
    {isEmpty ? <Plates /> : <Dishes />}
  </>
);

/** La mesa entera, para ponerla en el mapa. */
export const FeastTable: React.FC<{ isEmpty?: boolean }> = ({ isEmpty }) => (
  <svg viewBox="-4 96 368 116" className="story-feast" aria-hidden="true" stroke="#2b1b2f" strokeWidth="4" strokeLinejoin="round">
    <path fill="#6b4630" d="M22 168H36V208H22ZM324 168H338V208H324Z" />
    <TableTop isEmpty={isEmpty} />
  </svg>
);
