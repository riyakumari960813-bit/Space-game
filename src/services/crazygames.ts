import { soundEngine } from './audio';

export interface CrazyGamesUser {
  username: string;
  profilePictureUrl: string;
}

export interface CrazyGamesSettings {
  muteAudio?: boolean;
  disableChat?: boolean;
}

interface CrazyGamesSDKInstance {
  environment: 'crazygames' | 'local' | 'disabled';
  init: () => Promise<void>;
  game: {
    settings: CrazyGamesSettings;
    isInstantMultiplayer?: boolean;
    gameplayStart: () => void;
    gameplayStop: () => void;
    happytime: () => Promise<void> | void;
    loadingStart: () => void;
    loadingStop: () => void;
    inviteLink: (params: Record<string, string>) => string;
    showInviteButton?: (params: Record<string, string>) => string | void;
    hideInviteButton?: () => void;
    getInviteParam?: (key: string) => string | null;
    addSettingsChangeListener: (cb: (settings: CrazyGamesSettings) => void) => void;
    removeSettingsChangeListener: (cb: (settings: CrazyGamesSettings) => void) => void;
  };
  data: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
    removeItem: (key: string) => void;
    clear: () => void;
  };
  user: {
    isUserAccountAvailable: boolean;
    getUser: () => Promise<CrazyGamesUser | null>;
    getUserToken: () => Promise<string>;
    showAuthPrompt: () => Promise<CrazyGamesUser>;
    addAuthListener: (cb: (user: CrazyGamesUser | null) => void) => void;
    removeAuthListener: (cb: (user: CrazyGamesUser | null) => void) => void;
  };
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK: CrazyGamesSDKInstance;
    };
  }
}

export interface ProgressSaveData {
  bestScore: number;
  totalKills: number;
  totalBosses: number;
  runsPlayed: number;
  autoFireMobile: boolean;
  jetColor: string;
  guestPilotId: string;
  pilotName: string;
}

export interface LinkedAccountProfile {
  accountId: string;
  provider: 'crazygames' | 'guest';
  username: string;
  profilePictureUrl?: string;
  bestScore: number;
  totalKills: number;
  totalBosses: number;
  runsPlayed: number;
  rank?: number;
}

export interface LeaderboardEntry {
  accountId: string;
  username: string;
  provider: 'crazygames' | 'guest';
  profilePictureUrl?: string;
  bestScore: number;
  totalBosses: number;
}

const SAVE_KEY = 'neon_starfighter_save_v1';
const LEGACY_BEST_KEY = 'neon_starfighter_best';

