import type { AudioEngine } from '../assets/AudioEngine';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import { FIELD_CX, FIELD_H, FIELD_W, TEAMS, type TeamId, type TeamInfo } from '../types';
import type { BulletSystem } from './BulletSystem';
import type { GaugeSystem } from './GaugeSystem';
import type { InputManager } from './InputManager';

export interface PlayerShot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  homing: boolean;
  piercing: boolean;
  color: string;
  width: number;
  height: number;
  isYoukaiShot: boolean;
  age: number;
  maxAge: number;
  spriteAnm?: string;
  spriteId?: number;
}

export interface ActiveBomb {
  active: boolean;
  isLastSpell: boolean;
  isYoukai: boolean;
  teamId: TeamId;
  spellName: string;
  faceAnm: string;
  timer: number;
  maxTimer: number;
  x: number;
  y: number;
}

export interface TargetableEnemy {
  active: boolean;
  x: number;
  y: number;
  isFamiliar: boolean;
  invuln: number;
}

const MAX_PLAYER_SHOTS = 260;

export class PlayerSystem {
  team: TeamInfo = TEAMS[0];
  x = FIELD_CX;
  y = FIELD_H - 72;
  lives = 3;
  bombs = 3;
  power = 0; // 0..128 (MAX!)
  score = 0;
  graze = 0;
  pointItems = 0;

  isFocused = false;
  wasFocused = false;
  swapAnimTimer = 0;
  moveDir = 0; // -1 left, 0 neutral, 1 right
  animFrame = 0;

  invulnTimer = 0;
  respawnTimer = 0;
  deathbombTimer = 0; // TH08 Last Spell (喰らいボム) window!
  shotCooldown = 0;
  optionCooldown = 0;

  // Familiar / Option positions (for Remilia fixed familiars, Youmu trailing half-phantom, etc.)
  options: { x: number; y: number; fixed: boolean }[] = [
    { x: FIELD_CX - 28, y: FIELD_H - 72, fixed: false },
    { x: FIELD_CX + 28, y: FIELD_H - 72, fixed: false },
    { x: FIELD_CX - 46, y: FIELD_H - 58, fixed: false },
    { x: FIELD_CX + 46, y: FIELD_H - 58, fixed: false },
  ];

  shots: PlayerShot[] = [];
  bomb: ActiveBomb = {
    active: false,
    isLastSpell: false,
    isYoukai: false,
    teamId: 0,
    spellName: '',
    faceAnm: 'face_rm00',
    timer: 0,
    maxTimer: 180,
    x: FIELD_CX,
    y: FIELD_H - 72,
  };

