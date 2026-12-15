import { POWERUP_INFO } from './simulation';
import {
  BossState,
  EnemyState,
  ExplosionEvent,
  FloatingTextEvent,
  GAME_H,
  GAME_W,
  SimulationState,
} from './types';

export interface Star {
  x: number;
  y: number;
  r: number;
  s: number;
  alpha: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
  color: string;
}

export interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export function createStars(): Star[] {
  return Array.from({ length: 95 }, (_, i) => {
    const near = i % 3 === 0;
    return {
      x: Math.random() * GAME_W,
      y: Math.random() * GAME_H,
      r: near ? Math.random() * 1.5 + 1.0 : Math.random() * 1.1 + 0.4,
      s: near ? Math.random() * 75 + 55 : Math.random() * 35 + 18,
      alpha: near ? 0.85 : 0.45,
    };
  });
}

export function pushExplosionParticles(particles: Particle[], ev: ExplosionEvent) {
  for (let i = 0; i < ev.count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * 190 + 45;
    particles.push({
      x: ev.x,
      y: ev.y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.45 + Math.random() * 0.35,
      maxLife: 0.8,
      r: Math.random() * 3.2 + 1.5,
      color: ev.color,
    });
  }
}

export function pushPopup(popups: FloatingPopup[], ev: FloatingTextEvent) {
  popups.push({
    x: ev.x,
    y: ev.y,
    text: ev.text,
    color: ev.color,
    life: 0.85,
    maxLife: 0.85,
  });
}

