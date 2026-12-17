import type { SpriteRenderer } from '../assets/SpriteRenderer';
import { FIELD_H, FIELD_W, POC_Y } from '../types';

export interface BulletExMod {
  flags: number;
  count: number; // iterations or bounce count
  timer: number; // trigger frames
  timer2: number;
  accel: number;
  angVel: number;
  newSpeed: number;
  newAngle: number;
}

export interface EnemyBullet {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  type: number;
  color: number;
  radius: number;
  age: number;
  delay: number;
  grazed: boolean;
  exFlags: number;
  exTimer: number;
  exCount: number;
  exAccel: number;
  exAngVel: number;
  exSpeed: number;
  exAngle: number;
  exStep: number;
  bounceLeft: number;
  spinAngle: number;
  protect: boolean;
}

export interface EnemyLaser {
  active: boolean;
  id: number;
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  color: number;
  age: number;
  startDelay: number;
  duration: number;
  endDuration: number;
  angVel: number;
  grazeCooldown: number;
  ownerId: number;
}

export type ItemKind =
  | 'power'
  | 'point'
  | 'big_power'
  | 'bomb'
  | 'full_power'
  | 'one_up'
  | 'star'
  | 'time_orb';

export interface GameItem {
  active: boolean;
  kind: ItemKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  magnet: boolean;
  age: number;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  ring?: boolean;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  maxAge: number;
}

interface BulletVisualSpec {
  baseSprite: number;
  colorCount: number;
  hitbox: number;
  rotates: boolean;
  additive?: boolean;
  spins?: boolean;
}

// Exact TH08 etama.anm bullet type mapping!
const BULLET_SPECS: BulletVisualSpec[] = [
  /* 0: Pellet */       { baseSprite: 0, colorCount: 16, hitbox: 2.3, rotates: false },
  /* 1: Ringed Orb */   { baseSprite: 16, colorCount: 16, hitbox: 3.4, rotates: false },
  /* 2: Rice */         { baseSprite: 32, colorCount: 16, hitbox: 2.8, rotates: true },
  /* 3: Solid Orb */    { baseSprite: 48, colorCount: 16, hitbox: 3.6, rotates: false },
  /* 4: Kunai */        { baseSprite: 64, colorCount: 16, hitbox: 2.8, rotates: true },
  /* 5: Shard */        { baseSprite: 80, colorCount: 16, hitbox: 2.8, rotates: true },
  /* 6: Scale */        { baseSprite: 96, colorCount: 16, hitbox: 3.0, rotates: true },
  /* 7: Large Orb */    { baseSprite: 112, colorCount: 8, hitbox: 7.5, rotates: false },
  /* 8: Butterfly */    { baseSprite: 120, colorCount: 8, hitbox: 5.5, rotates: true },
  /* 9: Knife */        { baseSprite: 128, colorCount: 8, hitbox: 4.2, rotates: true },
  /* 10: Dot/Star */    { baseSprite: 230, colorCount: 16, hitbox: 3.4, rotates: false, spins: true },
  /* 11: Glow Ball */   { baseSprite: 146, colorCount: 6, hitbox: 6.5, rotates: false, additive: true },
  /* 12: Huge Bubble */ { baseSprite: 168, colorCount: 4, hitbox: 15.0, rotates: false, additive: true },
  /* 13: Small Star */  { baseSprite: 246, colorCount: 16, hitbox: 3.2, rotates: false, spins: true },
  /* 14: Big Star */    { baseSprite: 262, colorCount: 8, hitbox: 6.5, rotates: false, spins: true },
  /* 15: Talisman */    { baseSprite: 270, colorCount: 16, hitbox: 3.2, rotates: true },
  /* 16: Oval */        { baseSprite: 318, colorCount: 8, hitbox: 6.0, rotates: true },
  /* 17: Fireball */    { baseSprite: 330, colorCount: 8, hitbox: 5.5, rotates: true, additive: true },
  /* 18: Bacteria */    { baseSprite: 302, colorCount: 16, hitbox: 3.2, rotates: true },
];

