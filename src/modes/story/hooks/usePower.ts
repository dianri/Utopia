import { createContext, useContext } from 'react';
import type { AvatarId } from '../services/avatars';

/** Disfraz de quien juega. */
export const AvatarContext = createContext<AvatarId | null>(null);

/** Si quien juega lleva ese disfraz, y por tanto tiene su poder. */
export const usePower = (avatar: AvatarId) => useContext(AvatarContext) === avatar;
