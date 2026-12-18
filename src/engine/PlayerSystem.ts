import type { AudioEngine } from '../assets/AudioEngine';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import {
  FIELD_CX,
  FIELD_H,
  FIELD_W,
  POC_Y,
  TEAMS,
  type ShtCharData,
  type ShtDataMap,
  type ShtPowerTier,
  type ShtShotSpec,
  type SoloMode,
  type TeamId,
  type TeamInfo,
} from '../types';
import type { BulletSystem } from './BulletSystem';
import type { GaugeSystem } from './GaugeSystem';
import type { InputManager } from './InputManager';

export interface PlayerShot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  accel: number;
  maxSpeed: number;
  angle: number;
  damage: number;
  radius: number;
  homing: boolean;
  piercing: boolean;
  isLaser: boolean;
  splashRadius: number;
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
  uid: number;
  active: boolean;
  x: number;
  y: number;
  isFamiliar: boolean;
  invuln: number;
  flags: number;
}

const MAX_PLAYER_SHOTS = 320;

export class PlayerSystem {
  team: TeamInfo = TEAMS[0];
  soloMode: SoloMode = 'pair';
  private shtData: ShtDataMap = {};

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
  isShooting = false;
  swapAnimTimer = 0;
  // Authentic TH08: 8-frame transition delay for Familiar interaction when switching Human <-> Youkai
  private familiarYoukaiDelay = 0;
  familiarYoukaiEffective = false;
  moveDir = 0;
  animFrame = 0;

