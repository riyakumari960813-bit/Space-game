import {
  BOSS_EVERY,
  DROP_CHANCE,
  EnemyType,
  FIRST_BOSS_AFTER,
  GAME_H,
  GAME_W,
  MAX_LIVES,
  PlayerInput,
  PlayerState,
  PowerupKind,
  SimulationState,
  START_LIVES,
  StepEvents,
  WINGMAN_TIME,
} from './types.ts';

export const ENEMY_TYPES: Record<
  EnemyType,
  { r: number; hp: number; speed: number; color: string; points: number }
> = {
  grunt: { r: 15, hp: 1, speed: 120, color: '#a855f7', points: 15 },
  zigzag: { r: 14, hp: 2, speed: 100, color: '#f97316', points: 25 },
  shooter: { r: 18, hp: 3, speed: 70, color: '#22c55e', points: 40 },
  tank: { r: 24, hp: 6, speed: 60, color: '#f43f5e', points: 60 },
  mini: { r: 9, hp: 1, speed: 160, color: '#f9a8d4', points: 10 },
  splitter: { r: 20, hp: 3, speed: 80, color: '#ec4899', points: 35 },
};

export const POWERUP_INFO: Record<
  PowerupKind,
  { icon: string; color: string; label: string; weight: number }
> = {
  weapon: { icon: 'W', color: '#facc15', label: 'MORE GUNS!', weight: 30 },
  missile: { icon: '🚀', color: '#fb923c', label: 'HOMING MISSILES!', weight: 18 },
  rapid: { icon: '⚡', color: '#22d3ee', label: 'RAPID FIRE!', weight: 18 },
  wingman: { icon: '✈', color: '#c084fc', label: 'SECOND PLANE!', weight: 14 },
  shield: { icon: '🛡', color: '#60a5fa', label: 'SHIELD!', weight: 10 },
  bomb: { icon: '💣', color: '#94a3b8', label: '+1 BOMB', weight: 6 },
  heart: { icon: '♥', color: '#f87171', label: '+1 LIFE', weight: 4 },
};

const BOSS_KINDS = [
  { name: 'OCTO-KING', color: '#d946ef' },
  { name: 'FIRE DEMON', color: '#ef4444' },
  { name: 'VOID BEAST', color: '#14b8a6' },
];

export const clamp = (v: number, lo: number, hi: number): number =>
  Math.max(lo, Math.min(hi, v));

const near = (a: { x: number; y: number }, b: { x: number; y: number }, r: number): boolean =>
  Math.hypot(a.x - b.x, a.y - b.y) < r;

export function makePlayer(id: 1 | 2, x: number, name?: string): PlayerState {
  return {
    id,
    name: name || `P${id}`,
    x,
    y: GAME_H - 70,
    color: id === 1 ? '#38bdf8' : '#4ade80',
    lives: START_LIVES,
    weapon: 1,
    missiles: 0,
    rapid: 0,
    shield: 0,
    bombs: 2,
    cooldown: 0,
    missileCooldown: 0,
    invuln: 2,
  };
}

export function createSimulation(
  twoPlayer: boolean,
  p1Name = 'P1',
  p2Name = 'P2',
  bannerText?: string,
  p1Color = '#38bdf8'
): SimulationState {
  const p1 = makePlayer(1, twoPlayer ? GAME_W * 0.33 : GAME_W / 2, p1Name);
  p1.color = p1Color;
  const p2 = makePlayer(2, GAME_W * 0.67, p2Name);
  if (p1Color === '#4ade80') p2.color = '#38bdf8';

  return {
    phase: 'PLAYING',
    twoPlayer,
    score: 0,
    kills: 0,
    bossesDefeated: 0,
    spawnTimer: 1.5,
    bossTimer: FIRST_BOSS_AFTER,
    bossCount: 0,
    boss: null,
    wingman: null,
    shake: 0,
    flash: 0,
    banner: {
      text: bannerText || (twoPlayer ? 'CO-OP MODE!' : 'SCRAMBLE JETS!'),
      color: p1Color,
      time: 2,
    },
    players: twoPlayer ? [p1, p2] : [p1],
    bullets: [],
    enemyShots: [],
    enemies: [],
    powerups: [],
  };
}

