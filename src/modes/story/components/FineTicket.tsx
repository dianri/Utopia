import React, { useEffect } from 'react';
import type { Fine } from '../services/chapter';
import { sounds } from '../services/sounds';

/** La multa de la patrulla, para leerla entera y poder compartirla. */
export const FineTicket: React.FC<{ fine: Fine; name: string; onPay: () => void }> = ({ fine, name, onPay }) => {
  useEffect(() => sounds.stamp(), []);
  return (
    <main className="story-panel">
      <article className="story-fine">
        <h1>MULTA</h1>
        <dl>
          <dt>A nombre de</dt>
          <dd>{name}</dd>
          <dt>Por</dt>
          <dd>{fine.reason}</dd>
          <dt>A pagar</dt>
          <dd>{fine.price}</dd>
        </dl>
        <span className="story-stamp">{fine.stamp}</span>
      </article>
      <button type="button" className="story-button main" onClick={onPay}>
        {fine.pay}
      </button>
    </main>
  );
};
