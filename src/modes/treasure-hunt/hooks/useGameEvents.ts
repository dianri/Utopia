import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../../lib/supabase';
import {
  GOLDEN_CHEST_RADIUS_METERS,
  GOLDEN_CHEST_VALUE,
  getEventAt,
  getGoldenChestLocation,
  getHuntedPlayer,
} from '../services/gameEvents';
import { getDistanceMeters } from '../../../services/geoUtils';
import { soundEffects } from '../../../services/soundEffects';
import type { GoldenClaims } from '../../../types/game';
import type { GameState } from './useGameState';
import type { SafeZonesApi } from './useSafeZones';
import type { TacticalLogApi } from './useTacticalLog';

const CLOCK_RETRY_MS = 5000;
const CLAIM_RETRY_MS = 2000;

/** Eventos de la partida: cofre dorado, monstruo suelto y niebla. */
export function useGameEvents({
  room, setRoom, roomRef, myPlayer, myPlayerRef, setMyPlayer, players, setPlayers, monsterHuntRef,
  countedGoldenChestsRef, isCombatArenaOpen, isPvPModalOpen, isHospitalModalOpen, structures, addLog,
}: GameState & SafeZonesApi & TacticalLogApi) {
  const gameId = room?.id;
  const isActive = Boolean(room?.eventsEnabled && room.status === 'playing');

  // Hora del servidor: sin ella no hay eventos, porque un reloj mal puesto mostraría otro distinto
  const [clock, setClock] = useState<{ gameId: string; startedAtMs: number; offsetMs: number } | null>(null);
  useEffect(() => {
    if (!isActive || !gameId) return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout>;
    const sync = async () => {
      const sentAt = Date.now();
      const { data, error } = await (supabase.rpc as any)('get_match_clock', { p_game_id: gameId });
      if (cancelled) return;
      if (error || !data?.started_at) {
        console.warn('get_match_clock falló:', error);
        retry = setTimeout(sync, CLOCK_RETRY_MS);
        return;
      }
      setClock({
        gameId,
        startedAtMs: new Date(data.started_at).getTime(),
        offsetMs: new Date(data.now).getTime() - (sentAt + Date.now()) / 2,
      });
    };
    sync();
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [isActive, gameId]);

  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!isActive) return;
    setNow(Date.now());
    const ticker = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(ticker);
  }, [isActive]);

  const elapsedMs = isActive && clock && clock.gameId === gameId ? now + clock.offsetMs - clock.startedAtMs : null;
  const event = room && elapsedMs !== null ? getEventAt(room, elapsedMs) : null;
  const eventIndex = event?.index ?? null;
  const eventType = event?.type ?? null;
  const eventSecondsLeft = event && elapsedMs !== null ? Math.max(0, Math.ceil((event.endMs - elapsedMs) / 1000)) : 0;

  // ---------- Cofre dorado ----------
  const goldenClaim = eventType === 'golden_chest' ? room?.goldenClaims?.[String(eventIndex)] ?? null : null;
  const goldenChest = useMemo(
    () =>
      room && eventType === 'golden_chest' && eventIndex !== null && !goldenClaim
        ? getGoldenChestLocation(room, eventIndex, structures)
        : null,
    [gameId, room?.centerLat, room?.centerLng, room?.playAreaRadius, eventType, eventIndex, goldenClaim, structures]
  );
  const goldenChestDistance =
    goldenChest && myPlayer?.lat != null && myPlayer?.lng != null
      ? getDistanceMeters({ lat: myPlayer.lat, lng: myPlayer.lng }, goldenChest)
      : null;

  const claimingRef = useRef<boolean>(false);
  const nextClaimAtRef = useRef<number>(0);
  const claimGoldenChest = useCallback(async (index: number) => {
    const claimedGameId = roomRef.current?.id;
    if (!claimedGameId || claimingRef.current || Date.now() < nextClaimAtRef.current) return;
    claimingRef.current = true;
    const { data, error } = await (supabase.rpc as any)('claim_golden_chest', {
      p_game_id: claimedGameId,
      p_event_index: index,
    });
    claimingRef.current = false;
    if (error || !data) {
      console.warn('claim_golden_chest falló:', error);
      nextClaimAtRef.current = Date.now() + CLAIM_RETRY_MS;
      return;
    }
    setRoom((prev) =>
      prev && prev.id === claimedGameId
        ? { ...prev, goldenClaims: { ...prev.goldenClaims, [String(index)]: data } }
        : prev
    );
  }, []);

  // Lo abre el primero que llega. En cada segundo se vuelve a mirar: puede estar ya al lado al acabar un duelo.
  useEffect(() => {
    if (eventIndex === null || goldenChestDistance === null || goldenChestDistance > GOLDEN_CHEST_RADIUS_METERS) return;
    const me = myPlayerRef.current;
    if (!me?.isAlive || me.isCriticallyWounded || me.status === 'critically_wounded') return;
    if (isCombatArenaOpen || isPvPModalOpen || isHospitalModalOpen) return;
    claimGoldenChest(eventIndex);
  }, [now, eventIndex, goldenChestDistance, isCombatArenaOpen, isPvPModalOpen, isHospitalModalOpen, claimGoldenChest]);

  // Quién lo abrió llega por la respuesta o por el cambio de la sala en la base de datos, lo que llegue
  // antes. `countedGoldenChestsRef` evita anunciarlo o sumarlo dos veces.
  const goldenClaims: GoldenClaims | undefined = room?.goldenClaims;
  useEffect(() => {
    for (const [index, claim] of Object.entries(goldenClaims ?? {})) {
      if (countedGoldenChestsRef.current.has(index)) continue;
      countedGoldenChestsRef.current.add(index);
      const me = myPlayerRef.current;
      if (claim.id !== me?.id) {
        addLog(`¡${claim.nickname} ha abierto el cofre dorado! Suma ${GOLDEN_CHEST_VALUE} cofres.`, 'warning');
        soundEffects.playAlarm();
        continue;
      }
      const total = (me.chests_opened ?? me.chestsOpened ?? 0) + GOLDEN_CHEST_VALUE;
      const chests = { chests_opened: total, chestsOpened: total };
      myPlayerRef.current = { ...me, ...chests };
      setMyPlayer((prev) => (prev ? { ...prev, ...chests } : null));
      setPlayers((prev) => prev.map((p) => (p.id === me.id ? { ...p, ...chests } : p)));
      addLog(`¡Has abierto el cofre dorado! Sumas ${GOLDEN_CHEST_VALUE} cofres.`, 'loot');
      soundEffects.playLevelUp();
      soundEffects.vibrate([80, 40, 160]);
    }
  }, [goldenClaims, addLog]);

  // ---------- Monstruo suelto ----------
  const huntedPlayer =
    room && eventType === 'loose_monster' && eventIndex !== null ? getHuntedPlayer(players, room.id, eventIndex) : null;
  // Lo lee la simulación de monstruos, que solo corre en el móvil del anfitrión
  monsterHuntRef.current = huntedPlayer?.id ?? null;

  // ---------- Aviso de comienzo ----------
  const announcedRef = useRef<string | null>(null);
  useEffect(() => {
    if (eventIndex === null || !gameId) return;
    const key = `${gameId}:${eventIndex}`;
    if (announcedRef.current === key) return;
    announcedRef.current = key;
    // Al volver a entrar con el cofre dorado ya abierto no hay nada que anunciar
    if (goldenClaim) return;
    soundEffects.vibrate([120, 60, 120]);
    if (eventType === 'golden_chest') {
      soundEffects.playLevelUp();
      addLog(`EVENTO: ha aparecido un cofre dorado. Vale por ${GOLDEN_CHEST_VALUE} y es del primero que llegue.`, 'loot');
    } else if (eventType === 'loose_monster') {
      soundEffects.playMonsterRoar();
      addLog('EVENTO: monstruo suelto. Va a por quien más cofres tiene.', 'warning');
    } else {
      soundEffects.playAlarm();
      addLog('EVENTO: niebla. Solo ves lo que tienes cerca.', 'warning');
    }
  }, [gameId, eventIndex, eventType, goldenClaim, addLog]);

  return {
    activeEvent: goldenClaim ? null : event,
    eventSecondsLeft,
    goldenChest,
    goldenChestDistance,
    huntedPlayer,
    isFoggy: eventType === 'fog',
  };
}

export type GameEventsApi = ReturnType<typeof useGameEvents>;
