import React, { useState } from 'react';
import {
  Copy,
  Check,
  Crown,
  LogIn,
  RefreshCw,
  Users,
  Wifi,
  Zap,
} from 'lucide-react';
import { POWERUP_INFO } from '../game/simulation';
import type { NetworkLobbySnapshot, PowerupKind } from '../game/types';
import type {
  LeaderboardEntry,
  LinkedAccountProfile,
  ProgressSaveData,
} from '../services/crazygames';

interface PilotConsoleProps {
  initialTab?: 'coop' | 'ranks';
  account: LinkedAccountProfile | null;
  progress: ProgressSaveData;
  leaderboard: LeaderboardEntry[];
  cgAvailable: boolean;
  cgEnv: 'crazygames' | 'local' | 'disabled';
  lobby: NetworkLobbySnapshot | null;
  mySlot: 1 | 2 | null;
  inviteLink: string;
  onlineError: string | null;
  connecting: boolean;
  onUpdatePilotName: (name: string) => void;
  onPromptCrazyGamesLogin: () => void;
  onSyncAccount: () => void;
  onQuickMatch: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onStartOnlineMatch: () => void;
  onLeaveRoom: () => void;
}

export const PilotConsole: React.FC<PilotConsoleProps> = ({
  initialTab = 'coop',
  account,
  progress,
  leaderboard,
  cgAvailable,
  cgEnv,
  lobby,
  mySlot,
  inviteLink,
  onlineError,
  connecting,
  onUpdatePilotName,
  onPromptCrazyGamesLogin,
  onSyncAccount,
  onQuickMatch,
  onCreateRoom,
  onJoinRoom,
  onStartOnlineMatch,
  onLeaveRoom,
}) => {
  const [activeTab, setActiveTab] = useState<'coop' | 'ranks'>(initialTab);
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(progress.pilotName);

  const effectiveTab = lobby ? 'coop' : activeTab;

  const handleCopyInvite = async () => {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftName.trim().slice(0, 18);
    if (cleaned) onUpdatePilotName(cleaned);
    setEditingName(false);
  };

  const displayName = account?.username || progress.pilotName;
  const bestScore = Math.max(progress.bestScore, account?.bestScore || 0);
  const totalBosses = Math.max(progress.totalBosses, account?.totalBosses || 0);
  const totalKills = Math.max(progress.totalKills, account?.totalKills || 0);

  return (
    <aside className="flex flex-col gap-4 w-full">
      {/* Compact Pilot Strip */}
      <div className="rounded-xl border border-slate-800 bg-[#0d1324] px-4 py-3.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {account?.profilePictureUrl ? (
            <img
              src={account.profilePictureUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-lg border border-slate-700 object-cover shrink-0"
            />
          ) : (
            <div className="h-10 w-10 rounded-lg border border-slate-700 bg-slate-900 flex items-center justify-center text-sky-400 font-display font-bold text-sm shrink-0">
              {displayName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            {editingName ? (
              <form onSubmit={handleSaveName} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  maxLength={18}
                  autoFocus
                  className="w-28 rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-sm text-slate-100 focus:border-sky-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-md bg-sky-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap"
                >
                  Save
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-bold text-slate-100 truncate">
                  {displayName}
                </span>
                {account?.provider !== 'crazygames' && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftName(displayName);
                      setEditingName(true);
                    }}
                    className="text-xs text-slate-400 hover:text-sky-400 transition-colors whitespace-nowrap"
                  >
                    Rename
                  </button>
                )}
              </div>
            )}
            <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
              Best {bestScore.toLocaleString()} · {totalBosses} bosses
              {account?.rank ? ` · #${account.rank}` : ''}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onSyncAccount}
            title="Sync cloud progress"
            className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-800 bg-slate-900/70 p-2 text-slate-300 hover:border-slate-700 hover:text-white transition-colors flex items-center justify-center"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          {cgAvailable && account?.provider !== 'crazygames' && (
            <button
              type="button"
              onClick={onPromptCrazyGamesLogin}
              className="min-h-[36px] rounded-lg bg-sky-500/15 border border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <LogIn className="h-3.5 w-3.5" />
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* Simple 2-Tab Command Card */}
      <section className="rounded-xl border border-slate-800 bg-[#0d1324] p-4 sm:p-5">
        <div className="flex items-center gap-1 rounded-lg bg-slate-950/70 p-1 border border-slate-800/80 mb-4">
          <button
            type="button"
            onClick={() => setActiveTab('coop')}
            className={`min-h-[36px] flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              effectiveTab === 'coop'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Online Co-op
          </button>
          <button
            type="button"
            disabled={Boolean(lobby)}
            onClick={() => setActiveTab('ranks')}
            className={`min-h-[36px] flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50 ${
              effectiveTab === 'ranks'
                ? 'bg-sky-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Leaderboard & Drops
          </button>
        </div>

        {effectiveTab === 'coop' ? (
          <div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wifi className="h-4 w-4 text-emerald-400" />
                <h2 className="font-display text-base font-bold text-slate-100">
                  Play with Friends
                </h2>
              </div>
              <span className="text-xs text-slate-400">1–2 Players</span>
            </div>

            {onlineError && (
              <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {onlineError}
              </div>
            )}

            {!lobby ? (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={onQuickMatch}
                    className="min-h-[44px] rounded-lg bg-emerald-500 px-3 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Zap className="h-4 w-4" />
                    Quick Match
                  </button>
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={onCreateRoom}
                    className="min-h-[44px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm font-semibold text-slate-100 hover:border-sky-500/50 hover:text-sky-300 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Users className="h-4 w-4" />
                    Private Lobby
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (joinCode.trim().length >= 3) onJoinRoom(joinCode.trim().toUpperCase());
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Enter room code"
                    maxLength={6}
                    className="min-h-[44px] flex-1 rounded-lg border border-slate-800 bg-slate-950 px-3 text-sm font-mono uppercase tracking-wider text-slate-100 placeholder:normal-case placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={connecting || joinCode.trim().length < 3}
                    className="min-h-[44px] rounded-lg border border-sky-500/40 bg-sky-500/15 px-4 text-sm font-semibold text-sky-300 hover:bg-sky-500/25 disabled:opacity-40 transition-colors whitespace-nowrap"
                  >
                    Join
                  </button>
                </form>

                <p className="text-xs text-slate-500 pt-1">
                  {cgEnv !== 'disabled'
                    ? 'Cloud progress & CrazyGames invite links active'
                    : 'Progress saved automatically to cloud & local storage'}
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-950/70 px-3.5 py-2.5">
                  <div>
                    <div className="text-xs text-slate-400">
                      {lobby.isPrivate ? 'Private Lobby' : 'Public Lobby'} · 1–2 Players
                    </div>
                    <div className="font-mono text-lg font-bold tracking-widest text-sky-400">
                      {lobby.roomCode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyInvite}
                    className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-sky-500/50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Invite Friend
                      </>
                    )}
                  </button>
                </div>

                <div className="space-y-1.5">
                  {[1, 2].map((slotNum) => {
                    const member = lobby.members.find((m) => m.slot === slotNum);
                    return (
                      <div
                        key={slotNum}
                        className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-900/50 px-3 py-2 text-sm"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className={`font-mono text-xs font-bold ${
                              slotNum === 1 ? 'text-sky-400' : 'text-emerald-400'
                            }`}
                          >
                            P{slotNum}
                          </span>
                          <span className="truncate text-slate-200 font-medium">
                            {member ? member.name : 'Open wingmate slot…'}
                          </span>
                          {member && member.slot === mySlot && (
                            <span className="text-xs text-slate-400">(You)</span>
                          )}
                        </div>
                        <span className="text-xs text-slate-400 shrink-0">
                          {member
                            ? member.slot === lobby.hostSlot
                              ? 'Host'
                              : 'Ready'
                            : 'Open'}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  {mySlot === lobby.hostSlot && lobby.status === 'WAITING' && (
                    <button
                      type="button"
                      onClick={onStartOnlineMatch}
                      className="min-h-[44px] flex-1 rounded-lg bg-sky-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-sky-400 transition-colors whitespace-nowrap"
                    >
                      {lobby.members.length > 1 ? 'Launch Co-op' : 'Launch Now'}
                    </button>
                  )}
                  {mySlot !== lobby.hostSlot && lobby.status === 'WAITING' && (
                    <div className="flex-1 text-center text-xs text-slate-400 py-2">
                      Waiting for party leader…
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={onLeaveRoom}
                    className="min-h-[44px] rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white transition-colors whitespace-nowrap"
                  >
                    Leave
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3 pb-3 border-b border-slate-800/80">
              <div>
                <div className="text-xs text-slate-400">Best Score</div>
                <div className="font-mono text-base font-bold text-sky-400 tabular-nums">
                  {bestScore.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Bosses</div>
                <div className="font-mono text-base font-bold text-emerald-400 tabular-nums">
                  {totalBosses.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Monsters</div>
                <div className="font-mono text-base font-bold text-slate-200 tabular-nums">
                  {totalKills.toLocaleString()}
                </div>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5">
                  <Crown className="h-4 w-4 text-amber-400" />
                  <h3 className="font-display text-sm font-bold text-slate-100">
                    Top Pilots
                  </h3>
                </div>
                <span className="text-xs text-slate-500">Best Run</span>
              </div>

              {leaderboard.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Finish a mission to set the first high score.
                </p>
              ) : (
                <div className="divide-y divide-slate-800/70">
                  {leaderboard.slice(0, 5).map((entry, idx) => (
                    <div
                      key={entry.accountId}
                      className="flex items-center justify-between py-2 text-sm"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-xs text-slate-500 w-5 tabular-nums">
                          {idx + 1}.
                        </span>
                        <span className="truncate text-slate-200 font-medium">
                          {entry.username}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-bold text-sky-400 tabular-nums shrink-0">
                        {entry.bestScore.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-slate-800/80 pt-3">
              <div className="text-xs font-semibold text-slate-400 mb-2">
                Power-up Drops
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-slate-300">
                {(Object.keys(POWERUP_INFO) as PowerupKind[]).map((kind) => {
                  const u = POWERUP_INFO[kind];
                  return (
                    <div key={kind} className="flex items-center gap-2">
                      <span
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-slate-950 shrink-0"
                        style={{ backgroundColor: u.color }}
                      >
                        {u.icon}
                      </span>
                      <span className="truncate">{u.label.replace('!', '')}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>
    </aside>
  );
};
