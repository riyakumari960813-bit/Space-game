import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bomb,
  Check,
  Copy,
  Crosshair,
  Pause,
  Play,
  RotateCcw,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { PilotConsole } from './components/PilotConsole';
import {
  createStars,
  FloatingPopup,
  Particle,
  pushExplosionParticles,
  pushPopup,
  renderFrame,
  stepVisuals,
} from './game/renderer';
import { clamp, createSimulation, stepSimulation, triggerBomb } from './game/simulation';
import {
  GAME_H,
  GAME_W,
  GamePhase,
  JET_SKINS,
  NetworkLobbySnapshot,
  PlayerInput,
  PlayMode,
  SimulationState,
  StepEvents,
} from './game/types';
import { soundEngine } from './services/audio';
import {
  crazyGames,
  LeaderboardEntry,
  LinkedAccountProfile,
  ProgressSaveData,
} from './services/crazygames';
import { multiplayerClient } from './services/multiplayer';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [arenaSize, setArenaSize] = useState<{ w: number; h: number; scale: number }>({
    w: GAME_W,
    h: GAME_H,
    scale: 1,
  });

  // Core game refs for 60fps loop without React re-render overhead
  const simRef = useRef<SimulationState | null>(null);
  const starsRef = useRef(createStars());
  const particlesRef = useRef<Particle[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const keysRef = useRef<Record<string, boolean>>({});
  const pointerRef = useRef<{
    active: boolean;
    pointerId: number | null;
    x: number;
    y: number;
  }>({ active: false, pointerId: null, x: GAME_W / 2, y: GAME_H - 70 });
  const bombQueueRef = useRef<{ p1: boolean; p2: boolean }>({ p1: false, p2: false });
  const lastNetSendRef = useRef<number>(0);
  const scoreSubmittedRef = useRef<boolean>(false);

  // UI state
  const [phase, setPhase] = useState<GamePhase>('MENU');
  const [mode, setMode] = useState<PlayMode>('solo');
  const [hud, setHud] = useState({
    score: 0,
    p1Lives: 3,
    p2Lives: 3,
    p1Bombs: 2,
    twoPlayer: false,
    bosses: 0,
  });
  const [progress, setProgress] = useState<ProgressSaveData>(() => crazyGames.loadProgress());
  const [account, setAccount] = useState<LinkedAccountProfile | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [cgEnv, setCgEnv] = useState<'crazygames' | 'local' | 'disabled'>('disabled');
  const [cgAccountAvailable, setCgAccountAvailable] = useState(false);

  const [audioMuted, setAudioMuted] = useState(soundEngine.isMuted());
  const [sdkMuted, setSdkMuted] = useState(soundEngine.isSdkMuted());
  const [autoFireMobile, setAutoFireMobile] = useState<boolean>(progress.autoFireMobile);
  const [activeModal, setActiveModal] = useState<'coop' | 'ranks' | null>(null);

  // Multiplayer lobby state
  const [lobby, setLobby] = useState<NetworkLobbySnapshot | null>(null);
  const [mySlot, setMySlot] = useState<1 | 2 | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [lobbyCopied, setLobbyCopied] = useState(false);

  const modeRef = useRef<PlayMode>(mode);
  modeRef.current = mode;
  const phaseRef = useRef<GamePhase>(phase);
  phaseRef.current = phase;
  const progressRef = useRef<ProgressSaveData>(progress);
  progressRef.current = progress;
  const autoFireRef = useRef<boolean>(autoFireMobile);
  autoFireRef.current = autoFireMobile;
  const mySlotRef = useRef<1 | 2 | null>(mySlot);
  mySlotRef.current = mySlot;

  // Sync audio mute state from soundEngine
  useEffect(() => {
    const unsub = soundEngine.subscribe(() => {
      setAudioMuted(soundEngine.isMuted());
      setSdkMuted(soundEngine.isSdkMuted());
    });
    return unsub;
  }, []);

  // Measure available stage area and scale the 480x640 game viewport to fit with zero scrolling
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateSize = () => {
      const availW = el.clientWidth;
      const availH = el.clientHeight;
      if (availW <= 0 || availH <= 0) return;
      const scale = Math.min(availW / GAME_W, availH / GAME_H);
      setArenaSize({
        w: Math.max(120, Math.floor(GAME_W * scale)),
        h: Math.max(160, Math.floor(GAME_H * scale)),
        scale,
      });
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    window.addEventListener('resize', updateSize);
    window.visualViewport?.addEventListener('resize', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
      window.visualViewport?.removeEventListener('resize', updateSize);
    };
  }, []);

  const syncWithBackend = useCallback(async (currentProgress: ProgressSaveData) => {
    const synced = await crazyGames.syncBackendAccount(currentProgress);
    if (synced) {
      setAccount(synced.account);
      setLeaderboard(synced.leaderboard);
      if (synced.account.bestScore > currentProgress.bestScore) {
        const merged: ProgressSaveData = {
          ...currentProgress,
          bestScore: synced.account.bestScore,
          totalBosses: Math.max(currentProgress.totalBosses, synced.account.totalBosses),
          totalKills: Math.max(currentProgress.totalKills, synced.account.totalKills),
          runsPlayed: Math.max(currentProgress.runsPlayed, synced.account.runsPlayed),
        };
        setProgress(merged);
        crazyGames.saveProgress(merged);
      }
    }
  }, []);

  const consumeEvents = useCallback((events: StepEvents | null) => {
    if (!events) return;
    for (const ex of events.explosions) {
      pushExplosionParticles(particlesRef.current, ex);
    }
    if (events.popups) {
      for (const pp of events.popups) {
        pushPopup(popupsRef.current, pp);
      }
    }
    for (const sfx of events.sounds) {
      if (sfx === 'shoot') soundEngine.playShoot();
      else if (sfx === 'enemyKill') soundEngine.playEnemyKill();
      else if (sfx === 'powerup') soundEngine.playPowerup();
      else if (sfx === 'bomb') soundEngine.playBomb();
      else if (sfx === 'hurt') soundEngine.playHurt();
      else if (sfx === 'bossSpawn') soundEngine.playBossSpawn();
      else if (sfx === 'bossFire') soundEngine.playBossFire();
      else if (sfx === 'bossDefeat') soundEngine.playBossDefeat();
    }
    if (events.bossDefeated) {
      crazyGames.happytime();
    }
  }, []);

  const handleRunFinished = useCallback(
    (finalSim: SimulationState, finishedMode: PlayMode) => {
      if (scoreSubmittedRef.current) return;
      scoreSubmittedRef.current = true;
      crazyGames.gameplayStop();

      const prev = progressRef.current;
      const beatPersonalBest = finalSim.score > prev.bestScore && finalSim.score > 0;
      if (beatPersonalBest) {
        crazyGames.happytime();
      }

      const updated: ProgressSaveData = {
        ...prev,
        bestScore: Math.max(prev.bestScore, finalSim.score),
        totalKills: prev.totalKills + finalSim.kills,
        totalBosses: prev.totalBosses + finalSim.bossesDefeated,
        runsPlayed: prev.runsPlayed + 1,
      };
      setProgress(updated);
      crazyGames.saveProgress(updated);

      void crazyGames
        .submitRunScore({
          local: updated,
          score: finalSim.score,
          kills: finalSim.kills,
          bosses: finalSim.bossesDefeated,
          mode: finishedMode,
        })
        .then((res) => {
          if (res) {
            setAccount(res.account);
            setLeaderboard(res.leaderboard);
          }
        });
    },
    []
  );

  // Sync HUD numbers cleanly without triggering React updates on unchanged values
  const syncHudFromSim = useCallback((sim: SimulationState, slotOverride?: 1 | 2 | null) => {
    const p1 = sim.players[0];
    const p2 = sim.players[1];
    const activePlayer =
      modeRef.current === 'online' && slotOverride
        ? sim.players.find((p) => p.id === slotOverride) || p1
        : p1;
    setHud((prev) => {
      const next = {
        score: sim.score,
        p1Lives: p1 ? p1.lives : 0,
        p2Lives: p2 ? p2.lives : 0,
        p1Bombs: activePlayer ? activePlayer.bombs : 0,
        twoPlayer: sim.twoPlayer,
        bosses: sim.bossesDefeated,
      };
      if (
        prev.score === next.score &&
        prev.p1Lives === next.p1Lives &&
        prev.p2Lives === next.p2Lives &&
        prev.p1Bombs === next.p1Bombs &&
        prev.twoPlayer === next.twoPlayer &&
        prev.bosses === next.bosses
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const connectOnline = useCallback(async () => {
    setConnecting(true);
    setOnlineError(null);
    try {
      await multiplayerClient.connect({
        onJoined: ({ lobby: newLobby, slot }) => {
          mySlotRef.current = slot;
          setLobby(newLobby);
          setMySlot(slot);
          setMode('online');
          setPhase(
            newLobby.status === 'PLAYING'
              ? 'PLAYING'
              : newLobby.status === 'PAUSED'
                ? 'PAUSED'
                : 'LOBBY'
          );
          setConnecting(false);
          setActiveModal(null);
        },
        onLobby: (updatedLobby) => {
          setLobby(updatedLobby);
          if (updatedLobby.status === 'WAITING') {
            setPhase('LOBBY');
          } else if (updatedLobby.status === 'PLAYING') {
            setPhase('PLAYING');
            setActiveModal(null);
            crazyGames.gameplayStart();
          } else if (updatedLobby.status === 'PAUSED') {
            setPhase('PAUSED');
            crazyGames.gameplayStop();
          } else if (updatedLobby.status === 'GAMEOVER') {
            setPhase('GAMEOVER');
          }
        },
        onState: (serverSim, events) => {
          const prevPhase = simRef.current?.phase;
          simRef.current = serverSim;
          if (serverSim.phase === 'PLAYING' && prevPhase !== 'PLAYING') {
            scoreSubmittedRef.current = false;
            setActiveModal(null);
            crazyGames.gameplayStart();
          }
          consumeEvents(events);
          syncHudFromSim(serverSim, mySlotRef.current);
          if (serverSim.phase === 'GAMEOVER') {
            handleRunFinished(serverSim, 'online');
          }
        },
        onError: (msg) => {
          setOnlineError(msg);
          setConnecting(false);
        },
        onClose: () => {
          setLobby(null);
          setMySlot(null);
          setConnecting(false);
          if (modeRef.current === 'online') {
            crazyGames.gameplayStop();
            setOnlineError('Disconnected from multiplayer room.');
            setPhase('MENU');
          }
        },
      });
      return true;
    } catch (err) {
      setOnlineError(err instanceof Error ? err.message : 'Connection failed.');
      setConnecting(false);
      return false;
    }
  }, [consumeEvents, handleRunFinished, syncHudFromSim]);

  // Initialize CrazyGames SDK & auto-join ?room= invite links on mount
  useEffect(() => {
    let mounted = true;
    void crazyGames.init().then(async (res) => {
      if (!mounted) return;
      setCgEnv(res.environment);
      setCgAccountAvailable(crazyGames.isAccountAvailable());
      setSdkMuted(res.sdkMuted);
      setAudioMuted(soundEngine.isMuted());

      const loaded = crazyGames.loadProgress();
      setProgress(loaded);
      setAutoFireMobile(loaded.autoFireMobile);
      await syncWithBackend(loaded);

      const inviteRoom =
        crazyGames.getInviteParam('room') ||
        crazyGames.getInviteParam('roomId') ||
        crazyGames.getInviteParam('roomName');
      const instantMp = crazyGames.isInstantMultiplayer();

      if (inviteRoom && inviteRoom.trim().length >= 3) {
        const ok = await connectOnline();
        if (ok) {
          const name = res.user?.username || loaded.pilotName;
          multiplayerClient.joinRoom(
            inviteRoom.trim().toUpperCase(),
            name,
            res.user?.profilePictureUrl
          );
        }
      } else if (instantMp) {
        const ok = await connectOnline();
        if (ok) {
          const name = res.user?.username || loaded.pilotName;
          multiplayerClient.createRoom(name, res.user?.profilePictureUrl, true);
        }
      }
    });

    const unsubAuth = crazyGames.onAuthChange((newUser) => {
      if (newUser) {
        void syncWithBackend(progressRef.current);
      }
    });

    return () => {
      mounted = false;
      unsubAuth();
      crazyGames.hideInviteButton();
      crazyGames.gameplayStop();
      multiplayerClient.disconnect();
    };
  }, [connectOnline, syncWithBackend]);

  // Manage CrazyGames SDK platform invite button visibility
  useEffect(() => {
    if (lobby && lobby.status === 'WAITING' && lobby.members.length < 2) {
      crazyGames.showInviteButton(lobby.roomCode);
    } else {
      crazyGames.hideInviteButton();
    }
  }, [lobby, phase]);

  const startLocalGame = useCallback(
    (twoPlayer: boolean) => {
      soundEngine.init();
      multiplayerClient.disconnect();
      setLobby(null);
      setMySlot(null);
      setOnlineError(null);

      const nextMode: PlayMode = twoPlayer ? 'local2p' : 'solo';
      setMode(nextMode);
      scoreSubmittedRef.current = false;
      particlesRef.current = [];
      popupsRef.current = [];

      const p1Name = account?.username || progressRef.current.pilotName;
      const sim = createSimulation(
        twoPlayer,
        p1Name,
        'Pilot 2',
        undefined,
        progressRef.current.jetColor
      );
      simRef.current = sim;
      syncHudFromSim(sim);
      setPhase('PLAYING');
      crazyGames.gameplayStart();
    },
    [account?.username, syncHudFromSim]
  );

  const togglePause = useCallback(() => {
    if (modeRef.current === 'online') {
      multiplayerClient.togglePause();
      return;
    }
    const sim = simRef.current;
    if (!sim) return;
    if (sim.phase === 'PLAYING') {
      sim.phase = 'PAUSED';
      setPhase('PAUSED');
      crazyGames.gameplayStop();
    } else if (sim.phase === 'PAUSED') {
      sim.phase = 'PLAYING';
      setPhase('PLAYING');
      crazyGames.gameplayStart();
    }
  }, []);

  const handleBombAction = useCallback(() => {
    soundEngine.init();
    if (phaseRef.current !== 'PLAYING') return;
    if (modeRef.current === 'online') {
      bombQueueRef.current.p1 = true;
      return;
    }
    const sim = simRef.current;
    if (!sim) return;
    const events: StepEvents = {
      explosions: [],
      popups: [],
      sounds: [],
      bossDefeated: false,
      gameOver: false,
    };
    triggerBomb(sim, 0, events);
    consumeEvents(events);
    syncHudFromSim(sim);
  }, [consumeEvents, syncHudFromSim]);

  const handleToggleSound = useCallback(() => {
    soundEngine.init();
    if (soundEngine.isSdkMuted()) return;
    soundEngine.toggleUserMute();
  }, []);

  const handleToggleAutoFire = useCallback(() => {
    soundEngine.init();
    setAutoFireMobile((prev) => {
      const next = !prev;
      const updated = { ...progressRef.current, autoFireMobile: next };
      setProgress(updated);
      crazyGames.saveProgress(updated);
      return next;
    });
  }, []);

  // Keyboard listeners
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (
        ['Space', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
          e.code
        )
      ) {
        e.preventDefault();
      }
      soundEngine.init();
      keysRef.current[e.code] = true;
      if (e.repeat) return;

      if (phaseRef.current === 'MENU' || phaseRef.current === 'GAMEOVER') {
        if (modeRef.current !== 'online') {
          if (e.code === 'Digit1' || e.code === 'Numpad1') startLocalGame(false);
          else if (e.code === 'Digit2' || e.code === 'Numpad2') startLocalGame(true);
          else if (e.code === 'Space' || e.code === 'Enter') {
            startLocalGame(modeRef.current === 'local2p');
          }
        }
      } else {
        if (e.code === 'KeyB') {
          if (modeRef.current === 'online') bombQueueRef.current.p1 = true;
          else if (simRef.current) {
            const ev: StepEvents = { explosions: [], popups: [], sounds: [], bossDefeated: false, gameOver: false };
            triggerBomb(simRef.current, 0, ev);
            consumeEvents(ev);
          }
        }
        if (e.code === 'ShiftRight' && modeRef.current === 'local2p' && simRef.current) {
          const ev: StepEvents = { explosions: [], popups: [], sounds: [], bossDefeated: false, gameOver: false };
          triggerBomb(simRef.current, 1, ev);
          consumeEvents(ev);
        }
        if (e.code === 'KeyP' || e.code === 'Escape') {
          togglePause();
        }
      }

      if (e.code === 'KeyM') {
        handleToggleSound();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current[e.code] = false;
    };

    const onBlur = () => {
      keysRef.current = {};
      pointerRef.current.active = false;
      pointerRef.current.pointerId = null;
      if (phaseRef.current === 'PLAYING' && modeRef.current !== 'online') {
        togglePause();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [consumeEvents, handleToggleSound, startLocalGame, togglePause]);

  // Main 60fps requestAnimationFrame loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();

    const readInputs = (): { p1: PlayerInput; p2: PlayerInput } => {
      const k = keysRef.current;
      const isOnline = modeRef.current === 'online';
      const isSolo = modeRef.current === 'solo' || isOnline;

      let dx1 = 0;
      let dy1 = 0;
      if (k.KeyA || (isSolo && k.ArrowLeft)) dx1 -= 1;
      if (k.KeyD || (isSolo && k.ArrowRight)) dx1 += 1;
      if (k.KeyW || (isSolo && k.ArrowUp)) dy1 -= 1;
      if (k.KeyS || (isSolo && k.ArrowDown)) dy1 += 1;

      const touchControlsActive = pointerRef.current.active;
      const hasAutoFire = autoFireRef.current && window.matchMedia('(pointer: coarse)').matches;

      const p1: PlayerInput = {
        dx: dx1,
        dy: dy1,
        firing: Boolean(k.Space || touchControlsActive || hasAutoFire),
        pointerX: touchControlsActive ? pointerRef.current.x : undefined,
        pointerY: touchControlsActive ? pointerRef.current.y : undefined,
        bombTriggered: bombQueueRef.current.p1,
      };
      bombQueueRef.current.p1 = false;

      let dx2 = 0;
      let dy2 = 0;
      if (k.ArrowLeft) dx2 -= 1;
      if (k.ArrowRight) dx2 += 1;
      if (k.ArrowUp) dy2 -= 1;
      if (k.ArrowDown) dy2 += 1;

      const p2: PlayerInput = {
        dx: dx2,
        dy: dy2,
        firing: Boolean(k.Enter || k.NumpadEnter),
        bombTriggered: bombQueueRef.current.p2,
      };
      bombQueueRef.current.p2 = false;

      return { p1, p2 };
    };

    const tick = (now: number) => {
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;

      stepVisuals(starsRef.current, particlesRef.current, popupsRef.current, dt);

      if (modeRef.current === 'online') {
        if (phaseRef.current === 'PLAYING' && now - lastNetSendRef.current >= 32) {
          const { p1 } = readInputs();
          multiplayerClient.sendInput(p1);
          lastNetSendRef.current = now;
        }
      } else if (simRef.current && phaseRef.current === 'PLAYING') {
        const { p1, p2 } = readInputs();
        const events = stepSimulation(simRef.current, dt, { 1: p1, 2: p2 });
        consumeEvents(events);
        syncHudFromSim(simRef.current);
        if (events.gameOver) {
          setPhase('GAMEOVER');
          handleRunFinished(simRef.current, modeRef.current);
        }
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          renderFrame(
            ctx,
            starsRef.current,
            particlesRef.current,
            popupsRef.current,
            phaseRef.current === 'MENU' || phaseRef.current === 'LOBBY'
              ? null
              : simRef.current,
            modeRef.current === 'online',
            progressRef.current.jetColor,
            now / 1000
          );
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [consumeEvents, handleRunFinished, syncHudFromSim]);

  // Pointer / Touch drag handlers for mobile & mouse steering
  const toCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: clamp(((e.clientX - rect.left) / rect.width) * GAME_W, 20, GAME_W - 20),
      y: clamp(
        ((e.clientY - rect.top) / rect.height) * GAME_H -
          (e.pointerType === 'touch' ? 45 : 0),
        30,
        GAME_H - 25
      ),
    };
  };

  const onCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    soundEngine.init();
    if (phase === 'PAUSED') {
      togglePause();
      return;
    }
    if (phase !== 'PLAYING') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasPoint(e);
    pointerRef.current = {
      active: true,
      pointerId: e.pointerId,
      x: pt.x,
      y: pt.y,
    };
  };

  const onCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointerRef.current.active || pointerRef.current.pointerId !== e.pointerId) return;
    if (phase !== 'PLAYING') return;
    const pt = toCanvasPoint(e);
    pointerRef.current.x = pt.x;
    pointerRef.current.y = pt.y;
  };

  const onCanvasPointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointerRef.current.pointerId === e.pointerId) {
      pointerRef.current.active = false;
      pointerRef.current.pointerId = null;
    }
  };

  // Online room actions
  const pilotDisplayName = account?.username || progress.pilotName;
  const pilotAvatar = account?.profilePictureUrl;

  const handleQuickMatch = async () => {
    soundEngine.init();
    const ok = await connectOnline();
    if (ok) multiplayerClient.quickMatch(pilotDisplayName, pilotAvatar);
  };

  const handleCreateRoom = async () => {
    soundEngine.init();
    const ok = await connectOnline();
    if (ok) multiplayerClient.createRoom(pilotDisplayName, pilotAvatar, true);
  };

  const handleJoinRoom = async (code: string) => {
    soundEngine.init();
    const ok = await connectOnline();
    if (ok) multiplayerClient.joinRoom(code, pilotDisplayName, pilotAvatar);
  };

  const handleLeaveRoom = useCallback(() => {
    crazyGames.hideInviteButton();
    multiplayerClient.disconnect();
    setLobby(null);
    setMySlot(null);
    setMode('solo');
    setPhase('MENU');
    crazyGames.gameplayStop();
  }, []);

  const handleExitToMenu = useCallback(() => {
    setActiveModal(null);
    pointerRef.current.active = false;
    pointerRef.current.pointerId = null;
    if (modeRef.current === 'online') {
      handleLeaveRoom();
    } else {
      simRef.current = null;
      crazyGames.gameplayStop();
      setPhase('MENU');
    }
  }, [handleLeaveRoom]);

  const handleCopyLobbyInvite = async () => {
    if (!lobby) return;
    const link = crazyGames.getInviteLink(lobby.roomCode);
    try {
      await navigator.clipboard.writeText(link);
      setLobbyCopied(true);
      setTimeout(() => setLobbyCopied(false), 1800);
    } catch {
      // ignore if clipboard blocked
    }
  };

  const handleUpdatePilotName = (name: string) => {
    const updated = { ...progress, pilotName: name };
    setProgress(updated);
    crazyGames.saveProgress(updated);
    void syncWithBackend(updated);
  };

  const bestDisplay = Math.max(progress.bestScore, account?.bestScore || 0, hud.score);
  const inviteUrl = lobby ? crazyGames.getInviteLink(lobby.roomCode) : '';

  return (
    <div className="fixed inset-0 w-full overflow-hidden bg-[#070913] text-slate-100 flex flex-col select-none pb-[env(safe-area-inset-bottom)]">
      {/* Compact Header */}
      <header className="shrink-0 w-full border-b border-slate-800/80 bg-[#090d1a]/95">
        <div className="mx-auto flex max-w-[900px] items-center justify-between gap-2 px-3 sm:px-4 py-1.5">
          <div className="flex items-center gap-2 min-w-0">
            {phase !== 'MENU' && (
              <button
                type="button"
                onClick={handleExitToMenu}
                aria-label="Back to Menu"
                className="min-h-[34px] rounded-lg border border-slate-600 bg-slate-800/95 px-2.5 py-1 text-xs font-bold text-slate-100 hover:border-sky-400 hover:text-sky-300 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 touch-manipulation"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Menu</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleExitToMenu}
              className="font-display text-sm sm:text-lg font-extrabold tracking-tight text-sky-400 whitespace-nowrap truncate hover:text-sky-300 transition-colors"
            >
              NEON STARFIGHTER
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {(phase === 'MENU' || phase === 'LOBBY' || lobby) && (
              <button
                type="button"
                onClick={() => setActiveModal('coop')}
                className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 sm:px-3 py-1 text-xs font-semibold text-emerald-300 hover:border-emerald-500/50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Wifi className="h-3.5 w-3.5" />
                <span>{lobby ? `Room ${lobby.roomCode}` : 'Co-op'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveModal('ranks')}
              className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-900 px-2.5 sm:px-3 py-1 text-xs font-semibold text-slate-200 hover:border-sky-500/50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">{pilotDisplayName} ·</span>
              <span className="font-mono text-sky-400 tabular-nums">
                {bestDisplay.toLocaleString()}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Full-Screen Auto-Fitting Arena (Zero Scroll) */}
      <main className="flex-1 min-h-0 w-full flex flex-col items-center px-2 sm:px-4 py-1.5 gap-1.5 overflow-hidden">
        {/* Live Score & Lives HUD */}
        <div
          className="shrink-0 w-full flex items-center justify-between px-1 text-xs sm:text-sm font-bold tracking-wide"
          style={{ maxWidth: Math.max(arenaSize.w, 380) }}
        >
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">SCORE</span>
            <span className="font-mono text-sky-400 tabular-nums">
              {hud.score.toLocaleString()}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div>
              <span className="text-slate-400 mr-1">P1</span>
              <span className="text-sky-400">
                {hud.p1Lives > 0 ? '♥'.repeat(hud.p1Lives) : '✖'}
              </span>
            </div>
            {hud.twoPlayer && (
              <div>
                <span className="text-slate-400 mr-1">P2</span>
                <span className="text-emerald-400">
                  {hud.p2Lives > 0 ? '♥'.repeat(hud.p2Lives) : '✖'}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">BEST</span>
            <span className="font-mono text-amber-400 tabular-nums">
              {bestDisplay.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Dynamic ResizeObserver Stage: fits 100% of any screen without scrolling */}
        <div
          ref={stageRef}
          className="relative flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden"
        >
          <div
            className="relative overflow-hidden rounded-xl border-2 border-slate-800 bg-[radial-gradient(circle_at_top,#0f172a_0%,#05070f_100%)] shadow-[0_0_32px_rgba(56,189,248,0.14)]"
            style={{ width: arenaSize.w, height: arenaSize.h }}
          >
            <canvas
              ref={canvasRef}
              width={GAME_W}
              height={GAME_H}
              onPointerDown={onCanvasPointerDown}
              onPointerMove={onCanvasPointerMove}
              onPointerUp={onCanvasPointerEnd}
              onPointerCancel={onCanvasPointerEnd}
              className="h-full w-full block touch-none select-none"
            />

            {/* Proportionally Scaled 480x640 Overlay: never overflows or scrolls on any screen */}
            {phase !== 'PLAYING' && (
              <div
                className={`absolute top-0 left-0 flex items-center justify-center p-7 overflow-hidden ${
                  phase === 'MENU'
                    ? 'bg-[#070913]/52'
                    : 'bg-[#070913]/78 backdrop-blur-[2px]'
                }`}
                style={{
                  width: GAME_W,
                  height: GAME_H,
                  transform: `scale(${arenaSize.scale})`,
                  transformOrigin: 'top left',
                }}
              >
                {phase === 'PAUSED' && (
                  <div className="w-full max-w-[340px] text-center space-y-5">
                    <h2 className="font-display text-4xl font-extrabold text-slate-100">
                      PAUSED
                    </h2>
                    <p className="text-sm text-slate-400">
                      Press P or tap Resume to continue
                    </p>
                    <div className="flex flex-col gap-3">
                      <button
                        type="button"
                        onClick={togglePause}
                        className="h-[52px] w-full rounded-xl bg-sky-500 px-5 text-base font-bold text-slate-950 hover:bg-sky-400 transition-colors"
                      >
                        Resume Mission
                      </button>
                      <button
                        type="button"
                        onClick={handleExitToMenu}
                        className="h-[48px] w-full rounded-xl border border-slate-700 bg-slate-900 px-5 text-sm font-semibold text-slate-300 hover:text-white transition-colors"
                      >
                        Exit to Menu
                      </button>
                    </div>
                  </div>
                )}

                {phase === 'LOBBY' && lobby && (
                  <div className="w-full max-w-[360px] text-center space-y-4">
                    <div>
                      <div className="text-xs font-semibold text-emerald-400">
                        {lobby.isPrivate ? 'Private Lobby' : 'Public Lobby'} · 1–2 Players
                      </div>
                      <div className="font-mono text-3xl font-extrabold tracking-widest text-white mt-1">
                        {lobby.roomCode}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5 text-left space-y-2.5">
                      {[1, 2].map((slot) => {
                        const m = lobby.members.find((x) => x.slot === slot);
                        return (
                          <div
                            key={slot}
                            className="flex items-center justify-between text-sm"
                          >
                            <span
                              className={
                                slot === 1
                                  ? 'text-sky-400 font-semibold'
                                  : 'text-emerald-400 font-semibold'
                              }
                            >
                              P{slot}: {m ? m.name : 'Waiting for friend…'}
                            </span>
                            <span className="text-xs text-slate-400">
                              {m ? (m.slot === lobby.hostSlot ? 'Host' : 'Ready') : 'Open'}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-col gap-2.5">
                      {lobby.members.length < 2 && (
                        <button
                          type="button"
                          onClick={() => void handleCopyLobbyInvite()}
                          className="h-[48px] w-full rounded-xl border border-sky-500/50 bg-sky-500/15 px-4 text-sm font-semibold text-sky-300 hover:bg-sky-500/25 transition-colors flex items-center justify-center gap-2"
                        >
                          {lobbyCopied ? (
                            <>
                              <Check className="h-4 w-4 text-emerald-400" />
                              <span>Invite Link Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-4 w-4" />
                              <span>Invite Friend</span>
                            </>
                          )}
                        </button>
                      )}

                      {mySlot === lobby.hostSlot ? (
                        <button
                          type="button"
                          onClick={() => multiplayerClient.startMatch()}
                          className="h-[52px] w-full rounded-xl bg-emerald-500 px-5 text-base font-bold text-slate-950 hover:bg-emerald-400 transition-colors"
                        >
                          {lobby.members.length > 1
                            ? 'Start Co-op Match'
                            : 'Launch Mission (1–2 Players)'}
                        </button>
                      ) : (
                        <p className="text-sm text-slate-300 py-1.5">
                          Waiting for party leader to launch…
                        </p>
                      )}

                      <button
                        type="button"
                        onClick={handleLeaveRoom}
                        className="h-[46px] w-full rounded-xl border border-slate-700 bg-slate-900 px-4 text-sm font-semibold text-slate-300 hover:text-white transition-colors"
                      >
                        Leave Lobby
                      </button>
                    </div>
                  </div>
                )}

                {(phase === 'MENU' || phase === 'GAMEOVER') && (
                  <div className="w-full max-w-[380px] text-center space-y-4">
                    <div>
                      <h1 className="font-display text-4xl font-extrabold tracking-tight text-white drop-shadow">
                        {phase === 'GAMEOVER' ? 'MISSION OVER' : 'NEON STARFIGHTER'}
                      </h1>
                      {phase === 'GAMEOVER' ? (
                        <p className="mt-1.5 text-base text-slate-200 font-mono tabular-nums">
                          Score {hud.score.toLocaleString()} · Bosses {hud.bosses}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-sm text-slate-300">
                          Pilot your jet fighter against space monster waves.
                        </p>
                      )}
                    </div>

                    {/* Interactive Jet Fighter Skin Picker */}
                    {phase === 'MENU' && (
                      <div className="rounded-xl border border-slate-800/90 bg-slate-950/75 p-3">
                        <div className="text-xs font-medium text-slate-400 mb-2">
                          Choose Your Jet Fighter
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                          {JET_SKINS.map((skin) => {
                            const selected = progress.jetColor === skin.color;
                            return (
                              <button
                                key={skin.id}
                                type="button"
                                onClick={() => {
                                  soundEngine.init();
                                  soundEngine.playPowerup();
                                  const updated = { ...progress, jetColor: skin.color };
                                  setProgress(updated);
                                  crazyGames.saveProgress(updated);
                                }}
                                className={`h-[48px] rounded-lg border px-1.5 py-1 text-xs font-semibold transition-all flex flex-col items-center justify-center gap-1.5 ${
                                  selected
                                    ? 'border-white bg-slate-800 text-white shadow-sm'
                                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                <span
                                  className="h-2.5 w-6 rounded-full"
                                  style={{ backgroundColor: skin.color }}
                                />
                                <span className="truncate max-w-full">{skin.name.split(' ')[1]}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {phase === 'GAMEOVER' && mode === 'online' && lobby ? (
                      <div className="flex flex-col gap-2.5">
                        <button
                          type="button"
                          onClick={() => multiplayerClient.restartMatch()}
                          className="h-[52px] w-full rounded-xl bg-emerald-500 px-5 text-base font-bold text-slate-950 hover:bg-emerald-400 transition-colors flex items-center justify-center gap-2"
                        >
                          <RotateCcw className="h-4 w-4" />
                          Play Again (Online Co-op)
                        </button>
                        <button
                          type="button"
                          onClick={handleLeaveRoom}
                          className="h-[46px] w-full rounded-xl border border-slate-700 bg-slate-900 px-4 text-sm font-semibold text-slate-300 hover:text-white transition-colors"
                        >
                          Back to Main Menu
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <button
                          type="button"
                          onClick={() => startLocalGame(false)}
                          className="h-[54px] w-full rounded-xl bg-sky-500 px-5 text-base font-extrabold text-slate-950 hover:bg-sky-400 active:scale-[0.99] transition-all shadow-lg shadow-sky-500/20 whitespace-nowrap"
                        >
                          PLAY SOLO
                        </button>

                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => startLocalGame(true)}
                            className="h-[48px] rounded-xl border border-slate-700 bg-slate-900/90 px-3 text-sm font-bold text-slate-100 hover:border-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
                          >
                            2P LOCAL
                          </button>

                          <button
                            type="button"
                            disabled={connecting}
                            onClick={handleQuickMatch}
                            className="h-[48px] rounded-xl bg-emerald-500 px-3 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <Wifi className="h-4 w-4" />
                            ONLINE CO-OP
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => setActiveModal('coop')}
                          className="h-[44px] w-full rounded-xl border border-slate-800 bg-slate-900/80 px-4 text-xs font-semibold text-slate-300 hover:text-white transition-colors flex items-center justify-center gap-2"
                        >
                          <Users className="h-4 w-4" />
                          Private Room / Invite Friends
                        </button>
                      </div>
                    )}

                    <p className="text-xs text-slate-300/90">
                      Drag anywhere or use WASD / Arrows + Space
                    </p>
                  </div>
                )}
              </div>
            )}
            {/* On-Screen Thumb Bomb Button during active play */}
            {phase === 'PLAYING' && hud.p1Bombs > 0 && (
              <button
                type="button"
                aria-label={`Use Bomb (${hud.p1Bombs} left)`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  handleBombAction();
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleBombAction();
                  }
                }}
                className="absolute bottom-3 right-3 z-20 flex h-12 min-w-[56px] items-center justify-center gap-1.5 rounded-xl border-2 border-amber-400/80 bg-slate-950/80 px-3 text-sm font-extrabold text-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.35)] active:scale-95 transition-transform touch-none select-none"
              >
                <Bomb className="h-5 w-5 text-amber-400 shrink-0" />
                <span className="font-mono tabular-nums">{hud.p1Bombs}</span>
              </button>
            )}
          </div>
        </div>

        {/* Bottom Thumb & Keyboard Controls Bar */}
        <div
          className="shrink-0 flex w-full items-center justify-between gap-1.5 sm:gap-2"
          style={{ maxWidth: Math.max(arenaSize.w, 380) }}
        >
          <button
            type="button"
            onPointerDown={(e) => {
              if (phase !== 'PLAYING' || hud.p1Bombs <= 0) return;
              e.preventDefault();
              handleBombAction();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleBombAction();
              }
            }}
            disabled={phase !== 'PLAYING' || hud.p1Bombs <= 0}
            className={`min-h-[42px] flex-1 min-w-0 rounded-lg border px-1.5 sm:px-3 py-2 text-[11px] sm:text-sm font-semibold disabled:opacity-40 transition-colors flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap touch-manipulation ${
              phase === 'PLAYING' && hud.p1Bombs > 0
                ? 'border-amber-400/70 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 active:scale-95'
                : 'border-slate-700 bg-slate-900 text-slate-100 hover:border-amber-400/60'
            }`}
          >
            <Bomb className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-amber-400 shrink-0" />
            <span className="truncate">Bomb ({hud.p1Bombs})</span>
          </button>

          <button
            type="button"
            onClick={handleToggleAutoFire}
            title="Auto-fire on mobile touchscreens"
            className={`min-h-[42px] flex-1 min-w-0 rounded-lg border px-1.5 sm:px-3 py-2 text-[11px] sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap touch-manipulation ${
              autoFireMobile
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
            <span className="truncate">Auto {autoFireMobile ? 'On' : 'Off'}</span>
          </button>

          <button
            type="button"
            onClick={togglePause}
            disabled={phase !== 'PLAYING' && phase !== 'PAUSED'}
            className="min-h-[42px] flex-1 min-w-0 sm:flex-none rounded-lg border border-slate-700 bg-slate-900 px-1.5 sm:px-3.5 py-2 text-[11px] sm:text-sm font-semibold text-slate-100 hover:border-slate-500 disabled:opacity-40 transition-colors flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap touch-manipulation"
          >
            {phase === 'PAUSED' ? (
              <>
                <Play className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                <span className="truncate">Resume</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                <span className="truncate">Pause</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleSound}
            disabled={sdkMuted}
            title={
              sdkMuted
                ? 'Audio muted by CrazyGames platform settings'
                : 'Toggle game audio (M)'
            }
            className={`min-h-[42px] flex-1 min-w-0 sm:flex-none rounded-lg border px-1.5 sm:px-3.5 py-2 text-[11px] sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap touch-manipulation ${
              audioMuted
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                : 'border-slate-700 bg-slate-900 text-slate-100 hover:border-slate-500'
            } ${sdkMuted ? 'opacity-70 cursor-not-allowed' : ''}`}
          >
            {audioMuted ? (
              <>
                <VolumeX className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                <span className="truncate">{sdkMuted ? 'SDK Mute' : 'Muted'}</span>
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0" />
                <span className="truncate">Sound</span>
              </>
            )}
          </button>
        </div>
      </main>

      {/* On-Demand Modal for Online Co-op / Pilot & Leaderboard */}
      {activeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#090e1c] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-slate-200">
                {activeModal === 'coop' ? 'Online Co-op Lobby' : 'Pilot Profile & Ranks'}
              </span>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                aria-label="Close dialog"
                className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-800 bg-slate-900 flex items-center justify-center text-slate-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <PilotConsole
              key={activeModal}
              initialTab={activeModal}
              account={account}
              progress={progress}
              leaderboard={leaderboard}
              cgAvailable={cgAccountAvailable}
              cgEnv={cgEnv}
              lobby={lobby}
              mySlot={mySlot}
              inviteLink={inviteUrl}
              onlineError={onlineError}
              connecting={connecting}
              onUpdatePilotName={handleUpdatePilotName}
              onPromptCrazyGamesLogin={() => void crazyGames.promptLogin()}
              onSyncAccount={() => void syncWithBackend(progress)}
              onQuickMatch={() => void handleQuickMatch()}
              onCreateRoom={() => void handleCreateRoom()}
              onJoinRoom={(code) => void handleJoinRoom(code)}
              onStartOnlineMatch={() => multiplayerClient.startMatch()}
              onLeaveRoom={handleLeaveRoom}
            />
          </div>
        </div>
      )}
    </div>
  );
}