  constructor() {
    for (let i = 0; i < MAX_PLAYER_SHOTS; i++) {
      this.shots.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: -14,
        damage: 10,
        radius: 8,
        homing: false,
        piercing: false,
        color: '#ff6666',
        width: 8,
        height: 20,
        isYoukaiShot: false,
        age: 0,
        maxAge: 90,
      });
    }
  }

  reset(teamId: TeamId, startLives: number, startBombs: number, fullPower = false): void {
    this.team = TEAMS[teamId];
    this.x = FIELD_CX;
    this.y = FIELD_H - 72;
    this.lives = startLives;
    this.bombs = startBombs;
    this.power = fullPower ? 128 : 0;
    this.score = 0;
    this.graze = 0;
    this.pointItems = 0;
    this.isFocused = false;
    this.wasFocused = false;
    this.invulnTimer = 120;
    this.respawnTimer = 0;
    this.deathbombTimer = 0;
    this.bomb.active = false;
    this.clearShots();
    this.resetOptions();
  }

  resetPositionForStage(): void {
    this.x = FIELD_CX;
    this.y = FIELD_H - 72;
    this.invulnTimer = 90;
    this.deathbombTimer = 0;
    this.clearShots();
    this.resetOptions();
  }

  private resetOptions(): void {
    for (const o of this.options) {
      o.x = this.x;
      o.y = this.y;
      o.fixed = false;
    }
  }

  clearShots(): void {
    for (const s of this.shots) s.active = false;
  }

  get powerLevel(): number {
    if (this.power >= 128) return 4;
    if (this.power >= 80) return 3;
    if (this.power >= 48) return 2;
    if (this.power >= 16) return 1;
    return 0;
  }

  get activeOptionCount(): number {
    if (this.power >= 80) return 4;
    if (this.power >= 48) return 3;
    if (this.power >= 16) return 2;
    if (this.power >= 8) return 1;
    return 0;
  }

  triggerHit(audio: AudioEngine, bullets: BulletSystem): void {
    if (this.invulnTimer > 0 || this.respawnTimer > 0 || this.deathbombTimer > 0) return;
    // Enter TH08 Last Spell / Deathbomb window!
    // Border Team (Reimu/Yukari) famously gets a longer deathbomb window!
    this.deathbombTimer = this.team.id === 0 ? 22 : 14;
    audio.playSfx('se_pldead00', 0.9, 100);
    bullets.spawnBurst(this.x, this.y, '#ffffff', 16, true);
  }

  activateBomb(isLastSpell: boolean, audio: AudioEngine, bullets: BulletSystem): boolean {
    if (this.bomb.active) return false;
    const cost = isLastSpell ? 2 : 1;
    if (this.bombs < cost) return false;

    this.bombs -= cost;
    this.deathbombTimer = 0;
    this.invulnTimer = isLastSpell ? 240 : 185;
    this.bomb.active = true;
    this.bomb.isLastSpell = isLastSpell;
    this.bomb.isYoukai = this.isFocused;
    this.bomb.teamId = this.team.id;
    this.bomb.spellName = isLastSpell
      ? this.isFocused
        ? this.team.lastSpellYoukai
        : this.team.lastSpellHuman
      : this.isFocused
        ? this.team.youkaiBombName
        : this.team.humanBombName;
    this.bomb.faceAnm = this.isFocused ? this.team.youkaiFaceAnm : this.team.humanFaceAnm;
    this.bomb.timer = 0;
    this.bomb.maxTimer = isLastSpell ? 210 : 165;
    this.bomb.x = this.x;
    this.bomb.y = this.y;

    audio.playSfx('se_cat00', 1.0, 100);
    audio.playSfx('se_nep00', 0.9, 100);
    bullets.cancelBullets(true);
    bullets.collectAllItems();
    return true;
  }

  update(
    input: InputManager,
    audio: AudioEngine,
    bullets: BulletSystem,
    gauge: GaugeSystem,
    enemies: TargetableEnemy[],
    dialogueActive: boolean,
    onPlayerDeath: () => void,
  ): void {
    this.animFrame++;
    if (this.invulnTimer > 0) this.invulnTimer--;
    if (this.swapAnimTimer > 0) this.swapAnimTimer--;

    // Always keep focus state synced with Shift / mobile button even during deathbomb window
    this.wasFocused = this.isFocused;
    this.isFocused = input.isDown('focus');

    // Handle Deathbomb / Last Spell window!
    if (this.deathbombTimer > 0) {
      if (input.justPressed('bomb')) {
        // Try Last Spell (2 bombs) first; fallback to normal deathbomb (1 bomb) if only 1 left
        if (this.bombs >= 2) {
          this.activateBomb(true, audio, bullets);
          return;
        } else if (this.bombs >= 1) {
          this.activateBomb(false, audio, bullets);
          return;
        }
      }
      this.deathbombTimer--;
      if (this.deathbombTimer === 0) {
        // Confirmed miss!
        this.lives--;
        this.bombs = Math.max(this.bombs, 3);
        this.power = Math.max(0, this.power - 16);
        gauge.onMiss();
        bullets.cancelBullets(false, this.x, this.y, 175);
        // Drop power items like TH08
        for (let k = 0; k < 5; k++) {
          bullets.spawnItem(k === 0 ? 'big_power' : 'power', this.x + (k - 2) * 18, this.y - 36);
        }
        this.respawnTimer = 42;
        this.invulnTimer = 210;
        onPlayerDeath();
      }
      return;
    }

    if (this.respawnTimer > 0) {
      this.respawnTimer--;
      this.x = FIELD_CX;
      this.y = FIELD_H - 72 + (this.respawnTimer / 42) * 52;
      this.updateShots(enemies);
      return;
    }

    // Focus / Youkai swap audio + ring
    if (this.isFocused !== this.wasFocused) {
      this.swapAnimTimer = 14;
      audio.playSfx(this.isFocused ? 'se_opshow' : 'se_ophide', 0.45, 80);
    }

    // Movement (Keyboard/Gamepad + 1:1 Mobile Touch Drag!)
    let dx = 0;
    let dy = 0;
    if (input.isDown('left')) dx -= 1;
    if (input.isDown('right')) dx += 1;
    if (input.isDown('up')) dy -= 1;
    if (input.isDown('down')) dy += 1;

    const touch = input.consumeTouchDelta();
    if (Math.abs(touch.dx) > 0.05 || Math.abs(touch.dy) > 0.05) {
      const mul = this.isFocused ? 0.58 : 1.0;
      this.x = Math.max(12, Math.min(FIELD_W - 12, this.x + touch.dx * mul));
      this.y = Math.max(18, Math.min(FIELD_H - 16, this.y + touch.dy * mul));
      dx = touch.dx < -0.6 ? -1 : touch.dx > 0.6 ? 1 : dx;
      dy = touch.dy < -0.6 ? -1 : touch.dy > 0.6 ? 1 : dy;
    }
    this.moveDir = dx;

    if ((dx !== 0 || dy !== 0) && Math.abs(touch.dx) <= 0.05 && Math.abs(touch.dy) <= 0.05) {
      const len = Math.hypot(dx, dy);
      const spd = this.isFocused ? this.team.youkaiSpeed : this.team.humanSpeed;
      this.x += (dx / len) * spd;
      this.y += (dy / len) * spd;
      this.x = Math.max(12, Math.min(FIELD_W - 12, this.x));
      this.y = Math.max(18, Math.min(FIELD_H - 16, this.y));
    }

    // Update familiar / option positions
    this.updateOptions(dx, dy);

    const shooting = input.isDown('shot') || input.autoShotEnabled;
    // Passive slight gauge drift while shooting
    if (!dialogueActive && shooting) {
      gauge.shiftToward(this.isFocused, 0.22);
    }

    // Bomb trigger
    if (!dialogueActive && input.justPressed('bomb') && this.bombs > 0 && !this.bomb.active) {
      this.activateBomb(false, audio, bullets);
    }

    // Active bomb update
    if (this.bomb.active) {
      this.bomb.timer++;
      if (this.bomb.timer % 5 === 0) {
        bullets.cancelBullets(true);
      }
      if (this.bomb.timer >= this.bomb.maxTimer) {
        this.bomb.active = false;
      }
    }

    // Shooting
    if (this.shotCooldown > 0) this.shotCooldown--;
    if (this.optionCooldown > 0) this.optionCooldown--;
    if (!dialogueActive && shooting) {
      if (this.shotCooldown === 0) {
        this.fireMainShot(audio);
      }
      if (this.optionCooldown === 0 && this.activeOptionCount > 0) {
        this.fireOptionShots();
      }
    }

    this.updateShots(enemies);
  }

  private updateOptions(dx: number, dy: number): void {
    const count = this.activeOptionCount;
    for (let i = 0; i < 4; i++) {
      const o = this.options[i];
      if (i >= count) {
        o.x = this.x;
        o.y = this.y;
        continue;
      }
      // Scarlet team (Remilia focused): familiars stay FIXED in place while focused!
      if (this.team.id === 2 && this.isFocused) {
        o.fixed = true;
        continue;
      }
      o.fixed = false;
      let tx = this.x;
      let ty = this.y;
      if (this.team.id === 3 && !this.isFocused) {
        // Youmu half-phantom trails behind movement direction!
        const offset = (i + 1) * 14;
        tx = this.x - dx * offset * 1.4 + (i % 2 === 0 ? -16 : 16);
        ty = this.y - dy * offset * 1.4 + 14;
      } else if (this.isFocused) {
        // Tight focused formation in front of character
        const spread = count === 1 ? 0 : (i - (count - 1) / 2) * 16;
        tx = this.x + spread;
        ty = this.y - 24 - (i === 1 || i === 2 ? 4 : 0);
      } else {
        // Wide unfocused formation flanking character
        const spread = count === 1 ? 0 : (i - (count - 1) / 2) * 28;
        tx = this.x + spread;
        ty = this.y + (Math.abs(spread) > 25 ? 8 : -6);
      }
      o.x += (tx - o.x) * 0.24;
      o.y += (ty - o.y) * 0.24;
    }
  }

  private spawnShot(partial: Partial<PlayerShot>): void {
    for (let i = 0; i < MAX_PLAYER_SHOTS; i++) {
      const s = this.shots[i];
      if (!s.active) {
        s.active = true;
        s.x = partial.x ?? this.x;
        s.y = partial.y ?? this.y - 12;
        s.vx = partial.vx ?? 0;
        s.vy = partial.vy ?? -15;
        s.damage = partial.damage ?? 12;
        s.radius = partial.radius ?? 9;
        s.homing = partial.homing ?? false;
        s.piercing = partial.piercing ?? false;
        s.color = partial.color ?? '#ff8888';
        s.width = partial.width ?? 10;
        s.height = partial.height ?? 22;
        s.isYoukaiShot = partial.isYoukaiShot ?? this.isFocused;
        s.age = 0;
        s.maxAge = partial.maxAge ?? 65;
        s.spriteAnm = partial.spriteAnm;
        s.spriteId = partial.spriteId;
        return;
      }
    }
  }

  private fireMainShot(audio: AudioEngine): void {
    audio.playSfx('se_plst00', 0.25, 55);
    const lv = this.powerLevel;
    const youkai = this.isFocused;
    this.shotCooldown = 4;

    switch (this.team.id) {
      case 0: // Border Team: Reimu (wide amulets) / Yukari (high-power purple needles)
        if (!youkai) {
          this.spawnShot({ x: this.x - 8, y: this.y - 14, vy: -16, damage: 11 + lv * 2, color: '#ff5566', spriteAnm: 'player00', spriteId: 31 });
          this.spawnShot({ x: this.x + 8, y: this.y - 14, vy: -16, damage: 11 + lv * 2, color: '#ff5566', spriteAnm: 'player00', spriteId: 31 });
          if (lv >= 2) {
            this.spawnShot({ x: this.x - 14, y: this.y - 10, vx: -1.4, vy: -15.5, damage: 9, color: '#ff7788', spriteAnm: 'player00', spriteId: 31 });
            this.spawnShot({ x: this.x + 14, y: this.y - 10, vx: 1.4, vy: -15.5, damage: 9, color: '#ff7788', spriteAnm: 'player00', spriteId: 31 });
          }
        } else {
          this.spawnShot({ x: this.x - 6, y: this.y - 16, vy: -19, damage: 15 + lv * 2.5, color: '#d8b4fe', width: 6, height: 28, spriteAnm: 'player00', spriteId: 35 });
          this.spawnShot({ x: this.x + 6, y: this.y - 16, vy: -19, damage: 15 + lv * 2.5, color: '#d8b4fe', width: 6, height: 28, spriteAnm: 'player00', spriteId: 35 });
        }
        break;

      case 1: // Magic Team: Marisa (fast stars) / Alice (focused needle stream)
        if (!youkai) {
          this.spawnShot({ x: this.x - 9, y: this.y - 14, vy: -17, damage: 13 + lv * 2, color: '#fde047', width: 10, height: 22 });
          this.spawnShot({ x: this.x + 9, y: this.y - 14, vy: -17, damage: 13 + lv * 2, color: '#fde047', width: 10, height: 22 });
          if (lv >= 2) {
            this.spawnShot({ x: this.x, y: this.y - 18, vy: -18, damage: 14, color: '#fef08a', width: 12, height: 24 });
          }
        } else {
          this.spawnShot({ x: this.x - 7, y: this.y - 16, vy: -19, damage: 14 + lv * 2, color: '#60a5fa', width: 7, height: 28 });
          this.spawnShot({ x: this.x + 7, y: this.y - 16, vy: -19, damage: 14 + lv * 2, color: '#60a5fa', width: 7, height: 28 });
        }
        break;

      case 2: // Scarlet Team: Sakuya (wide silver knives) / Remilia (crimson fangs)
        if (!youkai) {
          const lanes = lv >= 3 ? [-16, -6, 6, 16] : [-10, 10];
          for (const lx of lanes) {
            this.spawnShot({ x: this.x + lx, y: this.y - 12, vx: lx * 0.14, vy: -16, damage: 9 + lv * 1.5, color: '#bae6fd', width: 6, height: 20 });
          }
        } else {
          this.spawnShot({ x: this.x - 8, y: this.y - 16, vy: -18, damage: 15 + lv * 2.5, color: '#fb7185', width: 9, height: 24 });
          this.spawnShot({ x: this.x + 8, y: this.y - 16, vy: -18, damage: 15 + lv * 2.5, color: '#fb7185', width: 9, height: 24 });
        }
        break;

      case 3: // Ghost Team: Youmu (emerald slashes) / Yuyuko (wide sakura butterflies)
        if (!youkai) {
          this.spawnShot({ x: this.x - 7, y: this.y - 16, vy: -18, damage: 14 + lv * 2.2, color: '#6ee7b7', width: 8, height: 24 });
          this.spawnShot({ x: this.x + 7, y: this.y - 16, vy: -18, damage: 14 + lv * 2.2, color: '#6ee7b7', width: 8, height: 24 });
        } else {
          const spread = lv >= 2 ? [-3.5, -1.6, 0, 1.6, 3.5] : [-2.2, 0, 2.2];
          for (const vx of spread) {
            this.spawnShot({ x: this.x + vx * 4, y: this.y - 12, vx, vy: -12.5, damage: 10 + lv * 1.6, color: '#f9a8d4', width: 14, height: 14, radius: 11 });
          }
        }
        break;
    }
  }

  private fireOptionShots(): void {
    const count = this.activeOptionCount;
    const youkai = this.isFocused;
    this.optionCooldown = this.team.id === 1 && !youkai ? 10 : 7;

    for (let i = 0; i < count; i++) {
      const o = this.options[i];
      if (this.team.id === 0) {
        // Reimu homing amulets / Yukari Ran high-speed homing needles
        this.spawnShot({
          x: o.x,
          y: o.y - 6,
          vx: (i - (count - 1) / 2) * (youkai ? 0.5 : 1.5),
          vy: youkai ? -15 : -11,
          damage: youkai ? 13 : 9,
          homing: true,
          color: youkai ? '#c084fc' : '#f472b6',
          width: 9,
          height: 16,
          spriteAnm: 'player00',
          spriteId: youkai ? 36 : 33,
        });
      } else if (this.team.id === 1) {
        // Marisa missiles / Alice doll lasers
        this.spawnShot({
          x: o.x,
          y: o.y - 8,
          vx: 0,
          vy: youkai ? -20 : -11,
          damage: youkai ? 16 : 18,
          piercing: youkai,
          color: youkai ? '#38bdf8' : '#fb923c',
          width: youkai ? 8 : 11,
          height: youkai ? 34 : 20,
        });
      } else if (this.team.id === 2) {
        // Sakuya auto-aim knives / Remilia fixed-familiar crimson beams
        this.spawnShot({
          x: o.x,
          y: o.y - 6,
          vx: (i - (count - 1) / 2) * (youkai ? 0.3 : 1.1),
          vy: -15,
          damage: youkai ? 16 : 10,
          homing: !youkai,
          color: youkai ? '#f43f5e' : '#e0f2fe',
          width: 8,
          height: 22,
        });
      } else {
        // Youmu half-phantom / Yuyuko wide spirit butterflies
        this.spawnShot({
          x: o.x,
          y: o.y - 6,
          vx: youkai ? (i - (count - 1) / 2) * 1.6 : 0,
          vy: youkai ? -12 : -17,
          damage: youkai ? 12 : 15,
          homing: youkai,
          color: youkai ? '#f472b6' : '#a7f3d0',
          width: 11,
          height: 18,
        });
      }
    }
  }

  private updateShots(enemies: TargetableEnemy[]): void {
    for (let i = 0; i < MAX_PLAYER_SHOTS; i++) {
      const s = this.shots[i];
      if (!s.active) continue;
      s.age++;
      if (s.age > s.maxAge) {
        s.active = false;
        continue;
      }
      if (s.homing && enemies.length > 0) {
        let best: TargetableEnemy | null = null;
        let bestD2 = 340 * 340;
        for (const e of enemies) {
          if (!e.active || e.invuln > 0) continue;
          // TH08 rule: Youkai shots pass right through familiars!
          if (s.isYoukaiShot && e.isFamiliar) continue;
          const dx = e.x - s.x;
          const dy = e.y - s.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bestD2) {
            bestD2 = d2;
            best = e;
          }
        }
        if (best) {
          const desired = Math.atan2(best.y - s.y, best.x - s.x);
          const cur = Math.atan2(s.vy, s.vx);
          let diff = desired - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextAng = cur + Math.max(-0.18, Math.min(0.18, diff));
          const spd = Math.hypot(s.vx, s.vy);
          s.vx = Math.cos(nextAng) * spd;
          s.vy = Math.sin(nextAng) * spd;
        }
      }
      s.x += s.vx;
      s.y += s.vy;
      if (s.x < -30 || s.x > FIELD_W + 30 || s.y < -40 || s.y > FIELD_H + 30) {
        s.active = false;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer, showHitboxAlways: boolean): void {
    // 1. Active Bomb visual effect
    if (this.bomb.active) {
      this.renderBombEffect(ctx, sprites);
    }

    // 2. Player shots
    for (let i = 0; i < MAX_PLAYER_SHOTS; i++) {
      const s = this.shots[i];
      if (!s.active) continue;
      if (s.spriteAnm && s.spriteId !== undefined) {
        // Horizontal shot sprites (64x16) point right in sheet -> rotate directly along velocity vector
        const isHorizSprite = s.spriteId === 31 || s.spriteId === 35 || s.spriteId === 36;
        const rot = isHorizSprite ? Math.atan2(s.vy, s.vx) : Math.atan2(s.vy, s.vx) + Math.PI / 2;
        sprites.drawSprite(ctx, s.spriteAnm, s.spriteId, s.x, s.y, {
          rotation: rot,
          alpha: 0.85,
          additive: true,
        });
      } else {
        const ang = Math.atan2(s.vy, s.vx) + Math.PI / 2;
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(ang);
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.78;
        ctx.fillStyle = s.color;
        ctx.fillRect(-s.width / 2, -s.height / 2, s.width, s.height);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-s.width * 0.22, -s.height * 0.35, s.width * 0.44, s.height * 0.7);
        ctx.restore();
      }
    }

    if (this.respawnTimer > 0 && Math.floor(this.respawnTimer / 3) % 2 === 0) return;

    // 3. Familiar / Option orbs
    const optCount = this.activeOptionCount;
    for (let i = 0; i < optCount; i++) {
      const o = this.options[i];
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.rotate(this.animFrame * 0.12 * (i % 2 === 0 ? 1 : -1));
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = this.isFocused ? this.team.youkaiColor : this.team.accentColor;
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-5, -5, 10, 10);
      ctx.restore();
    }

    // 4. Character sprite from original player00..03.anm!
    const blink = this.invulnTimer > 0 && Math.floor(this.invulnTimer / 3) % 2 === 0;
    const baseCycle = Math.floor(this.animFrame / 6) % 4;
    let spriteId = baseCycle;
    let flipX = false;

    if (this.team.id === 0 || this.team.id === 1) {
      // player00 (Reimu/Yukari) & player01 (Marisa/Alice):
      // 0..3 human idle, 4..10 human turn, 11..14 youkai idle, 15..21 youkai turn
      if (this.moveDir === 0) {
        spriteId = this.isFocused ? 11 + baseCycle : baseCycle;
      } else {
        spriteId = (this.isFocused ? 17 : 6) + (Math.floor(this.animFrame / 5) % 4);
        flipX = this.moveDir > 0;
      }
    } else if (this.team.id === 2) {
      // player02 (Sakuya/Remilia):
      // 0..3 Sakuya idle, 4..10 Sakuya turn, 11..14 Remilia idle, 15..19 Remilia turn
      if (this.moveDir === 0) {
        spriteId = this.isFocused ? 11 + baseCycle : baseCycle;
      } else {
        spriteId = this.isFocused ? 15 + (Math.floor(this.animFrame / 5) % 4) : 6 + (Math.floor(this.animFrame / 5) % 4);
        flipX = this.moveDir > 0;
      }
    } else {
      // player03 (Youmu/Yuyuko): 0..3 human idle, 4..7 human turn, 8..11 youkai idle, 12..15 youkai turn
      if (this.moveDir === 0) {
        spriteId = this.isFocused ? 8 + baseCycle : baseCycle;
      } else {
        spriteId = (this.isFocused ? 12 : 4) + baseCycle;
        flipX = this.moveDir > 0;
      }
    }

    sprites.drawSprite(ctx, this.team.anmKey, spriteId, this.x, this.y, {
      alpha: blink ? 0.45 : 1,
      scaleX: flipX ? -1 : 1,
    });

    // Swap ring flash
    if (this.swapAnimTimer > 0) {
      const p = 1 - this.swapAnimTimer / 14;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = this.isFocused ? this.team.youkaiColor : this.team.accentColor;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 12 + p * 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Focused Hitbox crystal (original TH08 glowing rotating hitbox!)
    if (this.isFocused || showHitboxAlways) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.animFrame * 0.06);
      ctx.strokeStyle = this.isFocused ? '#f0abfc' : '#fda4af';
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(0, 0, this.team.hitboxRadius + 1.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff2244';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderBombEffect(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer): void {
    const b = this.bomb;
    const prog = b.timer / b.maxTimer;
    ctx.save();

    // Dramatic background darken + spell cut-in portrait (first 90 frames)
    if (b.timer < 95) {
      const fade = b.timer < 15 ? b.timer / 15 : b.timer > 75 ? (95 - b.timer) / 20 : 1;
      ctx.fillStyle = b.isLastSpell ? 'rgba(45, 5, 60, 0.42)' : 'rgba(10, 8, 36, 0.32)';
      ctx.globalAlpha = fade;
      ctx.fillRect(0, 0, FIELD_W, FIELD_H);

      const slideX = b.timer < 18 ? -90 + (b.timer / 18) * 180 : 90;
      sprites.drawSprite(ctx, b.faceAnm, 0, slideX, FIELD_H - 150, {
        alpha: fade * 0.82,
        scaleX: 0.72,
        scaleY: 0.72,
      });

      // Player Spell Card Banner positioned cleanly above the bottom-left Phantom Gauge
      ctx.globalAlpha = fade;
      ctx.fillStyle = 'rgba(12, 6, 30, 0.84)';
      ctx.fillRect(10, FIELD_H - 64, FIELD_W - 20, 28);
      ctx.strokeStyle = b.isLastSpell ? '#fbbf24' : '#c084fc';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(10, FIELD_H - 64, FIELD_W - 20, 28);
      ctx.font = 'bold 14px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = b.isLastSpell ? '#fde68a' : '#f5d0fe';
      ctx.fillText(
        `${b.isLastSpell ? '★ 决死符卡  ' : ''}${b.spellName}`,
        22,
        FIELD_H - 45,
      );
    }

    // Team-specific bomb visual!
    ctx.globalCompositeOperation = 'lighter';
    if (b.teamId === 1 && !b.isYoukai) {
      // MARISA MASTER SPARK / FINAL SPARK!!
      const beamW = (b.isLastSpell ? 150 : 115) * Math.sin(Math.min(1, prog * 1.15) * Math.PI);
      const grad = ctx.createLinearGradient(this.x - beamW, 0, this.x + beamW, 0);
      grad.addColorStop(0, 'rgba(255,60,180,0)');
      grad.addColorStop(0.2, 'rgba(255,140,40,0.75)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.8, 'rgba(80,200,255,0.75)');
      grad.addColorStop(1, 'rgba(160,60,255,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(this.x - beamW, 0, beamW * 2, this.y);
    } else {
      // Multi-ring expanding Danmaku Spell Seal (Fantasy Seal, Quadruple Barrier, Scarlet Meister, Ghastly Dream)
      const count = b.isLastSpell ? 8 : 6;
      const rad = 30 + prog * 210;
      for (let k = 0; k < count; k++) {
        const ang = (k / count) * Math.PI * 2 + b.timer * 0.06;
        const ox = this.x + Math.cos(ang) * rad * 0.55;
        const oy = this.y + Math.sin(ang) * rad * 0.55;
        const col = b.isYoukai ? this.team.youkaiColor : this.team.accentColor;
        ctx.fillStyle = col;
        ctx.globalAlpha = (1 - prog) * 0.65;
        ctx.beginPath();
        ctx.arc(ox, oy, 24 + Math.sin(b.timer * 0.2 + k) * 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(this.x, this.y, rad * (0.4 + 0.15 * k), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