function alive(sim: SimulationState): PlayerState[] {
  return sim.players.filter((p) => p.lives > 0);
}

function say(sim: SimulationState, text: string, color: string, time = 2) {
  sim.banner = { text, color, time };
}

function spawnEnemy(sim: SimulationState, type?: EnemyType, x?: number, y?: number) {
  let chosen = type;
  if (!chosen) {
    const roll = Math.random();
    if (sim.score > 600 && roll < 0.12) chosen = 'tank';
    else if (sim.score > 350 && roll < 0.25) chosen = 'splitter';
    else if (sim.score > 150 && roll < 0.42) chosen = 'shooter';
    else if (roll < 0.62) chosen = 'zigzag';
    else chosen = 'grunt';
  }
  const t = ENEMY_TYPES[chosen];
  // Start gentler (0.72x speed at 0 score) and ramp smoothly up to 1.8x
  const difficulty = 0.72 + Math.min(sim.score / 3500, 1.08);
  const px = x ?? t.r + Math.random() * (GAME_W - t.r * 2);
  sim.enemies.push({
    type: chosen,
    x: px,
    baseX: px,
    y: y ?? -t.r,
    r: t.r,
    hp: t.hp,
    color: t.color,
    points: t.points,
    speed: t.speed * difficulty,
    age: Math.random() * 10,
    fire: 1 + Math.random() * 1.5,
    hit: 0,
  });
}

function callWingman(sim: SimulationState, time: number) {
  if (sim.wingman) {
    sim.wingman.time = Math.max(sim.wingman.time, time);
  } else {
    sim.wingman = { x: GAME_W + 30, y: GAME_H - 60, time, cooldown: 0 };
  }
}

function spawnBoss(sim: SimulationState, events: StepEvents) {
  const kind = BOSS_KINDS[sim.bossCount % BOSS_KINDS.length];
  const hp = Math.round((90 + sim.bossCount * 55) * (sim.twoPlayer ? 1.6 : 1));
  sim.bossCount++;
  sim.boss = {
    ...kind,
    x: GAME_W / 2,
    y: -90,
    r: 62,
    hp,
    maxHp: hp,
    age: 0,
    fire: 2,
    pattern: 0,
    hit: 0,
  };
  sim.enemies = [];
  say(sim, `⚠ WARNING: ${kind.name} ⚠`, '#f87171', 2.5);
  events.sounds.push('bossSpawn');
  callWingman(sim, Infinity);
}

function addEnemyShot(sim: SimulationState, x: number, y: number, angle: number, speed: number, r = 5) {
  sim.enemyShots.push({
    x,
    y,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    r,
  });
}

function aimAt(sim: SimulationState, from: { x: number; y: number }): number {
  const targets = alive(sim);
  if (!targets.length) return Math.PI / 2;
  const t = targets[Math.floor(Math.random() * targets.length)];
  return Math.atan2(t.y - from.y, t.x - from.x);
}

function dropPowerup(sim: SimulationState, x: number, y: number, kind?: PowerupKind) {
  let chosen = kind;
  if (!chosen) {
    const entries = Object.entries(POWERUP_INFO) as [
      PowerupKind,
      (typeof POWERUP_INFO)[PowerupKind],
    ][];
    let roll = Math.random() * entries.reduce((sum, [, v]) => sum + v.weight, 0);
    const found = entries.find(([, v]) => {
      roll -= v.weight;
      return roll <= 0;
    });
    chosen = found ? found[0] : 'weapon';
  }
  sim.powerups.push({ x, y, r: 13, kind: chosen });
}