  invulnTimer = 0;
  respawnTimer = 0;
  deathbombTimer = 0;
  private shotTick = 0;
  private lastShotSfxTick = -10;
  private youmuAimAngle = -Math.PI / 2;
  private ranLockedUid = -1;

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
        accel: 0,
        maxSpeed: 24,
        angle: -Math.PI / 2,
        damage: 10,
        radius: 8,
        homing: false,
        piercing: false,
        isLaser: false,
        splashRadius: 0,
        color: '#ff6666',
        width: 8,
        height: 20,
        isYoukaiShot: false,
        age: 0,
        maxAge: 90,
      });
    }
  }

  setShtData(shtData: ShtDataMap): void {
    this.shtData = shtData;
  }

  get isYoukaiActive(): boolean {
    if (this.soloMode === 'human') return false;
    if (this.soloMode === 'youkai') return true;
    return this.isFocused;
  }

  get activeCharacterName(): string {
    return this.isYoukaiActive ? this.team.youkaiNameJa : this.team.humanNameJa;
  }

  get activeAccentColor(): string {
    return this.isYoukaiActive ? this.team.youkaiColor : this.team.accentColor;
  }

  getActiveSht(): ShtCharData | undefined {
    const key = this.isYoukaiActive ? this.team.youkaiShtKey : this.team.humanShtKey;
    return this.shtData[key];
  }

  // Authentic TH08 square hitbox half-side (1.65 Border Team, 2.0 others)
  get hitboxHalfSize(): number {
    return this.team.id === 0 ? 1.65 : 2.0;
  }

  // Authentic TH08 graze radius (Scarlet Team has largest graze radius!)
  get grazeRadius(): number {
    return this.team.grazeRadius;
  }

  // Authentic TH08 PoC line height (Magic Team = 160, others = 128)
  get pocY(): number {
    return this.team.id === 1 ? 160 : POC_Y;
  }

  // Authentic TH08 Marisa Human can auto-collect above PoC even unfocused & below Full Power!
  get isMarisaHuman(): boolean {
    return this.team.id === 1 && !this.isYoukaiActive;
  }

  // Authentic TH08 Reimu is innately immune to Familiar body collision!
  get isReimuHuman(): boolean {
    return this.team.id === 0 && !this.isYoukaiActive;
  }

  // Authentic TH08 Sakuya slows item falling speed!
  get itemFallMultiplier(): number {
    return this.team.id === 2 && !this.isYoukaiActive ? 0.62 : 1.0;
  }

  // Magic Team gets slightly wider item pickup radius
  get extraItemPullRadius(): number {
    return this.team.id === 1 ? 20 : 0;
  }

  reset(
    teamId: TeamId,
    startLives: number,
    startBombs: number,
    fullPower = false,
    soloMode: SoloMode = 'pair',
  ): void {
    this.team = TEAMS[teamId];
    this.soloMode = soloMode;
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
    this.isShooting = false;
    this.familiarYoukaiEffective = soloMode === 'youkai';
    this.familiarYoukaiDelay = 0;
    this.invulnTimer = 120;
    this.respawnTimer = 0;
    this.deathbombTimer = 0;
    this.shotTick = 0;
    this.youmuAimAngle = -Math.PI / 2;
    this.ranLockedUid = -1;
    this.bomb.active = false;
    this.clearShots();
    this.resetOptions();
  }

  resetPositionForStage(): void {
    this.x = FIELD_CX;
    this.y = FIELD_H - 72;
    this.invulnTimer = 90;
    this.deathbombTimer = 0;
    this.shotTick = 0;
    this.ranLockedUid = -1;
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

  get activeOptionCount(): number {
    if (this.power >= 80) return 4;
    if (this.power >= 48) return 3;
    if (this.power >= 24) return 2;
    if (this.power >= 8) return 1;
    return 0;
  }

  // Authentic TH08 Dynamic Deathbomb Window Formula:
  // 0 bombs -> 2f; >=1 bomb -> min(15, 6 * bombs + (quotaMet ? 7 : 0)), x2 during Spell Card, x1.8 floored for Border Team!
  triggerHit(audio: AudioEngine, bullets: BulletSystem, spellActive: boolean, quotaMet: boolean): void {
    if (this.invulnTimer > 0 || this.respawnTimer > 0 || this.deathbombTimer > 0) return;
    let frames: number;
    if (this.bombs <= 0) {
      frames = 2;
    } else {
      frames = Math.min(15, 6 * this.bombs + (quotaMet ? 7 : 0));
      if (spellActive) frames *= 2;
      if (this.team.id === 0) frames = Math.floor(frames * 1.8);
    }
    this.deathbombTimer = Math.max(2, frames);
    audio.playSfx('se_pldead00', 0.9, 100);
    bullets.spawnBurst(this.x, this.y, '#ffffff', 16, true);
  }

  // Authentic TH08 Bomb & Last Spell activation:
  // - Normal Bomb: 1 bomb, active character
  // - Deathbomb Last Spell: 2 bombs (or 1 if only 1 left); in Pair mode cast by PARTNER (!isYoukaiActive), in Solo mode by self!
  activateBomb(
    isLastSpell: boolean,
    audio: AudioEngine,
    bullets: BulletSystem,
    gauge: GaugeSystem,
    forcePartner = false,
  ): boolean {
    if (this.bomb.active) return false;
    const cost = isLastSpell ? Math.min(2, this.bombs) : 1;
    if (this.bombs <= 0 || cost <= 0) return false;

    const casterIsYoukai = forcePartner && this.soloMode === 'pair' ? !this.isYoukaiActive : this.isYoukaiActive;
    this.bombs -= cost;
    this.deathbombTimer = 0;

    // Authentic TH08 per-character bomb & invuln durations (e.g., Marisa 350/380f!)
    let dur = isLastSpell ? 220 : 175;
    let inv = isLastSpell ? 260 : 210;
    if (this.team.id === 1 && !casterIsYoukai) {
      dur = isLastSpell ? 300 : 260;
      inv = isLastSpell ? 380 : 350;
    } else if (this.team.id === 3 && !casterIsYoukai) {
      dur = isLastSpell ? 190 : 150;
      inv = isLastSpell ? 240 : 200;
    }

    this.invulnTimer = inv;
    this.bomb.active = true;
    this.bomb.isLastSpell = isLastSpell;
    this.bomb.isYoukai = casterIsYoukai;
    this.bomb.teamId = this.team.id;
    this.bomb.spellName = isLastSpell
      ? casterIsYoukai
        ? this.team.lastSpellYoukai
        : this.team.lastSpellHuman
      : casterIsYoukai
        ? this.team.youkaiBombName
        : this.team.humanBombName;
    this.bomb.faceAnm = casterIsYoukai ? this.team.youkaiFaceAnm : this.team.humanFaceAnm;
    this.bomb.timer = 0;
    this.bomb.maxTimer = dur;
    this.bomb.x = this.x;
    this.bomb.y = this.y;

    // Authentic TH08: bomb pushes gauge all the way to the caster's extreme!
    gauge.onBomb(casterIsYoukai);

    audio.playSfx('se_cat00', 1.0, 100);
    audio.playSfx('se_nep00', 0.9, 100);
    bullets.cancelBullets(true, undefined, undefined, undefined, 'star', false);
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
    bombBlocked: boolean,
    onPlayerDeath: () => void,
  ): void {
    this.animFrame++;
    if (this.invulnTimer > 0) this.invulnTimer--;
    if (this.swapAnimTimer > 0) this.swapAnimTimer--;

    const prevYoukai = this.isYoukaiActive;
    this.wasFocused = this.isFocused;
    this.isFocused = input.isDown('focus');
    const curYoukai = this.isYoukaiActive;

    // Authentic TH08: 8-frame familiar transition delay when switching Human <-> Youkai
    if (curYoukai !== prevYoukai) {
      this.familiarYoukaiDelay = 8;
      // Switching back to Youmu in Pair mode resets half-phantom forward (-PI/2)
      if (this.team.id === 3 && !curYoukai && this.soloMode === 'pair') {
        this.youmuAimAngle = -Math.PI / 2;
      }
    }
    if (this.familiarYoukaiDelay > 0) {
      this.familiarYoukaiDelay--;
      if (this.familiarYoukaiDelay === 0) {
        this.familiarYoukaiEffective = curYoukai;
      }
    } else {
      this.familiarYoukaiEffective = curYoukai;
    }

    // Handle Deathbomb / Last Spell window!
    if (this.deathbombTimer > 0) {
      // Authentic TH08: deathbomb window drains 15 Time Orbs every frame!
      gauge.onDeathbombTick();
      if (!bombBlocked && input.justPressed('bomb') && this.bombs >= 1) {
        // Authentic TH08: Deathbomb triggers Last Spell (partner in Pair mode, self in Solo mode; 2 bombs or 1 if only 1 left)!
        this.activateBomb(true, audio, bullets, gauge, true);
        return;
      }
      this.deathbombTimer--;
      if (this.deathbombTimer === 0) {
        // Confirmed miss!
        const hadBombs = this.bombs > 0;
        this.lives--;
        // Authentic TH08: Miss resets bombs to 3 (Scarlet drops 1 extra bomb if dying with bombs -> 2 if carrying? No, TH08 drops bomb item / resets to 3!)
        this.bombs = 3;
        this.power = Math.max(0, this.power - 16);
        gauge.onMiss();
        bullets.cancelBullets(false, this.x, this.y, 175, 'star', true);
        // Authentic TH08: Miss drops 1 Big Power + 5 Small Power (and Scarlet drops 1 extra Bomb item if dying with bombs!)
        bullets.spawnItem('big_power', this.x, this.y - 40);
        for (let k = 0; k < 5; k++) {
          bullets.spawnItem('power', this.x + (k - 2) * 18, this.y - 30);
        }
        if (this.team.id === 2 && hadBombs) {
          bullets.spawnItem('bomb', this.x, this.y - 54);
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

    if (this.isFocused !== this.wasFocused && this.soloMode === 'pair') {
      this.swapAnimTimer = 14;
      audio.playSfx(this.isFocused ? 'se_opshow' : 'se_ophide', 0.45, 80);
    }

    // Movement (Keyboard/Gamepad + 1:1 Mobile Touch Drag + Bomb speed modifiers!)
    let dx = 0;
    let dy = 0;
    if (input.isDown('left')) dx -= 1;
    if (input.isDown('right')) dx += 1;
    if (input.isDown('up')) dy -= 1;
    if (input.isDown('down')) dy += 1;

    // Authentic TH08 bomb movement modifiers: Marisa slowed during Master Spark, Remilia accelerated during Scarlet Meister
    let bombSpeedMul = 1.0;
    if (this.bomb.active) {
      if (this.bomb.teamId === 1 && !this.bomb.isYoukai) bombSpeedMul = 0.42;
      else if (this.bomb.teamId === 2 && this.bomb.isYoukai) bombSpeedMul = 1.35;
    }

    const touch = input.consumeTouchDelta();
    if (Math.abs(touch.dx) > 0.05 || Math.abs(touch.dy) > 0.05) {
      const mul = (this.isFocused ? 0.56 : 1.0) * bombSpeedMul;
      this.x = Math.max(12, Math.min(FIELD_W - 12, this.x + touch.dx * mul));
      this.y = Math.max(18, Math.min(FIELD_H - 16, this.y + touch.dy * mul));
      dx = touch.dx < -0.6 ? -1 : touch.dx > 0.6 ? 1 : dx;
      dy = touch.dy < -0.6 ? -1 : touch.dy > 0.6 ? 1 : dy;
    }
    this.moveDir = dx;

    if ((dx !== 0 || dy !== 0) && Math.abs(touch.dx) <= 0.05 && Math.abs(touch.dy) <= 0.05) {
      const len = Math.hypot(dx, dy);
      const activeSht = this.getActiveSht();
      const baseSpd = this.isFocused
        ? (activeSht?.focusSpeed ?? this.team.youkaiSpeed)
        : (activeSht?.moveSpeed ?? this.team.humanSpeed);
      const spd = baseSpd * bombSpeedMul;
      this.x += (dx / len) * spd;
      this.y += (dy / len) * spd;
      this.x = Math.max(12, Math.min(FIELD_W - 12, this.x));
      this.y = Math.max(18, Math.min(FIELD_H - 16, this.y));
    }

    // Authentic TH08 Youmu half-phantom aiming:
    // Unfocused movement swings half-phantom opposite movement; holding Focus (Solo Youmu) LOCKS current angle!
    if (this.team.id === 3 && !this.isYoukaiActive && !this.isFocused && (dx !== 0 || dy !== 0)) {
      const targetAim = Math.atan2(-dy, -dx);
      let diff = targetAim - this.youmuAimAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.youmuAimAngle += diff * 0.16;
    }

    this.updateOptions(dx, dy, enemies);

    // Bomb trigger
    if (!dialogueActive && input.justPressed('bomb')) {
      if (bombBlocked) {
        audio.playSfx('se_invalid', 0.6, 80);
      } else if (this.bombs > 0 && !this.bomb.active) {
        this.activateBomb(false, audio, bullets, gauge, false);
      }
    }

    // Active bomb update
    if (this.bomb.active) {
      this.bomb.timer++;
      if (this.bomb.timer % 5 === 0) {
        bullets.cancelBullets(true, undefined, undefined, undefined, 'star', false);
      }
      if (this.bomb.timer >= this.bomb.maxTimer) {
        this.bomb.active = false;
      }
    }

    // Shooting (Alice stops normal shooting during her doll-laser bomb; Remilia fires enhanced cross shots during hers!)
    const aliceBombSilencesShot = this.bomb.active && this.bomb.teamId === 1 && this.bomb.isYoukai;
    const shooting = (input.isDown('shot') || input.autoShotEnabled) && !aliceBombSilencesShot;
    this.isShooting = !dialogueActive && shooting;
    if (this.isShooting) {
      this.fireFromSht(audio, gauge);
      this.shotTick++;
    } else {
      this.shotTick = 0;
      if (!dialogueActive) {
        gauge.onCeasefireTick();
      }
    }

    this.updateShots(enemies);
  }

  private updateOptions(dx: number, dy: number, enemies: TargetableEnemy[]): void {
    const count = Math.max(1, this.activeOptionCount);
    const youkai = this.isYoukaiActive;

    // Authentic TH08 Yukari (Ran shikigami): locks onto an enemy within range and stays locked until it dies!
    let ranTarget: TargetableEnemy | null = null;
    if (this.team.id === 0 && youkai) {
      if (this.ranLockedUid >= 0) {
        for (const e of enemies) {
          if (e.uid === this.ranLockedUid && e.active && !e.isFamiliar && (e.flags & 0x0d) === 0) {
            ranTarget = e;
            break;
          }
        }
      }
      if (!ranTarget) {
        this.ranLockedUid = -1;
        let bestD2 = 260 * 260;
        for (const e of enemies) {
          if (!e.active || e.isFamiliar || (e.flags & 0x0d) !== 0) continue;
          const d2 = (e.x - this.x) ** 2 + (e.y - this.y) ** 2;
          if (d2 < bestD2) {
            bestD2 = d2;
            ranTarget = e;
          }
        }
        if (ranTarget) this.ranLockedUid = ranTarget.uid;
      }
    } else {
      this.ranLockedUid = -1;
    }

    for (let i = 0; i < 4; i++) {
      const o = this.options[i];
      if (i >= count) {
        o.x = this.x;
        o.y = this.y;
        o.fixed = false;
        continue;
      }

      // Authentic TH08 Remilia: Bat familiars stay FIXED in place while focused!
      if (this.team.id === 2 && youkai && this.isFocused) {
        o.fixed = true;
        continue;
      }
      o.fixed = false;

      let tx = this.x;
      let ty = this.y;
      if (this.team.id === 0 && youkai && ranTarget && i === 0) {
        tx = ranTarget.x;
        ty = Math.min(FIELD_H - 32, ranTarget.y + 38);
      } else if (this.team.id === 3 && !youkai) {
        const dist = 28 + i * 10;
        tx = this.x - Math.cos(this.youmuAimAngle) * dist * 0.45 - dx * 12;
        ty = this.y - Math.sin(this.youmuAimAngle) * dist * 0.45 - dy * 12;
      } else if (this.isFocused) {
        const spread = count === 1 ? 0 : (i - (count - 1) / 2) * 16;
        tx = this.x + spread;
        ty = this.y - 24 - (i === 1 || i === 2 ? 4 : 0);
      } else {
        const spread = count === 1 ? 0 : (i - (count - 1) / 2) * 28;
        tx = this.x + spread;
        ty = this.y + (Math.abs(spread) > 25 ? 8 : -6);
      }
      o.x += (tx - o.x) * 0.24;
      o.y += (ty - o.y) * 0.24;
    }
  }

  private selectShtTier(sht: ShtCharData): ShtPowerTier {
    // Remilia special bomb tier (tier[6]) fires piercing cross shots during Scarlet Meister!
    if (this.team.id === 2 && this.isYoukaiActive && this.bomb.active && sht.tiers.length > 6) {
      return sht.tiers[6];
    }
    for (const tier of sht.tiers) {
      if (this.power < tier.maxPower) {
        return tier;
      }
    }
    return sht.tiers[Math.min(5, sht.tiers.length - 1)];
  }

  private fireFromSht(audio: AudioEngine, gauge: GaugeSystem): void {
    const sht = this.getActiveSht();
    if (!sht || sht.tiers.length === 0) return;

    const tier = this.selectShtTier(sht);
    const youkai = this.isYoukaiActive;
    const optCount = Math.max(1, this.activeOptionCount);
    let firedAny = false;
    let gaugeDeltaSum = 0;

    for (let idx = 0; idx < tier.shots.length; idx++) {
      const sp = tier.shots[idx];
      if (this.shotTick < sp.sd) continue;
      if ((this.shotTick - sp.sd) % sp.fr !== 0) continue;

      firedAny = true;
      gaugeDeltaSum += sp.gs;

      // Authentic TH08 Alice (opt=1, st=5): single concentrated laser whose width & tick density scale with power!
      if (this.team.id === 1 && youkai && sp.opt === 1 && sp.st === 5) {
        const laserW = 8 + optCount * 4;
        this.spawnFromSpec(sp, this.x + sp.ox, this.y - 28, sp.ang, youkai, true, laserW);
        continue;
      }

      let sx = this.x + sp.ox;
      let sy = this.y + sp.oy - 10;
      let ang = sp.ang;

      if (sp.opt > 0) {
        if (this.team.id === 3 && !youkai && sp.opt === 3) {
          const o = this.options[0];
          sx = o.x + sp.ox;
          sy = o.y + sp.oy;
          ang = this.youmuAimAngle + sp.ang;
        } else {
          const slot = (sp.opt - 1) % optCount;
          const o = this.options[slot];
          sx = o.x + sp.ox;
          sy = o.y + sp.oy - 6;
        }
      }

      this.spawnFromSpec(sp, sx, sy, ang, youkai, false, 0);
    }

    if (firedAny) {
      if (this.shotTick - this.lastShotSfxTick >= 4) {
        audio.playSfx('se_plst00', 0.24, 50);
        this.lastShotSfxTick = this.shotTick;
      }
      if (gaugeDeltaSum !== 0) {
        // Authentic TH08 .sht gauge shift per shot (out of maxGauge=8000 -> -100%..+100%)
        gauge.shiftByRaw(gaugeDeltaSum * 0.5, sht.maxGauge || 8000);
      } else {
        gauge.shiftToward(youkai, 0.16);
      }
    }
  }

  private spawnFromSpec(
    sp: ShtShotSpec,
    x: number,
    y: number,
    ang: number,
    youkai: boolean,
    isAliceLaser: boolean,
    aliceLaserW: number,
  ): void {
    const isHoming = sp.st === 1;
    const isMarisaMissile = sp.st === 3;
    const initSpd = isMarisaMissile ? 2.2 : Math.max(4, Math.abs(sp.spd));
    const color = this.getShotColor(youkai, sp.st);
    const spriteInfo = this.getShotSprite(youkai, sp.st);

    this.spawnShot({
      x,
      y,
      vx: Math.cos(ang) * initSpd,
      vy: Math.sin(ang) * initSpd,
      accel: isMarisaMissile ? 0.55 : 0,
      maxSpeed: isMarisaMissile ? 18 : Math.max(12, Math.abs(sp.spd)),
      angle: ang,
      damage: sp.dmg,
      radius: isAliceLaser ? aliceLaserW * 0.65 : Math.max(6, Math.min(18, (sp.hw + sp.hh) * 0.24)),
      homing: isHoming,
      piercing: isAliceLaser || (this.team.id === 2 && youkai && this.bomb.active),
      isLaser: isAliceLaser,
      splashRadius: isMarisaMissile ? 52 : 0,
      color,
      width: isAliceLaser ? aliceLaserW : Math.max(6, Math.min(18, sp.hw * 0.55)),
      height: isAliceLaser ? 64 : Math.max(14, Math.min(34, sp.hh * 0.55)),
      isYoukaiShot: youkai,
      maxAge: isAliceLaser ? 28 + this.activeOptionCount * 5 : 72,
      spriteAnm: spriteInfo?.anm,
      spriteId: spriteInfo?.id,
    });
  }

  private getShotColor(youkai: boolean, st: number): string {
    switch (this.team.id) {
      case 0:
        return youkai ? (st === 1 ? '#c084fc' : '#d8b4fe') : st === 1 ? '#f472b6' : '#ff5566';
      case 1:
        return youkai ? (st === 5 ? '#38bdf8' : '#60a5fa') : st === 3 ? '#fb923c' : '#fde047';
      case 2:
        return youkai ? '#fb7185' : '#bae6fd';
      case 3:
      default:
        return youkai ? '#f9a8d4' : '#6ee7b7';
    }
  }

  private getShotSprite(youkai: boolean, st: number): { anm: string; id: number } | undefined {
    if (this.team.id === 0) {
      if (!youkai) return { anm: 'player00', id: st === 1 ? 33 : 31 };
      return { anm: 'player00', id: st === 1 ? 36 : 35 };
    }
    return undefined;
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
        s.accel = partial.accel ?? 0;
        s.maxSpeed = partial.maxSpeed ?? 24;
        s.angle = partial.angle ?? -Math.PI / 2;
        s.damage = partial.damage ?? 12;
        s.radius = partial.radius ?? 9;
        s.homing = partial.homing ?? false;
        s.piercing = partial.piercing ?? false;
        s.isLaser = partial.isLaser ?? false;
        s.splashRadius = partial.splashRadius ?? 0;
        s.color = partial.color ?? '#ff8888';
        s.width = partial.width ?? 10;
        s.height = partial.height ?? 22;
        s.isYoukaiShot = partial.isYoukaiShot ?? this.isYoukaiActive;
        s.age = 0;
        s.maxAge = partial.maxAge ?? 65;
        s.spriteAnm = partial.spriteAnm;
        s.spriteId = partial.spriteId;
        return;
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

      if (s.accel > 0) {
        const curSpd = Math.hypot(s.vx, s.vy);
        const nextSpd = Math.min(s.maxSpeed, curSpd + s.accel);
        s.vx = Math.cos(s.angle) * nextSpd;
        s.vy = Math.sin(s.angle) * nextSpd;
      }

      if (s.homing && enemies.length > 0) {
        let best: TargetableEnemy | null = null;
        let bestD2 = 380 * 380;
        for (const e of enemies) {
          if (!e.active || (e.flags & 0x0d) !== 0) continue;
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
          const nextAng = cur + Math.max(-0.22, Math.min(0.22, diff));
          const spd = Math.hypot(s.vx, s.vy);
          s.angle = nextAng;
          s.vx = Math.cos(nextAng) * spd;
          s.vy = Math.sin(nextAng) * spd;
        }
      }

      s.x += s.vx;
      s.y += s.vy;
      if (s.x < -36 || s.x > FIELD_W + 36 || s.y < -48 || s.y > FIELD_H + 36) {
        s.active = false;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer, showHitboxAlways: boolean): void {
    const youkai = this.isYoukaiActive;

    if (this.bomb.active) {
      this.renderBombEffect(ctx, sprites);
    }

    for (let i = 0; i < MAX_PLAYER_SHOTS; i++) {
      const s = this.shots[i];
      if (!s.active) continue;
      if (s.spriteAnm && s.spriteId !== undefined) {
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
        ctx.globalAlpha = s.isLaser ? 0.85 : 0.78;
        ctx.fillStyle = s.color;
        ctx.fillRect(-s.width / 2, -s.height / 2, s.width, s.height);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-s.width * 0.24, -s.height * 0.38, s.width * 0.48, s.height * 0.76);
        ctx.restore();
      }
    }

    if (this.respawnTimer > 0 && Math.floor(this.respawnTimer / 3) % 2 === 0) return;

    const optCount = this.activeOptionCount;
    for (let i = 0; i < optCount; i++) {
      const o = this.options[i];
      ctx.save();
      ctx.translate(o.x, o.y);
      ctx.rotate(this.animFrame * 0.12 * (i % 2 === 0 ? 1 : -1));
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = youkai ? this.team.youkaiColor : this.team.accentColor;
      ctx.globalAlpha = o.fixed ? 0.9 : 0.7;
      ctx.beginPath();
      ctx.arc(0, 0, o.fixed ? 9.5 : 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-5, -5, 10, 10);
      ctx.restore();
    }

    const blink = this.invulnTimer > 0 && Math.floor(this.invulnTimer / 3) % 2 === 0;
    const baseCycle = Math.floor(this.animFrame / 6) % 4;
    let spriteId = baseCycle;
    let flipX = false;

    if (this.team.id === 0 || this.team.id === 1) {
      if (this.moveDir === 0) {
        spriteId = youkai ? 11 + baseCycle : baseCycle;
      } else {
        spriteId = (youkai ? 17 : 6) + (Math.floor(this.animFrame / 5) % 4);
        flipX = this.moveDir > 0;
      }
    } else if (this.team.id === 2) {
      if (this.moveDir === 0) {
        spriteId = youkai ? 11 + baseCycle : baseCycle;
      } else {
        spriteId = youkai ? 15 + (Math.floor(this.animFrame / 5) % 4) : 6 + (Math.floor(this.animFrame / 5) % 4);
        flipX = this.moveDir > 0;
      }
    } else {
      if (this.moveDir === 0) {
        spriteId = youkai ? 8 + baseCycle : baseCycle;
      } else {
        spriteId = (youkai ? 12 : 4) + baseCycle;
        flipX = this.moveDir > 0;
      }
    }

    sprites.drawSprite(ctx, this.team.anmKey, spriteId, this.x, this.y, {
      alpha: blink ? 0.45 : 1,
      scaleX: flipX ? -1 : 1,
    });

    if (this.swapAnimTimer > 0) {
      const p = 1 - this.swapAnimTimer / 14;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = youkai ? this.team.youkaiColor : this.team.accentColor;
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(this.x, this.y, 12 + p * 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (this.isFocused || showHitboxAlways) {
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.rotate(this.animFrame * 0.06);
      ctx.strokeStyle = youkai ? '#f0abfc' : '#fda4af';
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(0, 0, this.hitboxHalfSize + 1.2, 0, Math.PI * 2);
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

    ctx.globalCompositeOperation = 'lighter';
    if (b.teamId === 1 && !b.isYoukai) {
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