export function stepVisuals(
  stars: Star[],
  particles: Particle[],
  popups: FloatingPopup[],
  dt: number
) {
  for (const st of stars) {
    st.y += st.s * dt;
    if (st.y > GAME_H) {
      st.y = 0;
      st.x = Math.random() * GAME_W;
    }
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const pt = particles[i];
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.life -= dt;
    if (pt.life <= 0) particles.splice(i, 1);
  }
  for (let i = popups.length - 1; i >= 0; i--) {
    const pp = popups[i];
    pp.y -= 36 * dt;
    pp.life -= dt;
    if (pp.life <= 0) popups.splice(i, 1);
  }
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawText(
  ctx: CanvasRenderingContext2D,
  str: string,
  x: number,
  y: number,
  size: number,
  color: string,
  align: CanvasTextAlign = 'center'
) {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px Outfit, system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// Detailed supersonic Jet Fighter sprite with banking tilt and twin afterburners
function drawJetFighter(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  scale = 1,
  bank = 0,
  label?: string
) {
  ctx.save();
  ctx.translate(x, y);
  // Subtle banking tilt and horizontal foreshortening when turning
  ctx.rotate(bank * 0.14);
  ctx.scale(scale * (1 - Math.abs(bank) * 0.12), scale);

  // Twin afterburner flames
  const flameLen = 14 + Math.random() * 9;
  for (const sx of [-5.5, 5.5]) {
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.moveTo(sx - 3, 14);
    ctx.lineTo(sx, 14 + flameLen);
    ctx.lineTo(sx + 3, 14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.moveTo(sx - 1.5, 14);
    ctx.lineTo(sx, 14 + flameLen * 0.58);
    ctx.lineTo(sx + 1.5, 14);
    ctx.closePath();
    ctx.fill();
  }

  // Wingtip laser cannons
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(-19.5, 1, 2.5, 12);
  ctx.fillRect(17, 1, 2.5, 12);
  circle(ctx, -18.25, 1, 1.5, '#f8fafc');
  circle(ctx, 18.25, 1, 1.5, '#f8fafc');

  // Swept delta main wings
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(20, 11);
  ctx.lineTo(15, 14);
  ctx.lineTo(6, 9);
  ctx.lineTo(-6, 9);
  ctx.lineTo(-15, 14);
  ctx.lineTo(-20, 11);
  ctx.closePath();
  ctx.fill();

  // Rear tail stabilizers
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(-8, 10);
  ctx.lineTo(-13, 18);
  ctx.lineTo(-4, 15);
  ctx.lineTo(4, 15);
  ctx.lineTo(13, 18);
  ctx.lineTo(8, 10);
  ctx.closePath();
  ctx.fill();

  // Center fuselage spine & nose cone
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(5.5, -5);
  ctx.lineTo(7, 13);
  ctx.lineTo(-7, 13);
  ctx.lineTo(-5.5, -5);
  ctx.closePath();
  ctx.fill();

  // Wing accent stripes
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(3, -12);
  ctx.lineTo(-3, -12);
  ctx.closePath();
  ctx.fill();

  // Glass cockpit canopy
  ctx.fillStyle = '#0ea5e9';
  ctx.beginPath();
  ctx.ellipse(0, -4, 3.2, 7.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#e0f2fe';
  ctx.beginPath();
  ctx.ellipse(-1, -6, 1.1, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Twin engine exhaust nozzles
  ctx.fillStyle = '#334155';
  ctx.fillRect(-7.5, 12, 4, 3);
  ctx.fillRect(3.5, 12, 4, 3);

  if (label) {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
    ctx.font = '600 10px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, 0, 34);
  }

  ctx.restore();
}

function drawSpaceMonster(
  ctx: CanvasRenderingContext2D,
  m: EnemyState | BossState,
  isBoss = false
) {
  const r = m.r;
  const flashing = m.hit > 0 && (!isBoss || Math.floor(m.age * 16) % 4 === 0);
  const color = flashing ? '#ffffff' : m.color;
  const type = 'type' in m ? m.type : 'boss';

  ctx.save();
  ctx.translate(m.x, m.y);

  // Boss rage aura below 50% HP
  if (isBoss && 'maxHp' in m && m.hp < m.maxHp * 0.5) {
    circle(ctx, 0, 0, r * (1.28 + Math.sin(m.age * 10) * 0.06), color + '33');
  }

  // Wiggling space tentacles
  const legs = isBoss ? 8 : type === 'tank' ? 5 : type === 'mini' ? 2 : 3;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.lineCap = 'round';
  for (let i = 0; i < legs; i++) {
    const x = -r * 0.72 + (i * r * 1.44) / (legs - 1);
    const wave = Math.sin(m.age * 7 + i * 1.3) * r * 0.28;
    ctx.beginPath();
    ctx.moveTo(x, r * 0.35);
    ctx.quadraticCurveTo(x + wave, r * 0.95, x - wave, r * 1.35);
    ctx.stroke();
  }

  // Type-specific silhouettes
  if (type === 'zigzag') {
    // Insectoid Star-Wasp wings
    const flap = Math.sin(m.age * 18) * 0.25;
    ctx.fillStyle = color + '88';
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.rotate(s * flap);
      ctx.beginPath();
      ctx.ellipse(s * r * 0.95, -r * 0.1, r * 0.7, r * 0.32, s * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  if (type === 'tank' || isBoss) {
    // Heavy outer carapace shoulder spikes
    ctx.fillStyle = color;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.45, -r * 0.65);
      ctx.lineTo(s * r * 1.2, -r * 1.15);
      ctx.lineTo(s * r * 0.92, -r * 0.25);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Alien horns
    ctx.fillStyle = color;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * r * 0.3, -r * 0.75);
      ctx.lineTo(s * r * 0.9, -r * 1.22);
      ctx.lineTo(s * r * 0.75, -r * 0.45);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Main alien head/body
  circle(ctx, 0, 0, r, color);

  if (type === 'splitter') {
    // Twin pulsing nuclei visible inside slime body
    circle(ctx, -r * 0.32, -r * 0.05, r * 0.28, '#fbcfe8');
    circle(ctx, r * 0.32, -r * 0.05, r * 0.28, '#fbcfe8');
  }

  if (type === 'shooter') {
    // Giant alien cyclops eye
    circle(ctx, 0, -r * 0.08, r * 0.44, '#fefce8');
    circle(ctx, 0, -r * 0.02, r * 0.22, '#052e16');
    circle(ctx, -r * 0.1, -r * 0.12, r * 0.08, '#ffffff');
  } else {
    // Menacing alien eyes
    for (const s of [-1, 1]) {
      circle(ctx, s * r * 0.36, -r * 0.15, r * 0.24, '#ffffff');
      circle(ctx, s * r * 0.36, -r * 0.06, r * 0.12, isBoss ? '#991b1b' : '#0f172a');
    }
  }

  // Toothy alien maw
  ctx.fillStyle = '#090d1a';
  ctx.beginPath();
  ctx.arc(0, r * 0.32, r * 0.44, 0, Math.PI);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  const teeth = isBoss ? [-0.3, -0.1, 0.1] : [-0.22, 0.08];
  for (const s of teeth) {
    ctx.beginPath();
    ctx.moveTo(r * s, r * 0.32);
    ctx.lineTo(r * (s + 0.14), r * 0.32);
    ctx.lineTo(r * (s + 0.07), r * 0.54);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

const prevPlayerX = new Map<number, number>();

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  stars: Star[],
  particles: Particle[],
  popups: FloatingPopup[],
  sim: SimulationState | null,
  showPlayerLabels = false,
  previewJetColor = '#38bdf8',
  elapsedSec = 0
) {
  ctx.clearRect(0, 0, GAME_W, GAME_H);
  ctx.save();

  // Subtle deep-space nebula atmosphere
  const neb = ctx.createRadialGradient(GAME_W * 0.5, GAME_H * 0.22, 20, GAME_W * 0.5, GAME_H * 0.35, 340);
  neb.addColorStop(0, 'rgba(56, 189, 248, 0.09)');
  neb.addColorStop(0.55, 'rgba(139, 92, 246, 0.05)');
  neb.addColorStop(1, 'rgba(5, 7, 15, 0)');
  ctx.fillStyle = neb;
  ctx.fillRect(0, 0, GAME_W, GAME_H);

  if (sim && sim.shake > 0 && sim.phase === 'PLAYING') {
    ctx.translate((Math.random() - 0.5) * 10, (Math.random() - 0.5) * 10);
  }

  for (const st of stars) {
    circle(ctx, st.x, st.y, st.r, `rgba(255,255,255,${st.alpha})`);
  }

  // Live idle showcase behind Menu / Lobby so users immediately see Jet Fighter vs Space Monsters
  if (!sim) {
    const mockTime = elapsedSec;
    const demoMonsters: EnemyState[] = [
      {
        type: 'grunt',
        x: GAME_W * 0.22 + Math.sin(mockTime * 1.4) * 20,
        baseX: GAME_W * 0.22,
        y: 95 + Math.cos(mockTime * 1.8) * 8,
        r: 16,
        hp: 1,
        color: '#a855f7',
        points: 15,
        speed: 0,
        age: mockTime,
        fire: 1,
        hit: 0,
      },
      {
        type: 'shooter',
        x: GAME_W * 0.5,
        baseX: GAME_W * 0.5,
        y: 78 + Math.sin(mockTime * 1.6) * 8,
        r: 20,
        hp: 3,
        color: '#22c55e',
        points: 40,
        speed: 0,
        age: mockTime + 1,
        fire: 1,
        hit: 0,
      },
      {
        type: 'zigzag',
        x: GAME_W * 0.78 + Math.cos(mockTime * 1.6) * 20,
        baseX: GAME_W * 0.78,
        y: 98 + Math.sin(mockTime * 2) * 8,
        r: 15,
        hp: 2,
        color: '#f97316',
        points: 25,
        speed: 0,
        age: mockTime + 2,
        fire: 1,
        hit: 0,
      },
    ];
    for (const m of demoMonsters) {
      drawSpaceMonster(ctx, m, false);
    }

    const demoX = GAME_W / 2 + Math.sin(mockTime * 1.2) * 65;
    const demoBank = Math.cos(mockTime * 1.2) * 0.75;
    drawJetFighter(ctx, demoX, GAME_H - 64, previewJetColor, 1.15, demoBank);
    ctx.restore();
    return;
  }

  for (const u of sim.powerups) {
    const info = POWERUP_INFO[u.kind];
    circle(ctx, u.x, u.y, u.r + 3 + Math.sin(u.y / 8) * 1.5, info.color + '55');
    circle(ctx, u.x, u.y, u.r, info.color);
    drawText(ctx, info.icon, u.x, u.y + 1, 14, '#070913');
  }

  for (const b of sim.bullets) {
    if (b.homing) {
      // Homing missile shape
      const angle = Math.atan2(b.vy, b.vx) + Math.PI / 2;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(angle);
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(3.5, 4);
      ctx.lineTo(-3.5, 4);
      ctx.closePath();
      ctx.fill();
      circle(ctx, 0, 5, 2.2, '#fde047');
      ctx.restore();
    } else {
      // Glowing laser bolt streak
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(b.x, b.y - 7);
      ctx.lineTo(b.x - b.vx * 0.015, b.y + 7);
      ctx.stroke();
    }
  }

  for (const e of sim.enemies) {
    drawSpaceMonster(ctx, e, false);
  }

  if (sim.boss) {
    drawSpaceMonster(ctx, sim.boss, true);
    ctx.fillStyle = '#111827';
    ctx.fillRect(60, 14, GAME_W - 120, 12);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(60, 14, GAME_W - 120, 12);
    ctx.fillStyle = sim.boss.color;
    ctx.fillRect(
      60,
      14,
      (GAME_W - 120) * Math.max(0, sim.boss.hp / sim.boss.maxHp),
      12
    );
    drawText(ctx, sim.boss.name, GAME_W / 2, 38, 13, '#fecaca');
  }

  for (const s of sim.enemyShots) {
    circle(ctx, s.x, s.y, s.r + 2.5, '#ef444455');
    circle(ctx, s.x, s.y, s.r - 0.5, '#fde68a');
  }

  for (const p of sim.players) {
    if (p.lives <= 0) continue;
    const lastX = prevPlayerX.get(p.id) ?? p.x;
    const bank = Math.max(-1, Math.min(1, (p.x - lastX) * 0.18));
    prevPlayerX.set(p.id, p.x);

    ctx.globalAlpha =
      p.invuln > 0 && Math.floor(p.invuln * 12) % 2 === 0 ? 0.35 : 1;
    drawJetFighter(ctx, p.x, p.y, p.color, 1, bank, showPlayerLabels ? p.name : undefined);
    ctx.globalAlpha = 1;
    if (p.shield > 0) {
      ctx.strokeStyle = '#60a5fa';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 28, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  if (sim.wingman) {
    drawJetFighter(ctx, sim.wingman.x, sim.wingman.y, '#c084fc', 0.72, 0);
  }

  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
    circle(ctx, pt.x, pt.y, pt.r, pt.color);
  }
  ctx.globalAlpha = 1;

  for (const pp of popups) {
    ctx.globalAlpha = Math.max(0, pp.life / pp.maxLife);
    drawText(ctx, pp.text, pp.x, pp.y, 13, pp.color);
  }
  ctx.globalAlpha = 1;

  // Compact bottom flight HUD
  sim.players.forEach((p, i) => {
    const x = i === 0 ? 10 : GAME_W - 10;
    const align: CanvasTextAlign = i === 0 ? 'left' : 'right';
    let line = `P${p.id}  GUN ${p.weapon}  💣${p.bombs}`;
    if (p.missiles > 0) line += `  🚀${Math.ceil(p.missiles)}`;
    if (p.rapid > 0) line += `  ⚡${Math.ceil(p.rapid)}`;
    if (p.shield > 0) line += `  🛡${Math.ceil(p.shield)}`;
    drawText(ctx, line, x, GAME_H - 12, 12, p.color, align);
  });

  if (!sim.boss && sim.bossTimer < 10 && sim.phase === 'PLAYING') {
    drawText(
      ctx,
      `Space Boss incoming in ${Math.ceil(sim.bossTimer)}…`,
      GAME_W / 2,
      20,
      13,
      '#fca5a5'
    );
  }

  ctx.restore();

  if (sim.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${sim.flash})`;
    ctx.fillRect(0, 0, GAME_W, GAME_H);
  }

  if (sim.banner.time > 0 && sim.phase === 'PLAYING') {
    drawText(ctx, sim.banner.text, GAME_W / 2, GAME_H / 2 - 40, 22, sim.banner.color);
  }
}