function collectPowerup(
  sim: SimulationState,
  p: PlayerState,
  kind: PowerupKind,
  events: StepEvents
) {
  if (kind === 'weapon') p.weapon = Math.min(5, p.weapon + 1);
  if (kind === 'missile') p.missiles = 10;
  if (kind === 'rapid') p.rapid = 8;
  if (kind === 'wingman') callWingman(sim, WINGMAN_TIME);
  if (kind === 'shield') p.shield = 7;
  if (kind === 'bomb') p.bombs = Math.min(5, p.bombs + 1);
  if (kind === 'heart') p.lives = Math.min(MAX_LIVES, p.lives + 1);
  say(sim, POWERUP_INFO[kind].label, POWERUP_INFO[kind].color, 1.2);
  events.popups.push({
    x: p.x,
    y: p.y - 26,
    text: POWERUP_INFO[kind].label,
    color: POWERUP_INFO[kind].color,
  });
  events.sounds.push('powerup');
}

function killEnemy(sim: SimulationState, index: number, events: StepEvents) {
  const e = sim.enemies[index];
  sim.enemies.splice(index, 1);
  sim.score += e.points;
  sim.kills++;
  events.explosions.push({ x: e.x, y: e.y, color: e.color, count: 16 });
  events.popups.push({
    x: e.x,
    y: e.y - 8,
    text: `+${e.points}`,
    color: '#e2e8f0',
  });
  events.sounds.push('enemyKill');
  if (e.type === 'splitter') {
    spawnEnemy(sim, 'mini', e.x - 18, e.y);
    spawnEnemy(sim, 'mini', e.x + 18, e.y);
  }
  if (e.type !== 'mini' && e.type !== 'bombed' && Math.random() < DROP_CHANCE) {
    dropPowerup(sim, e.x, e.y);
  }
}

function damageBoss(sim: SimulationState, dmg: number, events: StepEvents) {
  if (!sim.boss || sim.boss.y < 120) return;
  sim.boss.hp -= dmg;
  sim.boss.hit = 0.06;
  if (sim.boss.hp > 0) return;

  const bonus = 500 * sim.bossCount;
  sim.score += bonus;
  sim.bossesDefeated++;
  for (let i = 0; i < 6; i++) {
    events.explosions.push({
      x: sim.boss.x + (Math.random() - 0.5) * 100,
      y: sim.boss.y + (Math.random() - 0.5) * 80,
      color: sim.boss.color,
      count: 20,
    });
  }
  dropPowerup(sim, sim.boss.x - 40, sim.boss.y, 'weapon');
  dropPowerup(sim, sim.boss.x + 40, sim.boss.y, 'heart');
  say(sim, `${sim.boss.name} DEFEATED! +${bonus}`, '#facc15', 2.5);
  events.popups.push({
    x: sim.boss.x,
    y: sim.boss.y,
    text: `+${bonus}`,
    color: '#facc15',
  });
  events.sounds.push('bossDefeat');
  events.bossDefeated = true;
  sim.shake = 0.6;
  sim.boss = null;
  sim.bossTimer = BOSS_EVERY;
  sim.enemyShots = [];
  if (sim.wingman) sim.wingman.time = 4;

  for (const p of sim.players) {
    if (p.lives <= 0) {
      p.lives = 1;
      p.invuln = 3;
      p.x = GAME_W / 2;
      p.y = GAME_H - 70;
    }
  }
}

function hurtPlayer(sim: SimulationState, p: PlayerState, events: StepEvents) {
  if (p.invuln > 0 || p.shield > 0 || p.lives <= 0) return;
  p.lives--;
  p.invuln = 1.8;
  p.weapon = Math.max(1, p.weapon - 1);
  sim.shake = 0.3;
  events.explosions.push({ x: p.x, y: p.y, color: '#fbbf24', count: 22 });
  events.sounds.push('hurt');
  if (!alive(sim).length) {
    sim.phase = 'GAMEOVER';
    events.gameOver = true;
  }
}

