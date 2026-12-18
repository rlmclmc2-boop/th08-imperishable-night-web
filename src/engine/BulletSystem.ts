import type { SpriteRenderer } from '../assets/SpriteRenderer';
import { FIELD_H, FIELD_W, POC_Y } from '../types';

export const EX_SLOT_COUNT = 18;

export interface ExSlotConfig {
  flag: number;
  a: number;
  b: number;
  c: number;
  r: number;
  s: number;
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
  radius: number; // half-size of TH08 square/circle hitbox
  age: number;
  delay: number;
  delayMax: number;
  grazed: boolean;
  spinAngle: number;
  additiveOverride: boolean;
  alpha: number;
  cancelProtected: boolean;
  cancelGrace: number; // 10-frame cancel grace on spawn for normal cancels
  offscreenGrace: number;

  // Ordered 18-slot TH08 etEx runner
  exMask: number;
  exSlots: (ExSlotConfig | null)[] | null;
  exCursor: number;
  exWait: number;

  // Active continuous motion modifiers (flags 16 / 32)
  accelVecTimer: number;
  accelAx: number;
  accelAy: number;
  angSpeedTimer: number;
  accelPerFrame: number;
  angVelPerFrame: number;

  // Active timed turn / aim (flags 64 / 128)
  turnMode: 0 | 64 | 128;
  turnRelative: boolean;
  turnDelay: number;
  turnTimer: number;
  turnCount: number;
  turnAngle: number;
  turnSpeed: number;
  turnDecel: number;

  // Wall bounce (flags 1024=all 4 walls, 2048=left/right/top)
  bounceMode: 0 | 1024 | 2048;
  bounceLeft: number;
  bounceSpeed: number;

  // Screen wrap (flags 0x400000 X / 0x800000 Y)
  wrapTimerX: number;
  wrapTimerY: number;

  // Pending post-bounce / post-turn morph
  morphType: number;
  morphColor: number;

  // Reisen illusion phase (intangible + faded while phase active)
  illusionPhase: boolean;
  intangible: boolean;
}

export interface EnemyLaser {
  active: boolean;
  id: number;
  x: number;
  y: number;
  angle: number;
  speed: number;
  startOffset: number;
  curLength: number;
  maxLength: number;
  width: number;
  color: number;
  age: number;
  startDelay: number;
  duration: number;
  endDuration: number;
  angVel: number;
  grazeCooldown: number;
  ownerId: number;
  fadingOut: boolean;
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
  hitbox: number; // authentic TH08 half-width of hitbox
  rotates: boolean;
  additive?: boolean;
  spins?: boolean;
}