const ITEM_SPRITE_ID: Record<ItemKind, number> = {
  power: 172,
  point: 173,
  big_power: 174,
  bomb: 175,
  full_power: 176,
  one_up: 177,
  star: 178,
  time_orb: 179,
};

const LASER_COLORS = [
  '#ffffff',
  '#ff4455',
  '#ff66aa',
  '#cc44ff',
  '#6655ff',
  '#3399ff',
  '#33eeff',
  '#33ff99',
  '#66ff44',
  '#eeff44',
  '#ffaa22',
  '#ff6633',
  '#ff3377',
  '#9966ff',
  '#44ddff',
  '#dddddd',
];

const MAX_BULLETS = 2800;
const MAX_LASERS = 96;
const MAX_ITEMS = 600;
const MAX_PARTICLES = 500;

export class BulletSystem {
  bullets: EnemyBullet[] = [];
  lasers: EnemyLaser[] = [];
  items: GameItem[] = [];
  particles: Particle[] = [];
  floatingTexts: FloatingText[] = [];
  activeBulletCount = 0;

  constructor() {
    for (let i = 0; i < MAX_BULLETS; i++) {
      this.bullets.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        angle: 0,
        speed: 0,
        type: 0,
        color: 0,
        radius: 3,
        age: 0,
        delay: 0,
        grazed: false,
        exFlags: 0,
        exTimer: 0,
        exCount: 0,
        exAccel: 0,
        exAngVel: 0,
        exSpeed: 0,
        exAngle: 0,
        exStep: 0,
        bounceLeft: 0,
        spinAngle: 0,
        protect: false,
      });
    }
    for (let i = 0; i < MAX_LASERS; i++) {
      this.lasers.push({
        active: false,
        id: 0,
        x: 0,
        y: 0,
        angle: 0,
        length: 400,
        width: 12,
        color: 1,
        age: 0,
        startDelay: 30,
        duration: 90,
        endDuration: 20,
        angVel: 0,
        grazeCooldown: 0,
        ownerId: -1,
      });
    }
    for (let i = 0; i < MAX_ITEMS; i++) {
      this.items.push({
        active: false,
        kind: 'point',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        magnet: false,
        age: 0,
      });
    }
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        color: '#fff',
        alpha: 1,
        life: 0,
        maxLife: 20,
      });
    }
  }

  clearAll(): void {
    for (const b of this.bullets) b.active = false;
    for (const l of this.lasers) l.active = false;
    for (const it of this.items) it.active = false;
    for (const p of this.particles) p.active = false;
    this.floatingTexts.length = 0;
    this.activeBulletCount = 0;
  }

  spawnBullet(
    x: number,
    y: number,
    angle: number,
    speed: number,
    type: number,
    color: number,
    delay = 8,
    ex?: Partial<BulletExMod>,
  ): EnemyBullet | null {
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) {
        const spec = BULLET_SPECS[Math.abs(type) % BULLET_SPECS.length];
        b.active = true;
        b.x = x;
        b.y = y;
        b.angle = angle;
        b.speed = speed;
        b.vx = Math.cos(angle) * speed;
        b.vy = Math.sin(angle) * speed;
        b.type = Math.abs(type) % BULLET_SPECS.length;
        b.color = Math.abs(color) % spec.colorCount;
        b.radius = spec.hitbox;
        b.age = 0;
        b.delay = delay;
        b.grazed = false;
        b.exFlags = ex?.flags ?? 0;
        b.exTimer = ex?.timer ?? 0;
        b.exCount = ex?.count ?? 0;
        b.exAccel = ex?.accel ?? 0;
        b.exAngVel = ex?.angVel ?? 0;
        b.exSpeed = ex?.newSpeed ?? speed;
        b.exAngle = ex?.newAngle ?? 0;
        b.exStep = 0;
        b.bounceLeft = (b.exFlags & 0x40) || (b.exFlags & 0x80) ? Math.max(1, b.exCount || 1) : 0;
        b.spinAngle = Math.random() * Math.PI * 2;
        b.protect = false;
        return b;
      }
    }
    return null;
  }

  spawnLaser(
    ownerId: number,
    id: number,
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    color: number,
    startDelay: number,
    duration: number,
    endDuration: number,
  ): EnemyLaser | null {
    for (let i = 0; i < MAX_LASERS; i++) {
      const l = this.lasers[i];
      if (!l.active) {
        l.active = true;
        l.ownerId = ownerId;
        l.id = id;
        l.x = x;
        l.y = y;
        l.angle = angle;
        l.length = Math.max(40, length);
        l.width = Math.max(4, Math.min(44, width));
        l.color = Math.abs(color) % LASER_COLORS.length;
        l.age = 0;
        l.startDelay = Math.max(12, startDelay);
        l.duration = Math.max(15, duration);
        l.endDuration = Math.max(10, endDuration);
        l.angVel = 0;
        l.grazeCooldown = 0;
        return l;
      }
    }
    return null;
  }

  spawnItem(kind: ItemKind, x: number, y: number, magnet = false): void {
    for (let i = 0; i < MAX_ITEMS; i++) {
      const it = this.items[i];
      if (!it.active) {
        it.active = true;
        it.kind = kind;
        it.x = Math.max(12, Math.min(FIELD_W - 12, x));
        it.y = Math.max(-20, Math.min(FIELD_H - 12, y));
        it.vx = (Math.random() - 0.5) * 0.6;
        it.vy = kind === 'star' ? -1.5 : -2.6;
        it.magnet = magnet || kind === 'star';
        it.age = 0;
        return;
      }
    }
  }

  spawnBurst(x: number, y: number, color: string, count = 10, ring = false): void {
    if (ring) {
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const p = this.particles[i];
        if (!p.active) {
          p.active = true;
          p.x = x;
          p.y = y;
          p.vx = 0;
          p.vy = 0;
          p.size = 10;
          p.color = color;
          p.alpha = 0.85;
          p.life = 0;
          p.maxLife = 18;
          p.ring = true;
          break;
        }
      }
    }
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      const p = this.particles[i];
      if (!p.active) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 1.2 + Math.random() * 3.8;
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = Math.cos(ang) * spd;
        p.vy = Math.sin(ang) * spd;
        p.size = 2.5 + Math.random() * 4;
        p.color = color;
        p.alpha = 1;
        p.life = 0;
        p.maxLife = 16 + Math.floor(Math.random() * 14);
        p.ring = false;
        spawned++;
      }
    }
  }

  spawnFloatingText(x: number, y: number, text: string, color = '#fff'): void {
    if (this.floatingTexts.length > 40) this.floatingTexts.shift();
    this.floatingTexts.push({ x, y, text, color, age: 0, maxAge: 42 });
  }

  cancelBullets(toItems: boolean, cx?: number, cy?: number, radius?: number): number {
    let count = 0;
    const r2 = radius !== undefined ? radius * radius : Infinity;
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;
      if (cx !== undefined && cy !== undefined) {
        const dx = b.x - cx;
        const dy = b.y - cy;
        if (dx * dx + dy * dy > r2) continue;
      }
      b.active = false;
      count++;
      if (toItems) {
        this.spawnItem('star', b.x, b.y, true);
      } else if ((count & 3) === 0) {
        this.spawnBurst(b.x, b.y, '#c4b5fd', 2);
      }
    }
    if (cx === undefined) {
      for (const l of this.lasers) {
        if (l.active) {
          l.active = false;
          count++;
        }
      }
    }
    return count;
  }

  collectAllItems(): void {
    for (const it of this.items) {
      if (it.active) it.magnet = true;
    }
  }

  update(playerX: number, playerY: number, isFocused: boolean): void {
    let activeCount = 0;
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;
      b.age++;
      b.spinAngle += 0.08;

      if (b.delay > 0) {
        b.delay--;
        activeCount++;
        continue;
      }

      // TH08 etEx modifiers (speed accel, turn, gravity, bounce)
      if (b.exFlags !== 0) {
        // Bit 0 (0x01): initial speed-up / decel
        if ((b.exFlags & 0x01) && b.age <= Math.max(20, b.exTimer || 30)) {
          b.speed = Math.max(0.4, b.speed + (b.exAccel || -0.05));
          b.vx = Math.cos(b.angle) * b.speed;
          b.vy = Math.sin(b.angle) * b.speed;
        }
        // Bit 2 (0x04) / Bit 3 (0x08): angular velocity / spiral
        if ((b.exFlags & 0x04) || (b.exFlags & 0x08)) {
          if (b.exTimer === 0 || b.age <= b.exTimer) {
            b.angle += b.exAngVel;
            b.speed = Math.max(0.3, b.speed + b.exAccel);
            b.vx = Math.cos(b.angle) * b.speed;
            b.vy = Math.sin(b.angle) * b.speed;
          }
        }
        // Bit 4 (0x10) / Bit 5 (0x20): timed stop & turn (optionally aim at player)
        if (((b.exFlags & 0x10) || (b.exFlags & 0x20)) && b.exTimer > 0 && b.age === b.exTimer) {
          if (b.exFlags & 0x20) {
            b.angle = Math.atan2(playerY - b.y, playerX - b.x) + b.exAngle;
          } else {
            b.angle += b.exAngle;
          }
          if (b.exSpeed > 0.05) b.speed = b.exSpeed;
          b.vx = Math.cos(b.angle) * b.speed;
          b.vy = Math.sin(b.angle) * b.speed;
        }
        // Bit 6 (0x40) / Bit 7 (0x80): wall bounce
        if (b.bounceLeft > 0) {
          if (b.x < 4 || b.x > FIELD_W - 4) {
            b.vx = -b.vx;
            b.angle = Math.atan2(b.vy, b.vx);
            b.x = Math.max(4, Math.min(FIELD_W - 4, b.x));
            b.bounceLeft--;
          }
          if (b.y < 4) {
            b.vy = -b.vy;
            b.angle = Math.atan2(b.vy, b.vx);
            b.y = 4;
            b.bounceLeft--;
          }
        }
      }

      b.x += b.vx;
      b.y += b.vy;

      if (b.x < -48 || b.x > FIELD_W + 48 || b.y < -48 || b.y > FIELD_H + 48) {
        b.active = false;
      } else {
        activeCount++;
      }
    }
    this.activeBulletCount = activeCount;

    // Lasers
    for (let i = 0; i < MAX_LASERS; i++) {
      const l = this.lasers[i];
      if (!l.active) continue;
      l.age++;
      l.angle += l.angVel;
      if (l.grazeCooldown > 0) l.grazeCooldown--;
      if (l.age >= l.startDelay + l.duration + l.endDuration) {
        l.active = false;
      }
    }

    // Items
    const autoCollect = playerY <= POC_Y;
    const pullRadius = isFocused ? 76 : 42;
    for (let i = 0; i < MAX_ITEMS; i++) {
      const it = this.items[i];
      if (!it.active) continue;
      it.age++;
      if (autoCollect && it.age > 8) it.magnet = true;

      const dx = playerX - it.x;
      const dy = playerY - it.y;
      const dist = Math.hypot(dx, dy);
      if (it.magnet || dist < pullRadius) {
        const pullSpd = it.magnet ? 8.5 : 4.8;
        if (dist > 0.1) {
          it.x += (dx / dist) * pullSpd;
          it.y += (dy / dist) * pullSpd;
        }
      } else {
        it.vy = Math.min(2.6, it.vy + 0.06);
        it.vx *= 0.96;
        it.x += it.vx;
        it.y += it.vy;
      }

      if (it.y > FIELD_H + 28) {
        it.active = false;
      }
    }

    // Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life++;
      if (p.life >= p.maxLife) {
        p.active = false;
        continue;
      }
      if (p.ring) {
        p.size += 3.2;
        p.alpha = 1 - p.life / p.maxLife;
      } else {
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.alpha = 1 - p.life / p.maxLife;
      }
    }

    // Floating texts
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.age++;
      ft.y -= 0.7;
      if (ft.age >= ft.maxAge) {
        this.floatingTexts.splice(i, 1);
      }
    }
  }

  renderItems(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer): void {
    for (let i = 0; i < MAX_ITEMS; i++) {
      const it = this.items[i];
      if (!it.active) continue;
      if (it.y < 0) {
        // Above-screen indicator triangles (sp 181..187 in etama2)
        const indIdx =
          it.kind === 'power'
            ? 181
            : it.kind === 'point'
              ? 182
              : it.kind === 'big_power'
                ? 183
                : it.kind === 'bomb'
                  ? 184
                  : it.kind === 'full_power'
                    ? 185
                    : it.kind === 'one_up'
                      ? 186
                      : 187;
        sprites.drawSprite(ctx, 'etama', indIdx, it.x, 8);
      } else {
        const spId = ITEM_SPRITE_ID[it.kind];
        sprites.drawSprite(ctx, 'etama', spId, it.x, it.y, {
          additive: it.kind === 'star' || it.kind === 'time_orb',
          alpha: it.kind === 'star' ? 0.85 : 1,
        });
      }
    }
  }

  renderBulletsAndLasers(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer): void {
    // 1. Lasers
    for (let i = 0; i < MAX_LASERS; i++) {
      const l = this.lasers[i];
      if (!l.active) continue;
      const col = LASER_COLORS[l.color] ?? '#fff';
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.angle);
      ctx.globalCompositeOperation = 'lighter';

      if (l.age < l.startDelay) {
        // Telegraph thin warning beam
        const pulse = 0.35 + 0.35 * Math.sin(l.age * 0.4);
        ctx.strokeStyle = col;
        ctx.globalAlpha = pulse;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(l.length, 0);
        ctx.stroke();
      } else {
        let widthFactor = 1;
        if (l.age < l.startDelay + 8) {
          widthFactor = (l.age - l.startDelay) / 8;
        } else if (l.age > l.startDelay + l.duration) {
          widthFactor = Math.max(0, 1 - (l.age - l.startDelay - l.duration) / l.endDuration);
        }
        const curW = Math.max(1.5, l.width * widthFactor);
        ctx.strokeStyle = col;
        ctx.lineWidth = curW;
        ctx.globalAlpha = 0.72 * widthFactor;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(l.length, 0);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, curW * 0.42);
        ctx.globalAlpha = 0.95 * widthFactor;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(l.length, 0);
        ctx.stroke();

        // Origin flare
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(0, 0, curW * 0.65, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Bullets
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;
      const spec = BULLET_SPECS[b.type];
      const spriteId = spec.baseSprite + b.color;
      if (b.delay > 0) {
        const s = 1 + (b.delay / 8) * 1.15;
        sprites.drawSprite(ctx, 'etama', spriteId, b.x, b.y, {
          scaleX: s,
          scaleY: s,
          alpha: 0.55,
          additive: true,
          rotation: spec.rotates ? b.angle + Math.PI / 2 : 0,
        });
      } else {
        const rot = spec.rotates ? b.angle + Math.PI / 2 : spec.spins ? b.spinAngle : 0;
        sprites.drawSprite(ctx, 'etama', spriteId, b.x, b.y, {
          rotation: rot,
          additive: spec.additive,
        });
      }
    }

    // 3. Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = p.alpha;
      if (p.ring) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Floating score / bonus texts
    if (this.floatingTexts.length > 0) {
      ctx.save();
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      for (const ft of this.floatingTexts) {
        ctx.globalAlpha = Math.max(0, 1 - ft.age / ft.maxAge);
        ctx.fillStyle = '#000';
        ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.restore();
    }
  }
}
