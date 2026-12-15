import type {
  NetworkLobbySnapshot,
  PlayerInput,
  SimulationState,
  StepEvents,
} from '../game/types';

export interface MultiplayerCallbacks {
  onJoined: (data: { roomCode: string; slot: 1 | 2; lobby: NetworkLobbySnapshot }) => void;
  onLobby: (lobby: NetworkLobbySnapshot) => void;
  onState: (sim: SimulationState, events: StepEvents | null) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

class MultiplayerClient {
  private ws: WebSocket | null = null;
  private callbacks: MultiplayerCallbacks | null = null;
  private connectPromise: Promise<void> | null = null;

  public connect(callbacks: MultiplayerCallbacks): Promise<void> {
    this.callbacks = callbacks;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.connectPromise = new Promise((resolve, reject) => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${proto}//${window.location.host}/ws`);
      this.ws = socket;

      socket.onopen = () => {
        this.connectPromise = null;
        resolve();
      };

      socket.onerror = () => {
        this.connectPromise = null;
        reject(new Error('Unable to connect to multiplayer server.'));
      };

      socket.onclose = () => {
        this.connectPromise = null;
        if (this.ws === socket) {
          this.ws = null;
          this.callbacks?.onClose();
        }
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type: string;
            roomCode?: string;
            slot?: 1 | 2;
            lobby?: NetworkLobbySnapshot;
            sim?: SimulationState;
            events?: StepEvents | null;
            message?: string;
          };
          if (msg.type === 'joined' && msg.roomCode && msg.slot && msg.lobby) {
            this.callbacks?.onJoined({
              roomCode: msg.roomCode,
              slot: msg.slot,
              lobby: msg.lobby,
            });
          } else if (msg.type === 'lobby' && msg.lobby) {
            this.callbacks?.onLobby(msg.lobby);
          } else if (msg.type === 'state' && msg.sim) {
            this.callbacks?.onState(msg.sim, msg.events ?? null);
          } else if (msg.type === 'error' && msg.message) {
            this.callbacks?.onError(msg.message);
          }
        } catch {
          // Ignore malformed server payload
        }
      };
    });

    return this.connectPromise;
  }

  public disconnect() {
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'leave_room' }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connectPromise = null;
  }

  private send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public createRoom(name: string, avatarUrl?: string, isPrivate = true) {
    this.send({ type: 'create_room', name, avatarUrl, isPrivate });
  }

  public joinRoom(roomCode: string, name: string, avatarUrl?: string) {
    this.send({ type: 'join_room', roomCode, name, avatarUrl });
  }

  public quickMatch(name: string, avatarUrl?: string) {
    this.send({ type: 'quick_match', name, avatarUrl });
  }

  public startMatch() {
    this.send({ type: 'start_match' });
  }

  public restartMatch() {
    this.send({ type: 'restart_match' });
  }

  public togglePause() {
    this.send({ type: 'toggle_pause' });
  }

  public toggleReady() {
    this.send({ type: 'toggle_ready' });
  }

  public sendInput(input: PlayerInput) {
    this.send({
      type: 'input',
      dx: input.dx,
      dy: input.dy,
      firing: input.firing,
      pointerX: input.pointerX,
      pointerY: input.pointerY,
      bombTriggered: Boolean(input.bombTriggered),
    });
  }
}

export const multiplayerClient = new MultiplayerClient();