function fireWeapon(sim: SimulationState, p: PlayerState, events: StepEvents) {
  const patterns: [number, number][][] = [
    [[0, 0]],
    [[-8, 0], [8, 0]],
    [[0, 0], [-10, -110], [10, 110]],
    [[-7, 0], [7, 0], [-14, -150], [14, 150]],
    [[0, 0], [-10, -90], [10, 90], [-16, -220], [16, 220]],
  ];
  const color = p.id === 1 ? '#7dd3fc' : '#86efac';
  for (const [off, vx] of patterns[p.weapon - 1]) {
    sim.bullets.push({
      x: p.x + off,
      y: p.y - 16,
      vx,
      vy: -560,
      r: 4,
      dmg: 1,
      color,
    });
  }
  events.sounds.push('shoot');
}

export function triggerBomb(sim: SimulationState, playerIndex: number, events: StepEvents) {
  if (sim.phase !== 'PLAYING') return;
  const p = sim.players[playerIndex];
  if (!p || p.lives <= 0 || p.bombs <= 0) return;
  p.bombs--;
  sim.flash = 0.4;
  sim.shake = 0.4;
  sim.enemyShots = [];
  for (let i = sim.enemies.length - 1; i >= 0; i--) {
    sim.enemies[i].type = 'bombed';
    killEnemy(sim, i, events);
  }
  damageBoss(sim, 25, events);
  events.sounds.push('bomb');
}

function updateBoss(sim: SimulationState, dt: number, events: StepEvents) {
  const boss = sim.boss;
  if (!boss) return;
  boss.age += dt;
  boss.hit -= dt;
  if (boss.y < 130) {
    boss.y += 90 * dt;
    return;
  }

  const angry = boss.hp < boss.maxHp / 2;
  boss.x = GAME_W / 2 + Math.sin(boss.age * (angry ? 1.3 : 0.8)) * 150;
  boss.y = 130 + Math.sin(boss.age * 2) * 14;

  boss.fire -= dt;
  if (boss.fire > 0) return;

  const pattern = boss.pattern++ % 4;
  if (pattern === 0) {
    const a = aimAt(sim, boss);
    for (let i = -2; i <= 2; i++) addEnemyShot(sim, boss.x, boss.y + 30, a + i * 0.2, 190);
  } else if (pattern === 1) {
    const n = angry ? 20 : 14;
    for (let i = 0; i < n; i++) {
      addEnemyShot(sim, boss.x, boss.y, (i / n) * Math.PI * 2 + boss.age, 140);
    }
  } else if (pattern === 2) {
    spawnEnemy(sim, 'mini', boss.x - 50, boss.y);
    spawnEnemy(sim, 'mini', boss.x + 50, boss.y);
    if (angry) spawnEnemy(sim, 'mini', boss.x, boss.y + 40);
  } else {
    for (let i = 0; i < 5; i++) {
      addEnemyShot(sim, boss.x - 45, boss.y + 30, Math.PI / 2 + (i - 2) * 0.12, 160 + i * 8);
      addEnemyShot(sim, boss.x + 45, boss.y + 30, Math.PI / 2 + (i - 2) * 0.12, 160 + i * 8);
    }
  }
  events.sounds.push('bossFire');
  boss.fire = angry ? 0.95 : 1.4;
}