// Authentic TH08 21 bullet templates (0..20)!
const BULLET_SPECS: BulletVisualSpec[] = [
  /* 0: Pellet */         { baseSprite: 0, colorCount: 16, hitbox: 2.0, rotates: false },
  /* 1: Ringed Orb */     { baseSprite: 16, colorCount: 16, hitbox: 2.4, rotates: false },
  /* 2: Rice */           { baseSprite: 32, colorCount: 16, hitbox: 2.4, rotates: true },
  /* 3: Solid Orb */      { baseSprite: 48, colorCount: 16, hitbox: 2.4, rotates: false },
  /* 4: Kunai */          { baseSprite: 64, colorCount: 16, hitbox: 2.4, rotates: true },
  /* 5: Shard */          { baseSprite: 80, colorCount: 16, hitbox: 2.4, rotates: true },
  /* 6: Scale */          { baseSprite: 96, colorCount: 16, hitbox: 2.4, rotates: true },
  /* 7: Large Orb */      { baseSprite: 112, colorCount: 8, hitbox: 4.5, rotates: false },
  /* 8: Butterfly */      { baseSprite: 120, colorCount: 8, hitbox: 4.0, rotates: true },
  /* 9: Knife */          { baseSprite: 128, colorCount: 8, hitbox: 3.0, rotates: true },
  /* 10: Giant Bubble */  { baseSprite: 168, colorCount: 4, hitbox: 12.0, rotates: false, additive: true },
  /* 11: Glow Ball */     { baseSprite: 146, colorCount: 6, hitbox: 4.5, rotates: false, additive: true },
  /* 12: Huge Orb */      { baseSprite: 168, colorCount: 4, hitbox: 12.0, rotates: false, additive: true },
  /* 13: Small Star */    { baseSprite: 246, colorCount: 16, hitbox: 2.5, rotates: false, spins: true },
  /* 14: Big Star */      { baseSprite: 262, colorCount: 8, hitbox: 4.5, rotates: false, spins: true },
  /* 15: Talisman */      { baseSprite: 270, colorCount: 16, hitbox: 2.5, rotates: true },
  /* 16: Oval */          { baseSprite: 318, colorCount: 8, hitbox: 4.5, rotates: true },
  /* 17: Fireball */      { baseSprite: 330, colorCount: 8, hitbox: 4.5, rotates: true, additive: true },
  /* 18: Bacteria */      { baseSprite: 302, colorCount: 16, hitbox: 2.5, rotates: true },
  /* 19: Dot / Seed */    { baseSprite: 230, colorCount: 16, hitbox: 2.5, rotates: false, spins: true },
  /* 20: Needle / Bolt */ { baseSprite: 80, colorCount: 16, hitbox: 2.5, rotates: true },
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

const MAX_BULLETS = 2048;
const MAX_LASERS = 256;
const MAX_ITEMS = 640;
const MAX_PARTICLES = 500;
const UNSET_F = -900; // TH08 uses -999.9 to mean "leave unchanged"

export class BulletSystem {
  bullets: EnemyBullet[] = [];
  lasers: EnemyLaser[] = [];
  items: GameItem[] = [];
  particles: Particle[] = [];
  floatingTexts: FloatingText[] = [];
  activeBulletCount = 0;
  reisenIllusionTimer = 0;
  reisenIllusionMask = 0;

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
        radius: 2.4,
        age: 0,
        delay: 0,
        delayMax: 0,
        grazed: false,
        spinAngle: 0,
        additiveOverride: false,
        alpha: 1,
        cancelProtected: false,
        cancelGrace: 0,
        offscreenGrace: 0,
        exMask: 0,
        exSlots: null,
        exCursor: 0,
        exWait: 0,
        accelVecTimer: 0,
        accelAx: 0,
        accelAy: 0,
        angSpeedTimer: 0,
        accelPerFrame: 0,
        angVelPerFrame: 0,
        turnMode: 0,
        turnRelative: false,
        turnDelay: 0,
        turnTimer: 0,
        turnCount: 0,
        turnAngle: 0,
        turnSpeed: -999.9,
        turnDecel: 0,
        bounceMode: 0,
        bounceLeft: 0,
        bounceSpeed: -999.9,
        wrapTimerX: 0,
        wrapTimerY: 0,
        morphType: -1,
        morphColor: -1,
        illusionPhase: false,
        intangible: false,
      });
    }
    for (let i = 0; i < MAX_LASERS; i++) {
      this.lasers.push({
        active: false,
        id: 0,
        x: 0,
        y: 0,
        angle: 0,
        speed: 0,
        startOffset: 0,
        curLength: 400,
        maxLength: 400,
        width: 12,
        color: 1,
        age: 0,
        startDelay: 30,
        duration: 90,
        endDuration: 20,
        angVel: 0,
        grazeCooldown: 0,
        ownerId: -1,
        fadingOut: false,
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
    this.reisenIllusionTimer = 0;
  }

  // Authentic Stage 5 Reisen Red-Eye Illusion: turns targeted bullets temporarily intangible & faded, then re-materializes!
  triggerReisenIllusion(duration = 95, mask = 0): void {
    this.reisenIllusionTimer = duration;
    this.reisenIllusionMask = mask;
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;
      if (mask !== 0 && (b.exMask & mask) === 0) continue;
      b.illusionPhase = true;
      b.intangible = true;
    }
  }

  // Authentic Stage 4A Reimu boundary wrap: bullets crossing screen edge wrap to opposite edge!
  applyReimuBoundaryWrap(): void {
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;
      if (b.wrapTimerX === 0 && b.age < 240) {
        b.wrapTimerX = 120;
        b.wrapTimerY = 120;
      }
    }
  }

  spawnBullet(
    x: number,
    y: number,
    angle: number,
    speed: number,
    type: number,
    color: number,
    flags: number,
    exSlots?: (ExSlotConfig | null)[],
  ): EnemyBullet | null {
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) {
        const tIdx = Math.abs(Math.trunc(type)) % BULLET_SPECS.length;
        const spec = BULLET_SPECS[tIdx];
        b.active = true;
        b.x = x;
        b.y = y;
        b.angle = angle;
        b.speed = speed;
        b.vx = Math.cos(angle) * speed;
        b.vy = Math.sin(angle) * speed;
        b.type = tIdx;
        b.color = Math.abs(Math.trunc(color)) % spec.colorCount;
        b.radius = spec.hitbox;
        b.age = 0;

        // Authentic TH08 spawn effect delay: 0 if no effect bit (2/4/8), else 6/10/14 frames!
        if (flags & 8) b.delay = 14;
        else if (flags & 4) b.delay = 10;
        else if (flags & 2) b.delay = 6;
        else b.delay = 0;
        b.delayMax = b.delay;

        b.grazed = false;
        b.spinAngle = Math.random() * Math.PI * 2;
        b.additiveOverride = (flags & (0x100000 | 0x200000)) !== 0;
        b.alpha = 1;
        b.cancelProtected = (flags & 0x1000) !== 0;
        b.cancelGrace = 10;
        b.offscreenGrace = 0;

        b.exMask = flags;
        b.exSlots = null;
        b.exCursor = 0;
        b.exWait = 0;
        b.accelVecTimer = 0;
        b.accelAx = 0;
        b.accelAy = 0;
        b.angSpeedTimer = 0;
        b.accelPerFrame = 0;
        b.angVelPerFrame = 0;
        b.turnMode = 0;
        b.turnRelative = false;
        b.turnDelay = 0;
        b.turnTimer = 0;
        b.turnCount = 0;
        b.turnAngle = 0;
        b.turnSpeed = -999.9;
        b.turnDecel = 0;
        b.bounceMode = 0;
        b.bounceLeft = 0;
        b.bounceSpeed = -999.9;
        b.wrapTimerX = 0;
        b.wrapTimerY = 0;
        b.morphType = -1;
        b.morphColor = -1;
        b.illusionPhase = false;
        b.intangible = false;

        // Snapshot active 18-slot etEx list if any relevant flag bits exist
        if (exSlots && (flags & 0x03fdfff0) !== 0) {
          let hasAny = false;
          for (let s = 0; s < exSlots.length; s++) {
            const sl = exSlots[s];
            if (sl && ((flags & sl.flag) !== 0 || sl.flag === 0x2000000)) {
              hasAny = true;
              break;
            }
          }
          if (hasAny) {
            b.exSlots = exSlots.slice();
            this.advanceExSlots(b, FIELD_W / 2, FIELD_H - 72);
          }
        }

        // Standalone bounce flags set directly in `flags` even without explicit slot
        if (b.bounceMode === 0 && (flags & (1024 | 2048)) !== 0) {
          b.bounceMode = flags & 1024 ? 1024 : 2048;
          b.bounceLeft = 1;
          b.offscreenGrace = Math.max(b.offscreenGrace, 128);
        }

        return b;
      }
    }
    return null;
  }

  private advanceExSlots(b: EnemyBullet, playerX: number, playerY: number): void {
    if (!b.exSlots) return;
    let guard = 0;
    while (b.active && b.exCursor < b.exSlots.length && b.exWait <= 0 && guard < EX_SLOT_COUNT) {
      const slot = b.exSlots[b.exCursor];
      b.exCursor++;
      guard++;
      if (!slot) continue;
      if (slot.flag !== 0x2000000 && (b.exMask & slot.flag) === 0) continue;

      switch (slot.flag) {
        case 16: {
          // Authentic TH08 flag 16: directional acceleration vector (accel=r, angle=s) over `b` frames!
          b.accelVecTimer = Math.max(1, slot.b || 60);
          const acc = slot.r > UNSET_F ? slot.r : 0;
          const accAng = slot.s > UNSET_F ? slot.s : b.angle;
          b.accelAx = Math.cos(accAng) * acc;
          b.accelAy = Math.sin(accAng) * acc;
          break;
        }
        case 32: {
          // Authentic TH08 flag 32: per-frame speed change `r` and angular velocity `s` over `b` frames!
          b.angSpeedTimer = Math.max(1, slot.b || 60);
          b.accelPerFrame = slot.r > UNSET_F ? slot.r : 0;
          b.angVelPerFrame = slot.s > UNSET_F ? slot.s : 0;
          break;
        }
        case 64:
        case 128: {
          // Authentic TH08 flag 64 (turn) / 128 (aim at player): decelerate over `b` frames, repeat `c` times!
          b.turnMode = slot.flag as 64 | 128;
          b.turnRelative = slot.a !== 0;
          b.turnDelay = Math.max(0, slot.b);
          b.turnTimer = b.turnDelay;
          b.turnCount = slot.c > 0 ? slot.c : 1;
          b.turnAngle = slot.r;
          b.turnSpeed = slot.s;
          b.turnDecel = b.turnDelay > 1 ? b.speed / b.turnDelay : 0;
          b.offscreenGrace = Math.max(b.offscreenGrace, 128);
          // If delay === 0, execute turn immediately; if delay > 0, wait for turn completions if sequential
          if (b.turnDelay === 0) {
            this.executeTurn(b, playerX, playerY);
          }
          break;
        }
        case 1024:
        case 2048: {
          b.bounceMode = slot.flag as 1024 | 2048;
          b.bounceLeft = slot.c > 0 ? slot.c : 1;
          b.bounceSpeed = slot.r;
          b.offscreenGrace = Math.max(b.offscreenGrace, 128);
          break;
        }
        case 4096: {
          // Authentic TH08 0x1000: Cancel protection (NOT freeze!)
          b.cancelProtected = true;
          break;
        }
        case 8192: {
          // Authentic TH08 0x2000: Offscreen grace duration (`b` frames)
          b.offscreenGrace = Math.max(b.offscreenGrace, slot.b > 0 ? slot.b : 120);
          break;
        }
        case 16384: {
          // Authentic TH08 0x4000: Template / color morph
          // If a turn/bounce is currently active and hasn't fired yet, queue morph for it; else apply immediately!
          const newType = slot.b >= 0 ? slot.b % BULLET_SPECS.length : b.type;
          const newColor = slot.c;
          if (b.bounceLeft > 0 || (b.turnMode !== 0 && b.turnCount > 0 && b.turnTimer > 0)) {
            b.morphType = newType;
            b.morphColor = newColor;
          } else {
            b.morphType = newType;
            b.morphColor = newColor;
            this.applyMorph(b);
          }
          break;
        }
        case 131072: {
          // Authentic TH08 0x20000: Wait `slot.b` frames before advancing to next etEx slot!
          b.exWait = Math.max(1, slot.b || 1);
          return;
        }
        case 262144: {
          // Authentic TH08 0x40000: Delete bullet!
          b.active = false;
          return;
        }
        case 4194304: {
          // Authentic TH08 0x400000: Horizontal screen wrap for `b` frames
          b.wrapTimerX = Math.max(1, slot.b || 900);
          break;
        }
        case 8388608: {
          // Authentic TH08 0x800000: Vertical screen wrap for `b` frames
          b.wrapTimerY = Math.max(1, slot.b || 900);
          break;
        }
        case 16777216: {
          // Authentic TH08 0x1000000: Bullet Re-Fire / Splitting (consumes adjacent 0x2000000 slot!)
          const nextSlot = b.exCursor < b.exSlots.length ? b.exSlots[b.exCursor] : null;
          let count2 = 1;
          let childFlags = 0;
          let ang1 = 0;
          let ang2 = 0.2;
          if (nextSlot && nextSlot.flag === 33554432) {
            b.exCursor++;
            count2 = Math.max(1, Math.min(16, nextSlot.b || 1));
            childFlags = nextSlot.c;
            ang1 = nextSlot.r > UNSET_F ? nextSlot.r : 0;
            ang2 = nextSlot.s > UNSET_F ? nextSlot.s : 0.2;
          }
          const packed = slot.b >>> 0;
          const childType = packed & 0xff;
          const childColor = (packed >>> 8) & 0xff;
          const modeBits = (packed >>> 16) & 0x0f;
          const deleteParent = (packed & 0x80000000) !== 0 && (slot.a & 1) !== 0;
          const count1 = Math.max(1, Math.min(32, slot.c || 1));
          const spd1 = slot.r > UNSET_F ? slot.r : 2.0;
          const spd2 = slot.s > UNSET_F ? slot.s : spd1;
          const aim = Math.atan2(playerY - b.y, playerX - b.x);

          for (let layer = 0; layer < count2; layer++) {
            const spd = count2 > 1 ? spd1 + ((spd2 - spd1) * layer) / count2 : spd1;
            for (let k = 0; k < count1; k++) {
              let ang = b.angle;
              if (modeBits === 0) ang = aim + ang1 + (k - (count1 - 1) / 2) * ang2;
              else if (modeBits === 1) ang = ang1 + (k - (count1 - 1) / 2) * ang2;
              else if (modeBits === 2) ang = aim + ang1 + (k / count1) * Math.PI * 2 + layer * ang2;
              else if (modeBits === 3) ang = ang1 + (k / count1) * Math.PI * 2 + layer * ang2;
              else if (modeBits === 4) ang = aim + ang1 + ((k + 0.5) / count1) * Math.PI * 2 + layer * ang2;
              else if (modeBits === 5) ang = ang1 + ((k + 0.5) / count1) * Math.PI * 2 + layer * ang2;
              else ang = b.angle + ang1 + (k - (count1 - 1) / 2) * ang2;
              this.spawnBullet(b.x, b.y, ang, Math.abs(spd), childType, childColor, childFlags & ~0x3000000);
            }
          }
          if (deleteParent) {
            b.active = false;
            return;
          }
          break;
        }
        case 33554432:
          // Consumed by preceding 0x1000000 slot
          break;
      }
    }
  }

  private executeTurn(b: EnemyBullet, playerX: number, playerY: number): void {
    b.turnCount--;
    b.turnTimer = b.turnDelay;
    if (b.turnMode === 128) {
      b.angle = Math.atan2(playerY - b.y, playerX - b.x) + (b.turnAngle > UNSET_F ? b.turnAngle : 0);
    } else if (b.turnAngle > UNSET_F) {
      b.angle = b.turnRelative ? b.angle + b.turnAngle : b.turnAngle;
    }
    if (b.turnSpeed > UNSET_F) {
      b.speed = Math.abs(b.turnSpeed);
    }
    b.vx = Math.cos(b.angle) * b.speed;
    b.vy = Math.sin(b.angle) * b.speed;
    b.turnDecel = b.turnDelay > 1 && b.turnCount > 0 ? b.speed / b.turnDelay : 0;
    this.applyMorph(b);
  }

  private applyMorph(b: EnemyBullet): void {
    if (b.morphType >= 0) {
      b.type = b.morphType % BULLET_SPECS.length;
      const spec = BULLET_SPECS[b.type];
      b.radius = spec.hitbox;
      if (b.morphColor >= 0) {
        b.color = Math.abs(b.morphColor) % spec.colorCount;
      } else {
        b.color = b.color % spec.colorCount;
      }
      b.morphType = -1;
      b.morphColor = -1;
    }
  }

  spawnLaser(
    ownerId: number,
    id: number,
    x: number,
    y: number,
    angle: number,
    speed: number,
    startOffset: number,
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
        l.speed = speed;
        l.startOffset = Math.max(0, startOffset);
        l.maxLength = Math.max(40, Math.min(720, length));
        l.curLength = speed > 0.1 ? Math.min(l.maxLength, 16) : l.maxLength;
        l.width = Math.max(4, Math.min(48, width));
        l.color = Math.abs(Math.trunc(color)) % LASER_COLORS.length;
        l.age = 0;
        l.startDelay = Math.max(0, Math.min(240, startDelay));
        l.duration = Math.max(10, Math.min(1800, duration));
        l.endDuration = Math.max(6, Math.min(120, endDuration));
        l.angVel = 0;
        l.grazeCooldown = 0;
        l.fadingOut = false;
        return l;
      }
    }
    return null;
  }

  hasActiveLaser(ownerId: number, id: number): boolean {
    for (let i = 0; i < MAX_LASERS; i++) {
      const l = this.lasers[i];
      if (l.active && l.ownerId === ownerId && l.id === id) return true;
    }
    return false;
  }

  fadeOutLaser(ownerId: number, id: number): void {
    for (let i = 0; i < MAX_LASERS; i++) {
      const l = this.lasers[i];
      if (l.active && l.ownerId === ownerId && l.id === id && !l.fadingOut) {
        l.fadingOut = true;
        if (l.age < l.startDelay + l.duration) {
          l.duration = Math.max(0, l.age - l.startDelay);
        }
      }
    }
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

  cancelBullets(
    toItems: boolean,
    cx?: number,
    cy?: number,
    radius?: number,
    itemKind: ItemKind = 'star',
    forceAll = false,
  ): number {
    let count = 0;
    const r2 = radius !== undefined ? radius * radius : Infinity;
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;
      if (!forceAll && (b.cancelProtected || b.cancelGrace > 0)) continue;
      if (cx !== undefined && cy !== undefined) {
        const dx = b.x - cx;
        const dy = b.y - cy;
        if (dx * dx + dy * dy > r2) continue;
      }
      b.active = false;
      count++;
      if (toItems) {
        this.spawnItem(itemKind, b.x, b.y, true);
      } else if ((count & 3) === 0) {
        this.spawnBurst(b.x, b.y, '#c4b5fd', 2);
      }
    }
    // Authentic TH08: canceling lasers spawns Star/Time items every 32px along active laser length!
    if (cx === undefined) {
      for (const l of this.lasers) {
        if (!l.active) continue;
        if (toItems) {
          const cos = Math.cos(l.angle);
          const sin = Math.sin(l.angle);
          for (let d = l.startOffset; d < l.startOffset + l.curLength; d += 32) {
            const lx = l.x + cos * d;
            const ly = l.y + sin * d;
            if (lx >= 0 && lx <= FIELD_W && ly >= 0 && ly <= FIELD_H) {
              this.spawnItem(itemKind, lx, ly, true);
            }
          }
        }
        l.active = false;
        count++;
      }
    }
    return count;
  }

  collectAllItems(): void {
    for (const it of this.items) {
      if (it.active) it.magnet = true;
    }
  }

  update(
    playerX: number,
    playerY: number,
    isFocused: boolean,
    canPocCollect = true,
    pocY = POC_Y,
    itemFallMul = 1.0,
    isShooting = true,
    extraPullRadius = 0,
  ): void {
    if (this.reisenIllusionTimer > 0) this.reisenIllusionTimer--;

    let activeCount = 0;
    for (let i = 0; i < MAX_BULLETS; i++) {
      const b = this.bullets[i];
      if (!b.active) continue;
      b.age++;
      b.spinAngle += 0.08;
      if (b.cancelGrace > 0) b.cancelGrace--;
      if (b.offscreenGrace > 0) b.offscreenGrace--;

      // Authentic TH08 spawn glow: bullet emerges slowly while delay > 0
      if (b.delay > 0) {
        b.delay--;
        b.x += b.vx * 0.25;
        b.y += b.vy * 0.25;
        activeCount++;
        continue;
      }

      // Reisen illusion phase: temporarily fades & becomes intangible, then solidifies cleanly
      if (b.illusionPhase) {
        if (this.reisenIllusionTimer > 0) {
          b.alpha = 0.28 + 0.22 * Math.sin(this.reisenIllusionTimer * 0.22);
          b.intangible = this.reisenIllusionTimer > 20;
        } else {
          b.illusionPhase = false;
          b.intangible = false;
          b.alpha = 1;
        }
      }

      // Sequential 18-slot etEx wait timer
      if (b.exWait > 0) {
        b.exWait--;
        if (b.exWait === 0) {
          this.advanceExSlots(b, playerX, playerY);
          if (!b.active) continue;
        }
      }

      // 1A. Directional acceleration vector (flag 16)
      if (b.accelVecTimer > 0) {
        b.accelVecTimer--;
        b.vx += b.accelAx;
        b.vy += b.accelAy;
        b.speed = Math.hypot(b.vx, b.vy);
        if (b.speed > 1e-4) b.angle = Math.atan2(b.vy, b.vx);
      }

      // 1B. Speed + Angular velocity per frame (flag 32)
      if (b.angSpeedTimer > 0) {
        b.angSpeedTimer--;
        b.speed = Math.max(0, b.speed + b.accelPerFrame);
        b.angle += b.angVelPerFrame;
        b.vx = Math.cos(b.angle) * b.speed;
        b.vy = Math.sin(b.angle) * b.speed;
      }

      // 2. Timed Decelerate + Turn / Re-Aim (flags 64 / 128 — supports 1-frame intervals too!)
      if (b.turnMode !== 0 && b.turnCount > 0 && b.turnDelay > 0) {
        if (b.turnDecel > 0 && b.turnTimer > 1) {
          b.speed = Math.max(0, b.speed - b.turnDecel);
          b.vx = Math.cos(b.angle) * b.speed;
          b.vy = Math.sin(b.angle) * b.speed;
        }
        b.turnTimer--;
        if (b.turnTimer <= 0) {
          this.executeTurn(b, playerX, playerY);
        }
      }

      // 3. Advance position
      b.x += b.vx;
      b.y += b.vy;

      // 4. Screen wrap (flags 0x400000 / 0x800000)
      if (b.wrapTimerX > 0) {
        b.wrapTimerX--;
        if (b.x < 0) b.x += FIELD_W;
        else if (b.x > FIELD_W) b.x -= FIELD_W;
      }
      if (b.wrapTimerY > 0) {
        b.wrapTimerY--;
        if (b.y < 0) b.y += FIELD_H;
        else if (b.y > FIELD_H) b.y -= FIELD_H;
      }

      // 5. Authentic TH08 Wall Bounce (1024 = all 4 walls, 2048 = left/right/top walls!)
      if (b.bounceMode !== 0 && b.bounceLeft > 0) {
        let bounced = false;
        const margin = Math.max(4, b.radius);
        if (b.x <= margin && b.vx < 0) {
          b.x = margin;
          b.vx = -b.vx;
          bounced = true;
        } else if (b.x >= FIELD_W - margin && b.vx > 0) {
          b.x = FIELD_W - margin;
          b.vx = -b.vx;
          bounced = true;
        }
        if (b.y <= margin && b.vy < 0) {
          b.y = margin;
          b.vy = -b.vy;
          bounced = true;
        } else if (b.bounceMode === 1024 && b.y >= FIELD_H - margin && b.vy > 0) {
          b.y = FIELD_H - margin;
          b.vy = -b.vy;
          bounced = true;
        }

        if (bounced) {
          b.bounceLeft--;
          b.angle = Math.atan2(b.vy, b.vx);
          if (b.bounceSpeed > UNSET_F) {
            b.speed = Math.abs(b.bounceSpeed);
          }
          if (b.turnMode === 128 && b.turnDelay <= 1 && b.turnCount > 0) {
            b.turnCount--;
            b.angle = Math.atan2(playerY - b.y, playerX - b.x) + (b.turnAngle > UNSET_F ? b.turnAngle : 0);
            if (b.turnSpeed > UNSET_F) b.speed = Math.abs(b.turnSpeed);
          }
          b.vx = Math.cos(b.angle) * b.speed;
          b.vy = Math.sin(b.angle) * b.speed;
          this.applyMorph(b);
          this.spawnBurst(b.x, b.y, '#e0f2fe', 3);
        }
      }

      const offMargin = Math.max(36, b.radius * 3);
      const isOffscreen =
        b.x < -offMargin || b.x > FIELD_W + offMargin || b.y < -offMargin || b.y > FIELD_H + offMargin;
      if (isOffscreen && b.offscreenGrace <= 0 && b.wrapTimerX <= 0 && b.wrapTimerY <= 0) {
        b.active = false;
      } else {
        activeCount++;
      }
    }
    this.activeBulletCount = activeCount;

    // Lasers (authentic dynamic growth + fade-out!)
    for (let i = 0; i < MAX_LASERS; i++) {
      const l = this.lasers[i];
      if (!l.active) continue;
      l.age++;
      l.angle += l.angVel;
      if (l.speed > 0.1 && l.curLength < l.maxLength) {
        l.curLength = Math.min(l.maxLength, l.curLength + l.speed);
      }
      if (l.grazeCooldown > 0) l.grazeCooldown--;
      if (l.age >= l.startDelay + l.duration + l.endDuration) {
        l.active = false;
      }
    }

    // Items (Authentic TH08 PoC, Sakuya slow fall, Time Orb delayed/ceasefire auto-collect!)
    const autoCollect = canPocCollect && playerY <= pocY;
    const pullRadius = (isFocused ? 76 : 44) + extraPullRadius;
    for (let i = 0; i < MAX_ITEMS; i++) {
      const it = this.items[i];
      if (!it.active) continue;
      it.age++;
      if (autoCollect && it.age > 8) it.magnet = true;
      // Authentic TH08: Time Orbs auto-magnet after ~35 frames or immediately when not shooting!
      if (it.kind === 'time_orb' && (it.age > 35 || (!isShooting && it.age > 8))) {
        it.magnet = true;
      }

      const dx = playerX - it.x;
      const dy = playerY - it.y;
      const dist = Math.hypot(dx, dy);
      if (it.magnet || dist < pullRadius) {
        const pullSpd = it.magnet ? 9.0 : 5.0;
        if (dist > 0.1) {
          it.x += (dx / dist) * pullSpd;
          it.y += (dy / dist) * pullSpd;
        }
      } else {
        const maxFall = 2.6 * itemFallMul;
        it.vy = Math.min(maxFall, it.vy + 0.06 * itemFallMul);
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
      const x0 = l.startOffset;
      const x1 = l.startOffset + l.curLength;
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.angle);
      ctx.globalCompositeOperation = 'lighter';

      if (l.age < l.startDelay) {
        const pulse = 0.35 + 0.35 * Math.sin(l.age * 0.4);
        ctx.strokeStyle = col;
        ctx.globalAlpha = pulse;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x0, 0);
        ctx.lineTo(x1, 0);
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
        ctx.moveTo(x0, 0);
        ctx.lineTo(x1, 0);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(1, curW * 0.42);
        ctx.globalAlpha = 0.95 * widthFactor;
        ctx.beginPath();
        ctx.moveTo(x0, 0);
        ctx.lineTo(x1, 0);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x0, 0, curW * 0.65, 0, Math.PI * 2);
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
        const s = 1 + (b.delay / Math.max(1, b.delayMax)) * 1.1;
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
          additive: spec.additive || b.additiveOverride,
          alpha: b.alpha,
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

    // 4. Floating texts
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
