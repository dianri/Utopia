import { useEffect, useRef, useState, useCallback } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../../../lib/supabase';
import type {
  Monster,
  GhostPing,
  SupplyCrate,
  PlayerStatus,
  StructureType,
  DroppedItem,
  Pet,
  WildPet,
  PlayerSpeed,
} from '../../../types/game';
import { soundEffects } from '../../../services/soundEffects';

export interface RealtimeCallbacks {
  onMonsterUpdate?: (monster: Monster) => void;
  onMonstersUpdate?: (monsters: Monster[]) => void;
  onChestTransition?: (payload: {
    currentChestIndex: number;
    treasureLat: number;
    treasureLng: number;
    newMonster?: Monster;
    monsters?: Monster[];
  }) => void;
  onPlayerMove?: (payload: {
    playerId?: string;
    userId?: string;
    lat: number;
    lng: number;
    hp?: number;
    isAlive?: boolean;
    status?: PlayerStatus;
    isCriticallyWounded?: boolean;
    isWounded?: boolean;
    insideBuildingId?: string | null;
    insideBuildingType?: StructureType | null;
    pets?: Pet[];
  }) => void;
  onPlayerHealed?: (payload: {
    id?: string;
    playerId?: string;
    userId?: string;
    hp: number;
    isWounded: boolean;
    status: PlayerStatus;
    isCriticallyWounded: boolean;
    pets?: Pet[];
    timestamp?: number;
  }) => void;
  onPlayerDamaged?: (payload: { playerId: string; damage: number; currentHp: number }) => void;
  onMonsterDamaged?: (payload: { damage: number; fromPlayerId: string; currentHp: number; monsterId?: string }) => void;
  onMonsterTaunted?: (payload: { playerId: string; playerNickname: string; durationMs: number }) => void;
  onGhostPing?: (ping: GhostPing) => void;
  onRadarActivated?: (payload: { activatedBy: string; expiresAt: number }) => void;
  onCrateLooted?: (payload: { crateId: string; playerId: string; playerNickname: string; weaponName: string }) => void;
  onPlayerRevived?: (payload: { revivedPlayerId: string; reviverNickname: string }) => void;
  onChestCountdown?: (payload: { secondsRemaining: number; holdersCount: number }) => void;
  onChestProgress?: (payload: { phase: number; step: number; updatedByNickname?: string }) => void;
  onChestInteracting?: (payload: { isInteracting: boolean; playerId: string }) => void;
  onItemDropped?: (dropped: DroppedItem) => void;
  onItemPicked?: (payload: { droppedItemId: string; playerId: string }) => void;
  onPetAdopted?: (payload: { wildPetId: string; playerId: string; playerNickname: string; pet: Pet }) => void;
  onNewAirdrop?: (payload: { crate: SupplyCrate }) => void;
  onNewWildPet?: (payload: { wildPet: WildPet }) => void;
  onEntitySpawned?: (payload: { type: 'crate' | 'pet' | 'dropped_item'; entity: any; timestamp: number }) => void;
  onEntityCollected?: (payload: { type: 'crate' | 'pet' | 'dropped_item'; entityId: string }) => void;
  onRequestStateSync?: () => void;
  onFullStateSync?: (payload: {
    monster: Monster;
    monsters?: Monster[];
    crates: SupplyCrate[];
    chestCountdown: number;
    holdersCount: number;
    chestPhase?: number;
    chestStep?: number;
    currentChestIndex?: number;
    treasureLat?: number;
    treasureLng?: number;
    droppedItems?: DroppedItem[];
    wildPets?: WildPet[];
    playerSpeed?: PlayerSpeed;
  }) => void;
  onGameCancelled?: (payload: { reason?: string }) => void;
  onGameVictory?: (payload: { winnerTeam: boolean; unlockedBy: string }) => void;
  onRematchReady?: (payload: { code: string; nickname: string }) => void;
  onPvPEncounter?: (payload: { combatId: string; player1Id: string; player2Id: string }) => void;
  onPvPEncounterEnd?: (payload: { combatId: string; winnerId?: string; loserId?: string }) => void;
  onPvPPlayerDefeated?: (payload: { winnerId?: string; loserId: string; timestamp?: number }) => void;
  onChestClaimed?: (payload: { playerId: string; playerNickname: string; chestIndex: number }) => void;
  onPresenceSync?: (activeUserIds: string[], presenceState: Record<string, any[]>) => void;
  onHostMigrated?: (payload: { newHostPlayerId: string; newHostUserId: string; newHostNickname: string }) => void;
  onMonsterAIHeartbeat?: (payload: { timestamp: number; hostId: string }) => void;
  onMonsterStatusUpdated?: (payload: { monsterId: string; status: string; hp: number; defeatedBy?: string }) => void;
}

