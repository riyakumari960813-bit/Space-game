export const GAME_W = 480;
export const GAME_H = 640;

export const START_LIVES = 3;
export const MAX_LIVES = 5;
export const FIRST_BOSS_AFTER = 30;
export const BOSS_EVERY = 40;
export const WINGMAN_TIME = 12;
export const DROP_CHANCE = 0.14;

export type PlayMode = 'solo' | 'local2p' | 'online';
export type GamePhase = 'MENU' | 'LOBBY' | 'PLAYING' | 'PAUSED' | 'GAMEOVER';

export const JET_SKINS = [
  { id: 'viper', name: 'Sky Viper', color: '#38bdf8' },
  { id: 'hawk', name: 'Solar Hawk', color: '#f59e0b' },
  { id: 'lance', name: 'Void Lance', color: '#c084fc' },
  { id: 'talon', name: 'Emerald Talon', color: '#4ade80' },
] as const;

export type EnemyType = 'grunt' | 'zigzag' | 'shooter' | 'tank' | 'mini' | 'splitter';
export type PowerupKind = 'weapon' | 'missile' | 'rapid' | 'wingman' | 'shield' | 'bomb' | 'heart';

export interface PlayerState {
  id: 1 | 2;
  name: string;
  x: number;
  y: number;
  color: string;
  lives: number;
  weapon: number;
  missiles: number;
  rapid: number;
  shield: number;
  bombs: number;
  cooldown: number;
  missileCooldown: number;
  invuln: number;
}

export interface BulletState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  dmg: number;
  color: string;
  homing?: boolean;
  life?: number;
}

export interface EnemyShotState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

export interface EnemyState {
  type: EnemyType | 'bombed';
  x: number;
  baseX: number;
  y: number;
  r: number;
  hp: number;
  color: string;
  points: number;
  speed: number;
  age: number;
  fire: number;
  hit: number;
}

export interface BossState {
  name: string;
  color: string;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  age: number;
  fire: number;
  pattern: number;
  hit: number;
}

export interface WingmanState {
  x: number;
  y: number;
  time: number;
  cooldown: number;
}

export interface PowerupState {
  x: number;
  y: number;
  r: number;
  kind: PowerupKind;
}

export interface BannerState {
  text: string;
  color: string;
  time: number;
}

export interface ExplosionEvent {
  x: number;
  y: number;
  color: string;
  count: number;
}

export type SoundEvent =
  | 'shoot'
  | 'enemyKill'
  | 'powerup'
  | 'bomb'
  | 'hurt'
  | 'bossSpawn'
  | 'bossFire'
  | 'bossDefeat';

export interface PlayerInput {
  dx: number;
  dy: number;
  firing: boolean;
  pointerX?: number;
  pointerY?: number;
  bombTriggered?: boolean;
}

export interface SimulationState {
  phase: 'PLAYING' | 'PAUSED' | 'GAMEOVER';
  twoPlayer: boolean;
  score: number;
  kills: number;
  bossesDefeated: number;
  spawnTimer: number;
  bossTimer: number;
  bossCount: number;
  boss: BossState | null;
  wingman: WingmanState | null;
  shake: number;
  flash: number;
  banner: BannerState;
  players: PlayerState[];
  bullets: BulletState[];
  enemyShots: EnemyShotState[];
  enemies: EnemyState[];
  powerups: PowerupState[];
}

export interface FloatingTextEvent {
  x: number;
  y: number;
  text: string;
  color: string;
}

export interface StepEvents {
  explosions: ExplosionEvent[];
  popups: FloatingTextEvent[];
  sounds: SoundEvent[];
  bossDefeated: boolean;
  gameOver: boolean;
}

export interface NetworkRoomMember {
  slot: 1 | 2;
  name: string;
  avatarUrl?: string;
  ready: boolean;
  connected: boolean;
}

export interface NetworkLobbySnapshot {
  roomCode: string;
  isPrivate: boolean;
  status: 'WAITING' | 'PLAYING' | 'PAUSED' | 'GAMEOVER';
  members: NetworkRoomMember[];
  hostSlot: 1 | 2;
}