function makeGuestId(): string {
  return 'pilot_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

function defaultProgress(): ProgressSaveData {
  let legacyBest = 0;
  try {
    legacyBest = Number(localStorage.getItem(LEGACY_BEST_KEY)) || 0;
  } catch {
    // ignore storage errors
  }
  return {
    bestScore: legacyBest,
    totalKills: 0,
    totalBosses: 0,
    runsPlayed: 0,
    autoFireMobile: true,
    jetColor: '#38bdf8',
    guestPilotId: makeGuestId(),
    pilotName: 'Pilot-' + Math.floor(100 + Math.random() * 900),
  };
}

class CrazyGamesService {
  private initialized = false;
  private environment: 'crazygames' | 'local' | 'disabled' = 'disabled';
  private user: CrazyGamesUser | null = null;
  private isPlaying = false;
  private settingsListener: ((s: CrazyGamesSettings) => void) | null = null;
  private authListeners = new Set<(user: CrazyGamesUser | null) => void>();

  public async init(): Promise<{
    environment: 'crazygames' | 'local' | 'disabled';
    user: CrazyGamesUser | null;
    sdkMuted: boolean;
  }> {
    if (this.initialized) {
      return {
        environment: this.environment,
        user: this.user,
        sdkMuted: soundEngine.isSdkMuted(),
      };
    }

    // Check URL override for local QA testing (?muteAudio=true)
    const params = new URLSearchParams(window.location.search);
    if (params.get('muteAudio') === 'true') {
      soundEngine.setSdkMuted(true);
    }

    const sdk = window.CrazyGames?.SDK;
    if (!sdk) {
      this.initialized = true;
      this.environment = 'disabled';
      return {
        environment: 'disabled',
        user: null,
        sdkMuted: soundEngine.isSdkMuted(),
      };
    }

    try {
      await sdk.init();
      this.environment = sdk.environment || 'local';

      // When running outside CrazyGames / localhost, SDK sets environment to 'disabled'
      // and accessing any module getter (game, user, etc.) throws sdkDisabled.
      if (this.environment === 'disabled' || sdk.environment === 'disabled') {
        this.environment = 'disabled';
        this.initialized = true;
        return {
          environment: 'disabled',
          user: null,
          sdkMuted: soundEngine.isSdkMuted(),
        };
      }

      try {
        sdk.game.loadingStart();
      } catch {
        // ignore if unsupported in current state
      }

      // Sync initial audio mute preference from SDK
      try {
        const initialSettings = sdk.game.settings;
        if (initialSettings?.muteAudio) {
          soundEngine.setSdkMuted(true);
        }

        // Listen for live platform settings updates
        this.settingsListener = (newSettings: CrazyGamesSettings) => {
          if (typeof newSettings?.muteAudio === 'boolean') {
            soundEngine.setSdkMuted(newSettings.muteAudio);
          }
        };
        sdk.game.addSettingsChangeListener(this.settingsListener);
      } catch {
        // ignore if settings unavailable
      }

      // Load CrazyGames user if accounts are available
      try {
        if (sdk.user?.isUserAccountAvailable) {
          try {
            this.user = await sdk.user.getUser();
          } catch {
            this.user = null;
          }
          sdk.user.addAuthListener((newUser) => {
            this.user = newUser;
            for (const cb of this.authListeners) {
              cb(newUser);
            }
          });
        }
      } catch {
        this.user = null;
      }

      try {
        sdk.game.loadingStop();
      } catch {
        // ignore
      }
    } catch {
      this.environment = 'disabled';
    }

    this.initialized = true;
    return {
      environment: this.environment,
      user: this.user,
      sdkMuted: soundEngine.isSdkMuted(),
    };
  }

  public getEnvironment(): 'crazygames' | 'local' | 'disabled' {
    return this.environment;
  }

  public getUser(): CrazyGamesUser | null {
    return this.user;
  }

  public isAccountAvailable(): boolean {
    if (this.environment === 'disabled') return false;
    const sdk = window.CrazyGames?.SDK;
    if (!sdk || sdk.environment === 'disabled') return false;
    try {
      return Boolean(sdk.user?.isUserAccountAvailable);
    } catch {
      return false;
    }
  }

  public onAuthChange(cb: (user: CrazyGamesUser | null) => void): () => void {
    this.authListeners.add(cb);
    return () => this.authListeners.delete(cb);
  }

  public async promptLogin(): Promise<CrazyGamesUser | null> {
    if (this.environment === 'disabled') return null;
    const sdk = window.CrazyGames?.SDK;
    if (!sdk || sdk.environment === 'disabled') return null;
    try {
      if (!sdk.user?.isUserAccountAvailable) return null;
      const loggedInUser = await sdk.user.showAuthPrompt();
      this.user = loggedInUser;
      for (const cb of this.authListeners) {
        cb(loggedInUser);
      }
      return loggedInUser;
    } catch {
      return null;
    }
  }

  public async getUserToken(): Promise<string | null> {
    if (this.environment === 'disabled' || !this.user) return null;
    const sdk = window.CrazyGames?.SDK;
    if (!sdk || sdk.environment === 'disabled') return null;
    try {
      return await sdk.user.getUserToken();
    } catch {
      return null;
    }
  }

  private isSdkActive(): CrazyGamesSDKInstance | null {
    if (!this.initialized || this.environment === 'disabled') return null;
    const sdk = window.CrazyGames?.SDK;
    if (!sdk || sdk.environment === 'disabled') return null;
    return sdk;
  }

  // CrazyGames Data Module with transparent localStorage fallback
  public loadProgress(): ProgressSaveData {
    const base = defaultProgress();
    let raw: string | null = null;

    const sdk = this.isSdkActive();
    if (sdk) {
      try {
        raw = sdk.data.getItem(SAVE_KEY);
      } catch {
        // Fallback if dataModuleDisabled in local preview
      }
    }
    if (!raw) {
      try {
        raw = localStorage.getItem(SAVE_KEY);
      } catch {
        // ignore
      }
    }

    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Partial<ProgressSaveData>;
        return {
          bestScore: Math.max(base.bestScore, Number(parsed.bestScore) || 0),
          totalKills: Number(parsed.totalKills) || 0,
          totalBosses: Number(parsed.totalBosses) || 0,
          runsPlayed: Number(parsed.runsPlayed) || 0,
          autoFireMobile:
            typeof parsed.autoFireMobile === 'boolean' ? parsed.autoFireMobile : base.autoFireMobile,
          jetColor: parsed.jetColor || base.jetColor,
          guestPilotId: parsed.guestPilotId || base.guestPilotId,
          pilotName: parsed.pilotName || base.pilotName,
        };
      } catch {
        return base;
      }
    }
    return base;
  }

  public saveProgress(data: ProgressSaveData): void {
    const serialized = JSON.stringify(data);
    const sdk = this.isSdkActive();
    if (sdk) {
      try {
        sdk.data.setItem(SAVE_KEY, serialized);
      } catch {
        // Fallback when dataModuleDisabled
      }
    }
    try {
      localStorage.setItem(SAVE_KEY, serialized);
      localStorage.setItem(LEGACY_BEST_KEY, String(data.bestScore));
    } catch {
      // ignore storage quota errors
    }
  }

  public gameplayStart(): void {
    if (this.isPlaying) return;
    this.isPlaying = true;
    const sdk = this.isSdkActive();
    if (sdk) {
      try {
        sdk.game.gameplayStart();
      } catch {
        // ignore
      }
    }
  }

  public gameplayStop(): void {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    const sdk = this.isSdkActive();
    if (sdk) {
      try {
        sdk.game.gameplayStop();
      } catch {
        // ignore
      }
    }
  }

  public happytime(): void {
    const sdk = this.isSdkActive();
    if (sdk) {
      try {
        void sdk.game.happytime();
      } catch {
        // ignore
      }
    }
  }

  public getInviteLink(roomCode: string): string {
    const sdk = this.isSdkActive();
    if (sdk && this.environment !== 'disabled') {
      try {
        return sdk.game.inviteLink({ room: roomCode });
      } catch {
        // fallback below
      }
    }
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomCode);
    return url.toString();
  }

  public getInviteParam(key: string): string | null {
    const sdk = this.isSdkActive();
    if (sdk) {
      try {
        if (typeof sdk.game.getInviteParam === 'function') {
          const val = sdk.game.getInviteParam(key);
          if (val) return val;
        }
      } catch {
        // fallback to URL search params
      }
    }
    return new URLSearchParams(window.location.search).get(key);
  }

  public isInstantMultiplayer(): boolean {
    const params = new URLSearchParams(window.location.search);
    if (params.get('isInstantMultiplayer') === 'true') return true;
    const sdk = this.isSdkActive();
    if (sdk) {
      try {
        return Boolean(sdk.game.isInstantMultiplayer);
      } catch {
        return false;
      }
    }
    return false;
  }

  public showInviteButton(roomCode: string): string {
    const sdk = this.isSdkActive();
    if (sdk) {
      try {
        if (typeof sdk.game.showInviteButton === 'function') {
          const res = sdk.game.showInviteButton({ room: roomCode });
          if (typeof res === 'string' && res) return res;
        }
      } catch {
        // ignore if unsupported in local env
      }
    }
    return this.getInviteLink(roomCode);
  }

  public hideInviteButton(): void {
    const sdk = this.isSdkActive();
    if (sdk) {
      try {
        if (typeof sdk.game.hideInviteButton === 'function') {
          sdk.game.hideInviteButton();
        }
      } catch {
        // ignore
      }
    }
  }

  public async syncBackendAccount(local: ProgressSaveData): Promise<{
    account: LinkedAccountProfile;
    leaderboard: LeaderboardEntry[];
  } | null> {
    try {
      const token = await this.getUserToken();
      const res = await fetch('/api/account/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          guestPilotId: local.guestPilotId,
          pilotName: this.user?.username || local.pilotName,
          profilePictureUrl: this.user?.profilePictureUrl,
          bestScore: local.bestScore,
          totalKills: local.totalKills,
          totalBosses: local.totalBosses,
          runsPlayed: local.runsPlayed,
        }),
      });
      if (!res.ok) return null;
      return (await res.json()) as {
        account: LinkedAccountProfile;
        leaderboard: LeaderboardEntry[];
      };
    } catch {
      return null;
    }
  }

  public async submitRunScore(params: {
    local: ProgressSaveData;
    score: number;
    kills: number;
    bosses: number;
    mode: 'solo' | 'local2p' | 'online';
  }): Promise<{
    account: LinkedAccountProfile;
    leaderboard: LeaderboardEntry[];
  } | null> {
    try {
      const token = await this.getUserToken();
      const res = await fetch('/api/account/score', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          guestPilotId: params.local.guestPilotId,
          pilotName: this.user?.username || params.local.pilotName,
          profilePictureUrl: this.user?.profilePictureUrl,
          score: params.score,
          kills: params.kills,
          bosses: params.bosses,
          mode: params.mode,
        }),
      });
      if (!res.ok) return null;
      return (await res.json()) as {
        account: LinkedAccountProfile;
        leaderboard: LeaderboardEntry[];
      };
    } catch {
      return null;
    }
  }
}

export const crazyGames = new CrazyGamesService();