export function useGameRealtime(
  roomCode: string | null,
  myPlayerId: string | null,
  myUserId: string | null,
  callbacks: RealtimeCallbacks,
  isHost?: boolean,
  gameId?: string | null,
  gameStatus?: string | null,
  connectionEpoch?: number
) {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const isSubscribedRef = useRef<boolean>(false);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [onlineUsers, setOnlineUsers] = useState<string[]>([]);
  const [presenceState, setPresenceState] = useState<Record<string, any[]>>({});
  const joinedAtRef = useRef<number>(Date.now());
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  // Keep-alive de actividad del Host (cada 2 minutos) para evitar que la sala expire
  useEffect(() => {
    if (!isHost || !gameId) return;
    if (gameStatus && gameStatus !== 'lobby' && gameStatus !== 'playing') return;

    const touchGameActivity = async () => {
      try {
        await (supabase.from('games') as any)
          .update({ updated_at: new Date().toISOString() })
          .eq('id', gameId);
      } catch (err) {
        console.warn('Error al enviar pulso de actividad del host:', err);
      }
    };

    // Actualización inicial
    touchGameActivity();

    const interval = setInterval(touchGameActivity, 120_000); // 2 minutos

    return () => clearInterval(interval);
  }, [isHost, gameId, gameStatus]);

  useEffect(() => {
    const targetRoomId = gameId || roomCode;
    if (!targetRoomId || !myPlayerId) {
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
        isSubscribedRef.current = false;
        setIsConnected(false);
      }
      return;
    }

    // Estandarización del canal usando game.id (UUID)
    const channelName = `game_room:${targetRoomId}`;
    const channel = supabase.channel(channelName, {
      config: {
        broadcast: { ack: false, self: false },
        presence: { key: myUserId || myPlayerId },
      },
    });

    // 1. ESCUCHAR ACTUALIZACIONES DEL MONSTRUO
    channel.on('broadcast', { event: 'monster_update' }, ({ payload }) => {
      callbacksRef.current.onMonsterUpdate?.(payload.monster);
    });

    channel.on('broadcast', { event: 'monsters_update' }, ({ payload }) => {
      callbacksRef.current.onMonstersUpdate?.(payload.monsters);
    });

    // 1.1. TRANSICIÓN SECUENCIAL DE COFRE Y MONSTRUOS
    channel.on('broadcast', { event: 'chest_transition' }, ({ payload }) => {
      callbacksRef.current.onChestTransition?.(payload);
    });

    // 2. ESCUCHAR MOVIMIENTO DE JUGADORES
    channel.on('broadcast', { event: 'player_move' }, ({ payload }) => {
      console.log('[Realtime:Move] Receive:', payload);
      callbacksRef.current.onPlayerMove?.(payload);
    });

    // 3. DAÑO A JUGADOR
    channel.on('broadcast', { event: 'player_hit' }, ({ payload }) => {
      callbacksRef.current.onPlayerDamaged?.(payload);
    });

    // 4. DAÑO AL MONSTRUO
    channel.on('broadcast', { event: 'monster_damaged' }, ({ payload }) => {
      callbacksRef.current.onMonsterDamaged?.(payload);
    });

    // 4.1. ACTUALIZACIÓN DE ESTADO DEL MONSTRUO (HERIDO / DERROTADO)
    channel.on('broadcast', { event: 'monster_status_updated' }, ({ payload }) => {
      callbacksRef.current.onMonsterStatusUpdated?.(payload);
    });

    // 4.2. PROVOCACIÓN DEL TANQUE
    channel.on('broadcast', { event: 'monster_taunted' }, ({ payload }) => {
      callbacksRef.current.onMonsterTaunted?.(payload);
    });

    // 5. PINGS DE FANTASMA
    channel.on('broadcast', { event: 'ghost_ping' }, ({ payload }) => {
      soundEffects.playGhostPing();
      callbacksRef.current.onGhostPing?.(payload.ping);
    });

    // 6. ACTIVACIÓN DE RADAR
    channel.on('broadcast', { event: 'radar_activated' }, ({ payload }) => {
      soundEffects.playRadarPing();
      callbacksRef.current.onRadarActivated?.(payload);
    });

    // 7. CAJA SAQUEADA
    channel.on('broadcast', { event: 'crate_looted' }, ({ payload }) => {
      soundEffects.playCrateLoot();
      callbacksRef.current.onCrateLooted?.(payload);
      if (payload?.crateId) {
        callbacksRef.current.onEntityCollected?.({ type: 'crate', entityId: payload.crateId });
      }
    });

    // 8. JUGADOR REVIVIDO
    channel.on('broadcast', { event: 'player_revived' }, ({ payload }) => {
      callbacksRef.current.onPlayerRevived?.(payload);
    });

    // 8.1. JUGADOR CURADO / ESTABILIZADO (HOSPITAL O REFUGIO)
    channel.on('broadcast', { event: 'player_healed' }, ({ payload }) => {
      console.log('[Realtime:Healed] Receive:', payload);
      callbacksRef.current.onPlayerHealed?.(payload);
    });

    // 9. CUENTA ATRÁS DEL COFRE (VICTORIA)
    channel.on('broadcast', { event: 'chest_countdown' }, ({ payload }) => {
      callbacksRef.current.onChestCountdown?.(payload);
    });

    // 9.1. PROGRESO COOPERATIVO DE FASES DEL COFRE
    channel.on('broadcast', { event: 'chest_progress' }, ({ payload }) => {
      callbacksRef.current.onChestProgress?.(payload);
    });

    // 9.2. INTERACCIÓN ACTIVA CON EL COFRE (ALERTA DE DEFENSA DEL MONSTRUO)
    channel.on('broadcast', { event: 'chest_interacting' }, ({ payload }) => {
      callbacksRef.current.onChestInteracting?.(payload);
    });

    // 9.3. DESCARTE DE OBJETOS EN EL MAPA
    channel.on('broadcast', { event: 'item_dropped' }, ({ payload }) => {
      callbacksRef.current.onItemDropped?.(payload.dropped);
      if (payload?.dropped) {
        callbacksRef.current.onEntitySpawned?.({ type: 'dropped_item', entity: payload.dropped, timestamp: Date.now() });
      }
    });

    // 9.4. RECOLECCIÓN DE OBJETOS DESCARTADOS
    channel.on('broadcast', { event: 'item_picked' }, ({ payload }) => {
      callbacksRef.current.onItemPicked?.(payload);
      if (payload?.droppedItemId) {
        callbacksRef.current.onEntityCollected?.({ type: 'dropped_item', entityId: payload.droppedItemId });
      }
    });

    // 9.5. ADOPCIÓN DE MASCOTA SILVESTRE EN EL MAPA
    channel.on('broadcast', { event: 'pet_adopted' }, ({ payload }) => {
      callbacksRef.current.onPetAdopted?.(payload);
      if (payload?.wildPetId) {
        callbacksRef.current.onEntityCollected?.({ type: 'pet', entityId: payload.wildPetId });
      }
    });

    // 9.6. NUEVO AIRDROP DINÁMICO
    channel.on('broadcast', { event: 'new_airdrop' }, ({ payload }) => {
      callbacksRef.current.onNewAirdrop?.(payload);
      if (payload?.crate) {
        callbacksRef.current.onEntitySpawned?.({ type: 'crate', entity: payload.crate, timestamp: Date.now() });
      }
    });

    // 9.7. NUEVA MASCOTA SILVESTRE DINÁMICA
    channel.on('broadcast', { event: 'new_wild_pet' }, ({ payload }) => {
      callbacksRef.current.onNewWildPet?.(payload);
      if (payload?.wildPet) {
        callbacksRef.current.onEntitySpawned?.({ type: 'pet', entity: payload.wildPet, timestamp: Date.now() });
      }
    });

    // 9.8. ENTIDAD ENGÉNDRADA DINÁMICAMENTE (Cajas, Mascotas, Botín)
    channel.on('broadcast', { event: 'entity_spawned' }, ({ payload }) => {
      console.log(`📦 [Realtime] Nueva entidad recibida en tiempo real [${payload?.type}]:`, payload?.entity);
      callbacksRef.current.onEntitySpawned?.(payload);
      if (payload?.type === 'crate' && payload?.entity) {
        callbacksRef.current.onNewAirdrop?.({ crate: payload.entity });
      } else if (payload?.type === 'pet' && payload?.entity) {
        callbacksRef.current.onNewWildPet?.({ wildPet: payload.entity });
      } else if (payload?.type === 'dropped_item' && payload?.entity) {
        callbacksRef.current.onItemDropped?.(payload.entity);
      }
    });

    // 9.9. RETIRADA / RECOGIDA DE ENTIDADES EN TIEMPO REAL
    channel.on('broadcast', { event: 'entity_collected' }, ({ payload }) => {
      console.log(`🗑️ [Realtime] Entidad retirada/recogida en tiempo real [${payload?.type}]:`, payload?.entityId);
      callbacksRef.current.onEntityCollected?.(payload);
    });

    // 10. PETICIÓN DE SINCRONIZACIÓN DE ESTADO (LATE JOIN)
    channel.on('broadcast', { event: 'request_state_sync' }, () => {
      callbacksRef.current.onRequestStateSync?.();
    });

    // 11. RESPUESTA CON ESTADO COMPLETO DEL JUEGO
    channel.on('broadcast', { event: 'full_state_sync' }, ({ payload }) => {
      callbacksRef.current.onFullStateSync?.(payload);
    });

    // 12. CANCELACIÓN / ABORTO DE PARTIDA POR EL HOST
    channel.on('broadcast', { event: 'game_cancelled' }, ({ payload }) => {
      callbacksRef.current.onGameCancelled?.(payload);
    });

    // 12.1. VICTORIA DEFINITIVA (COFRE DESBLOQUEADO)
    channel.on('broadcast', { event: 'game_victory' }, ({ payload }) => {
      callbacksRef.current.onGameVictory?.(payload);
    });

    // 12.1.1. REVANCHA: OTRO JUGADOR YA HA CREADO LA SALA
    channel.on('broadcast', { event: 'rematch_ready' }, ({ payload }) => {
      callbacksRef.current.onRematchReady?.(payload);
    });

    // 12.2. ENCUENTRO PVP ENTRE JUGADORES
    channel.on('broadcast', { event: 'pvp_encounter' }, ({ payload }) => {
      callbacksRef.current.onPvPEncounter?.(payload);
    });

    channel.on('broadcast', { event: 'pvp_combat_initiated' }, ({ payload }) => {
      callbacksRef.current.onPvPEncounter?.({
        combatId: payload.combatId,
        player1Id: payload.attackerId || payload.player1Id,
        player2Id: payload.defenderId || payload.player2Id,
      });
    });

    channel.on('broadcast', { event: 'pvp_encounter_end' }, ({ payload }) => {
      callbacksRef.current.onPvPEncounterEnd?.(payload);
    });

    channel.on('broadcast', { event: 'pvp_player_defeated' }, ({ payload }) => {
      callbacksRef.current.onPvPPlayerDefeated?.(payload);
    });

    // 12.3. RECLAMO DE COFRE EN MODO COMPETITIVO
    channel.on('broadcast', { event: 'chest_claimed' }, ({ payload }) => {
      callbacksRef.current.onChestClaimed?.(payload);
    });

    // 12.4. RELEVO DETERMINISTA DE ANFITRIÓN (HOST MIGRATION)
    channel.on('broadcast', { event: 'host_migrated' }, ({ payload }) => {
      callbacksRef.current.onHostMigrated?.(payload);
    });

    // 12.5. LATIDO / HEARTBEAT DE LA IA DEL MONSTRUO (FAILOVER WATCHDOG)
    channel.on('broadcast', { event: 'monster_ai_heartbeat' }, ({ payload }) => {
      callbacksRef.current.onMonsterAIHeartbeat?.(payload);
    });

    // 13. PRESENCE (QUIÉN ESTÁ ONLINE Y DETECCIÓN DE DESCONEXIÓN DEL HOST)
    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        setPresenceState(state);
        const users = Object.keys(state);
        setOnlineUsers(users);
        callbacksRef.current.onPresenceSync?.(users, state);
      })
      .on('presence', { event: 'join' }, () => {
        const state = channel.presenceState();
        setPresenceState(state);
        const users = Object.keys(state);
        setOnlineUsers(users);
        callbacksRef.current.onPresenceSync?.(users, state);
      })
      .on('presence', { event: 'leave' }, () => {
        const state = channel.presenceState();
        setPresenceState(state);
        const users = Object.keys(state);
        setOnlineUsers(users);
        callbacksRef.current.onPresenceSync?.(users, state);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          isSubscribedRef.current = true;
          setIsConnected(true);
          await channel.track({
            playerId: myPlayerId,
            userId: myUserId,
            onlineAt: new Date().toISOString(),
            joinedAt: joinedAtRef.current,
          });
        } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          isSubscribedRef.current = false;
          setIsConnected(false);
        }
      });

    channelRef.current = channel;

    return () => {
      isSubscribedRef.current = false;
      if (channelRef.current) {
        supabase.removeChannel(channelRef.current);
        channelRef.current = null;
        setIsConnected(false);
      }
      // En otra sala, los conectados de la anterior no cuentan para elegir anfitrión
      setPresenceState({});
    };
  }, [roomCode, gameId, myPlayerId, myUserId, connectionEpoch]);

  // EMISORES BROADCAST

  const broadcastMonsterUpdate = useCallback((monster: Monster) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'monster_update',
      payload: { monster },
    });
  }, []);

  const broadcastPlayerMove = useCallback(
    (
      lat: number,
      lng: number,
      hp?: number,
      isAlive?: boolean,
      status?: PlayerStatus,
      isCriticallyWounded?: boolean,
      insideBuildingId?: string | null,
      insideBuildingType?: StructureType | null,
      pets?: Pet[]
    ) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      const payload = {
        id: myPlayerId,
        userId: myUserId,
        playerId: myPlayerId,
        lat,
        lng,
        hp,
        isAlive,
        status,
        isCriticallyWounded,
        isWounded: isCriticallyWounded ?? (hp !== undefined ? hp <= 1 : false),
        insideBuildingId,
        insideBuildingType,
        pets,
      };
      console.log('[Realtime:Move] Emit:', payload);
      channelRef.current.send({
        type: 'broadcast',
        event: 'player_move',
        payload,
      });
    },
    [myUserId, myPlayerId]
  );

  const broadcastPlayerHealed = useCallback(
    (
      playerId: string,
      newHp: number,
      status: PlayerStatus = 'active',
      isCriticallyWounded: boolean = false,
      pets?: Pet[]
    ) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      const payload = {
        id: playerId,
        playerId,
        userId: myUserId,
        hp: newHp,
        isWounded: false,
        status: status || 'active',
        isCriticallyWounded: false,
        pets,
        timestamp: Date.now(),
      };
      console.log('[Realtime:Healed] Emit:', payload);
      channelRef.current.send({
        type: 'broadcast',
        event: 'player_healed',
        payload,
      });
    },
    [myUserId]
  );

  const broadcastPlayerHit = useCallback((playerId: string, damage: number, currentHp: number) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'player_hit',
      payload: { playerId, damage, currentHp },
    });
  }, []);

  const broadcastMonsterDamaged = useCallback(
    (damage: number, currentHp: number, monsterId?: string) => {
      if (!channelRef.current || !isSubscribedRef.current || !myPlayerId) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'monster_damaged',
        payload: { damage, fromPlayerId: myPlayerId, currentHp, monsterId },
      });
    },
    [myPlayerId]
  );

  const broadcastMonsterStatusUpdated = useCallback(
    (monsterId: string, status: string, hp: number, defeatedBy?: string) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'monster_status_updated',
        payload: { monsterId, status, hp, defeatedBy },
      });
    },
    []
  );

  const broadcastGhostPing = useCallback((ping: GhostPing) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'ghost_ping',
      payload: { ping },
    });
  }, []);

  const broadcastMonsterTaunted = useCallback((playerNickname: string, durationMs: number) => {
    if (!channelRef.current || !isSubscribedRef.current || !myPlayerId) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'monster_taunted',
      payload: { playerId: myPlayerId, playerNickname, durationMs },
    });
  }, [myPlayerId]);

  const broadcastRadarActivated = useCallback((nickname: string, expiresAt: number) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'radar_activated',
      payload: { activatedBy: nickname, expiresAt },
    });
  }, []);

  const broadcastCrateLooted = useCallback((crateId: string, playerNickname: string, weaponName: string) => {
    if (!channelRef.current || !isSubscribedRef.current || !myPlayerId) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'crate_looted',
      payload: { crateId, playerId: myPlayerId, playerNickname, weaponName },
    });
    channelRef.current.send({
      type: 'broadcast',
      event: 'entity_collected',
      payload: { type: 'crate', entityId: crateId },
    });
  }, [myPlayerId]);

  const broadcastPlayerRevived = useCallback((revivedPlayerId: string, reviverNickname: string) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'player_revived',
      payload: { revivedPlayerId, reviverNickname },
    });
  }, []);

  const broadcastChestCountdown = useCallback((secondsRemaining: number, holdersCount: number) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'chest_countdown',
      payload: { secondsRemaining, holdersCount },
    });
  }, []);

  const broadcastChestProgress = useCallback((phase: number, step: number, nickname?: string) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'chest_progress',
      payload: { phase, step, updatedByNickname: nickname },
    });
  }, []);

  const broadcastChestInteracting = useCallback((isInteracting: boolean) => {
    if (!channelRef.current || !isSubscribedRef.current || !myPlayerId) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'chest_interacting',
      payload: { isInteracting, playerId: myPlayerId },
    });
  }, [myPlayerId]);

  const broadcastItemDropped = useCallback((dropped: DroppedItem) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'item_dropped',
      payload: { dropped },
    });
    channelRef.current.send({
      type: 'broadcast',
      event: 'entity_spawned',
      payload: { type: 'dropped_item', entity: dropped, timestamp: Date.now() },
    });
  }, []);

  const broadcastItemPicked = useCallback((droppedItemId: string) => {
    if (!channelRef.current || !isSubscribedRef.current || !myPlayerId) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'item_picked',
      payload: { droppedItemId, playerId: myPlayerId },
    });
    channelRef.current.send({
      type: 'broadcast',
      event: 'entity_collected',
      payload: { type: 'dropped_item', entityId: droppedItemId },
    });
  }, [myPlayerId]);

  const broadcastPetAdopted = useCallback((wildPetId: string, playerNickname: string, pet: Pet) => {
    if (!channelRef.current || !isSubscribedRef.current || !myPlayerId) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'pet_adopted',
      payload: { wildPetId, playerId: myPlayerId, playerNickname, pet },
    });
    channelRef.current.send({
      type: 'broadcast',
      event: 'entity_collected',
      payload: { type: 'pet', entityId: wildPetId },
    });
  }, [myPlayerId]);

  const broadcastNewAirdrop = useCallback((crate: SupplyCrate) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'new_airdrop',
      payload: { crate },
    });
    channelRef.current.send({
      type: 'broadcast',
      event: 'entity_spawned',
      payload: { type: 'crate', entity: crate, timestamp: Date.now() },
    });
  }, []);

  const broadcastNewWildPet = useCallback((wildPet: WildPet) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'new_wild_pet',
      payload: { wildPet },
    });
    channelRef.current.send({
      type: 'broadcast',
      event: 'entity_spawned',
      payload: { type: 'pet', entity: wildPet, timestamp: Date.now() },
    });
  }, []);

  const broadcastSpawnEntity = useCallback(
    (entityType: 'crate' | 'pet' | 'dropped_item', entityData: any) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'entity_spawned',
        payload: {
          type: entityType,
          entity: entityData,
          timestamp: Date.now(),
        },
      });
    },
    []
  );

  const broadcastEntityCollected = useCallback(
    (entityType: 'crate' | 'pet' | 'dropped_item', entityId: string) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'entity_collected',
        payload: {
          type: entityType,
          entityId,
        },
      });
    },
    []
  );

  const broadcastRequestStateSync = useCallback(() => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'request_state_sync',
      payload: {},
    });
  }, []);

  const broadcastMonstersUpdate = useCallback((monsters: Monster[]) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'monsters_update',
      payload: { monsters },
    });
  }, []);

  const broadcastChestTransition = useCallback(
    (payload: {
      currentChestIndex: number;
      treasureLat: number;
      treasureLng: number;
      newMonster?: Monster;
      monsters?: Monster[];
    }) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'chest_transition',
        payload,
      });
    },
    []
  );

  const broadcastFullStateSync = useCallback((state: {
    monster: Monster;
    monsters?: Monster[];
    crates: SupplyCrate[];
    chestCountdown: number;
    holdersCount: number;
    chestPhase?: number;
    chestStep?: number;
    currentChestIndex?: number;
    treasureLat?: number;
    treasureLng?: number;
    droppedItems?: DroppedItem[];
    wildPets?: WildPet[];
    playerSpeed?: PlayerSpeed;
  }) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'full_state_sync',
      payload: state,
    });
  }, []);

  const broadcastGameCancelled = useCallback((reason: string = 'Misión abortada por el anfitrión') => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'game_cancelled',
      payload: { reason },
    });
  }, []);

  const broadcastGameVictory = useCallback((winnerTeam: boolean = true, unlockedBy: string = 'Escuadra') => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    channelRef.current.send({
      type: 'broadcast',
      event: 'game_victory',
      payload: { winnerTeam, unlockedBy },
    });
  }, []);

  const broadcastRematchReady = useCallback(async (code: string, nickname: string) => {
    if (!channelRef.current || !isSubscribedRef.current) return;
    await channelRef.current.send({ type: 'broadcast', event: 'rematch_ready', payload: { code, nickname } });
  }, []);

  const broadcastPvPEncounter = useCallback(
    (payload: { combatId: string; player1Id: string; player2Id: string; attackerId?: string; defenderId?: string }) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      const fullPayload = {
        combatId: payload.combatId,
        player1Id: payload.player1Id,
        player2Id: payload.player2Id,
        attackerId: payload.attackerId || payload.player1Id,
        defenderId: payload.defenderId || payload.player2Id,
      };
      channelRef.current.send({
        type: 'broadcast',
        event: 'pvp_encounter',
        payload: fullPayload,
      });
      channelRef.current.send({
        type: 'broadcast',
        event: 'pvp_combat_initiated',
        payload: fullPayload,
      });
    },
    []
  );

  const broadcastPvPEncounterEnd = useCallback(
    (payload: { combatId: string; winnerId?: string; loserId?: string }) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'pvp_encounter_end',
        payload,
      });
    },
    []
  );

  const broadcastPvPPlayerDefeated = useCallback(
    (payload: { winnerId: string; loserId: string; timestamp?: number }) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'pvp_player_defeated',
        payload: {
          ...payload,
          timestamp: payload.timestamp || Date.now(),
        },
      });
    },
    []
  );

  const broadcastChestClaimed = useCallback(
    (payload: { playerId: string; playerNickname: string; chestIndex: number }) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'chest_claimed',
        payload,
      });
    },
    []
  );

  const broadcastHostMigrated = useCallback(
    (payload: { newHostPlayerId: string; newHostUserId: string; newHostNickname: string }) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'host_migrated',
        payload,
      });
    },
    []
  );

  const broadcastMonsterAIHeartbeat = useCallback(
    (payload: { timestamp: number; hostId: string }) => {
      if (!channelRef.current || !isSubscribedRef.current) return;
      channelRef.current.send({
        type: 'broadcast',
        event: 'monster_ai_heartbeat',
        payload,
      });
    },
    []
  );

  return {
    isConnected,
    onlineUsers,
    presenceState,
    channel: channelRef.current,
    broadcastSpawnEntity,
    broadcastEntityCollected,
    broadcastMonsterUpdate,
    broadcastMonstersUpdate,
    broadcastChestTransition,
    broadcastPlayerMove,
    broadcastPlayerHit,
    broadcastMonsterDamaged,
    broadcastMonsterStatusUpdated,
    broadcastGhostPing,
    broadcastMonsterTaunted,
    broadcastRadarActivated,
    broadcastCrateLooted,
    broadcastPlayerRevived,
    broadcastPlayerHealed,
    broadcastChestCountdown,
    broadcastChestProgress,
    broadcastChestInteracting,
    broadcastItemDropped,
    broadcastItemPicked,
    broadcastPetAdopted,
    broadcastNewAirdrop,
    broadcastNewWildPet,
    broadcastRequestStateSync,
    broadcastFullStateSync,
    broadcastGameCancelled,
    broadcastGameVictory,
    broadcastRematchReady,
    broadcastPvPEncounter,
    broadcastPvPEncounterEnd,
    broadcastPvPPlayerDefeated,
    broadcastChestClaimed,
    broadcastHostMigrated,
    broadcastMonsterAIHeartbeat,
  };
}