export function stepSimulation(
  sim: SimulationState,
  dt: number,
  inputs: Record<number, PlayerInput>
): StepEvents {
  const events: StepEvents = {
    explosions: [],
    popups: [],
    sounds: [],
    bossDefeated: false,
    gameOver: false,
  };

  if (sim.phase === 'PAUSED') return events;

  sim.shake = Math.max(0, sim.shake - dt);
  sim.flash = Math.max(0, sim.flash - dt);
  sim.banner.time = Math.max(0, sim.banner.time - dt);

  if (sim.phase !== 'PLAYING') return events;

  // Update players
  for (let idx = 0; idx < sim.players.length; idx++) {
    const p = sim.players[idx];
    if (p.lives <= 0) continue;
    const inp = inputs[p.id] || { dx: 0, dy: 0, firing: false };

    if (inp.bombTriggered) {
      triggerBomb(sim, idx, events);
    }

    if (typeof inp.pointerX === 'number' && typeof inp.pointerY === 'number') {
      p.x = clamp(inp.pointerX, 20, GAME_W - 20);
      p.y = clamp(inp.pointerY, 30, GAME_H - 25);
    } else {
      let dx = clamp(inp.dx, -1, 1);
      let dy = clamp(inp.dy, -1, 1);
      if (dx && dy) {
        const mag = Math.hypot(dx, dy);
        if (mag > 1) {
          dx /= mag;
          dy /= mag;
        }
      }
      p.x = clamp(p.x + dx * 340 * dt, 20, GAME_W - 20);
      p.y = clamp(p.y + dy * 340 * dt, 30, GAME_H - 25);
    }

    p.cooldown = Math.max(0, p.cooldown - dt);
    p.missileCooldown = Math.max(0, p.missileCooldown - dt);
    p.missiles = Math.max(0, p.missiles - dt);
    p.rapid = Math.max(0, p.rapid - dt);
    p.shield = Math.max(0, p.shield - dt);
    p.invuln = Math.max(0, p.invuln - dt);

    if (!inp.firing) continue;
    if (p.cooldown <= 0) {
      fireWeapon(sim, p, events);
      p.cooldown = p.rapid > 0 ? 0.09 : 0.19;
    }
    if (p.missiles > 0 && p.missileCooldown <= 0) {
      for (const side of [-1, 1]) {
        sim.bullets.push({
          x: p.x + side * 16,
          y: p.y,
          vx: side * 160,
          vy: -200,
          r: 5,
          dmg: 2,
          homing: true,
          life: 2.5,
          color: '#fb923c',
        });
      }
      p.missileCooldown = 0.5;
    }
  }

  // Update wingman
  if (sim.wingman) {
    const lead = alive(sim)[0];
    if (lead) {
      sim.wingman.time -= dt;
      if (sim.wingman.time <= 0) {
        events.explosions.push({
          x: sim.wingman.x,
          y: sim.wingman.y,
          color: '#c084fc',
          count: 10,
        });
        sim.wingman = null;
      } else {
        const side = lead.x > GAME_W - 90 ? -55 : 55;
        sim.wingman.x += (lead.x + side - sim.wingman.x) * Math.min(1, dt * 6);
        sim.wingman.y += (lead.y + 8 - sim.wingman.y) * Math.min(1, dt * 6);
        sim.wingman.cooldown -= dt;
        if (sim.wingman.cooldown <= 0) {
          const target = sim.boss || sim.enemies[0];
          const vx = target ? clamp((target.x - sim.wingman.x) * 1.4, -200, 200) : 0;
          sim.bullets.push({
            x: sim.wingman.x,
            y: sim.wingman.y - 14,
            vx,
            vy: -520,
            r: 4,
            dmg: 1,
            color: '#d8b4fe',
          });
          sim.wingman.cooldown = 0.25;
        }
      }
    }
  }

  // Spawning
  sim.spawnTimer -= dt;
  if (!sim.boss) {
    sim.bossTimer -= dt;
    if (sim.spawnTimer <= 0) {
      spawnEnemy(sim);
      sim.spawnTimer =
        Math.max(0.38, 1.45 - sim.score / 3200) * (sim.twoPlayer ? 0.78 : 1);
    }
    if (sim.bossTimer <= 0) {
      spawnBoss(sim, events);
    }
  } else {
    updateBoss(sim, dt, events);
  }

  // Update bullets
  for (let i = sim.bullets.length - 1; i >= 0; i--) {
    const b = sim.bullets[i];
    if (b.homing && b.life !== undefined) {
      b.life -= dt;
      let target: { x: number; y: number } | null = sim.boss;
      let best = Infinity;
      if (!target) {
        for (const e of sim.enemies) {
          const d = Math.hypot(e.x - b.x, e.y - b.y);
          if (e.y > 0 && d < best) {
            best = d;
            target = e;
          }
        }
      }
      if (target) {
        const a = Math.atan2(target.y - b.y, target.x - b.x);
        const k = Math.min(1, dt * 7);
        b.vx += (Math.cos(a) * 430 - b.vx) * k;
        b.vy += (Math.sin(a) * 430 - b.vy) * k;
      }
    }
    b.x += b.vx * dt;
    b.y += b.vy * dt;

    if (
      b.y < -10 ||
      b.y > GAME_H + 10 ||
      b.x < -10 ||
      b.x > GAME_W + 10 ||
      (b.life !== undefined && b.life <= 0)
    ) {
      sim.bullets.splice(i, 1);
      continue;
    }
    if (sim.boss && near(b, sim.boss, sim.boss.r + b.r)) {
      sim.bullets.splice(i, 1);
      events.explosions.push({ x: b.x, y: b.y, color: sim.boss.color, count: 3 });
      damageBoss(sim, b.dmg, events);
      continue;
    }
    for (let j = sim.enemies.length - 1; j >= 0; j--) {
      const e = sim.enemies[j];
      if (!near(b, e, e.r + b.r)) continue;
      sim.bullets.splice(i, 1);
      e.hp -= b.dmg;
      e.hit = 0.06;
      events.explosions.push({ x: b.x, y: b.y, color: b.color, count: 3 });
      if (e.hp <= 0) killEnemy(sim, j, events);
      break;
    }
  }

  // Update enemies
  for (let i = sim.enemies.length - 1; i >= 0; i--) {
    const e = sim.enemies[i];
    e.age += dt;
    e.hit -= dt;
    e.y += e.speed * dt;
    if (e.type === 'zigzag') {
      e.x = clamp(e.baseX + Math.sin(e.age * 3) * 70, e.r, GAME_W - e.r);
    }
    if (e.type === 'shooter') {
      e.fire -= dt;
      if (e.fire <= 0 && e.y > 0 && e.y < GAME_H * 0.6) {
        addEnemyShot(sim, e.x, e.y + e.r, aimAt(sim, e), 180);
        e.fire = 2;
      }
    }

    const victim = alive(sim).find((p) => near(p, e, e.r + 14));
    if (victim) {
      events.explosions.push({ x: e.x, y: e.y, color: e.color, count: 14 });
      sim.enemies.splice(i, 1);
      hurtPlayer(sim, victim, events);
      continue;
    }
    if (e.y > GAME_H + e.r) {
      sim.enemies.splice(i, 1);
    }
  }

  if (sim.boss) {
    for (const p of alive(sim)) {
      if (near(p, sim.boss, sim.boss.r + 10)) {
        hurtPlayer(sim, p, events);
      }
    }
  }

  // Update enemy shots
  for (let i = sim.enemyShots.length - 1; i >= 0; i--) {
    const s = sim.enemyShots[i];
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    const victim = alive(sim).find((p) => near(p, s, p.shield > 0 ? 24 : s.r + 8));
    if (victim) {
      sim.enemyShots.splice(i, 1);
      hurtPlayer(sim, victim, events);
    } else if (s.y > GAME_H + 10 || s.y < -10 || s.x < -10 || s.x > GAME_W + 10) {
      sim.enemyShots.splice(i, 1);
    }
  }

  // Update powerups
  for (let i = sim.powerups.length - 1; i >= 0; i--) {
    const u = sim.powerups[i];
    u.y += 95 * dt;
    const taker = alive(sim).find((p) => near(p, u, u.r + 18));
    if (taker) {
      sim.powerups.splice(i, 1);
      collectPowerup(sim, taker, u.kind, events);
    } else if (u.y > GAME_H + 20) {
      sim.powerups.splice(i, 1);
    }
  }

  return events;
}
