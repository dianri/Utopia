import React from 'react';

/** Tapa lo que hay debajo mientras se espera. El aro gira aunque el móvil esté ocupado calculando. */
export const Loading: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="story-loading" role="status">
    <span aria-hidden="true" />
    <p>{children}</p>
  </div>
);
