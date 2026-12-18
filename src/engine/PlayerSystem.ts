import type { AudioEngine } from '../assets/AudioEngine';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import {
  FIELD_CX,
  FIELD_H,
  FIELD_W,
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
  swapAnimTimer = 0;
  moveDir = 0; // -1 left, 0 neutral, 1 right
  animFrame = 0;

  invulnTimer = 0;
  respawnTimer = 0;
  deathbombTimer = 0; // TH08 Last Spell / Deathbomb window!
  private shotTick = 0;
  private lastShotSfxTick = -10;
  private youmuAimAngle = -Math.PI / 2;

  // Familiar / Option positions (Ran lock-on, Alice dolls, Remilia fixed bats, Youmu trailing half-phantom, Yuyuko spirits)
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

  // True when currently acting as Youkai character (Focus in pair mode, or always in solo youkai mode)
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

  get hitboxRadius(): number {
    // Reimu/Yukari Border Team has slightly smaller authentic hitbox (2.0 vs 3.0)
    return this.team.id === 0 ? 2.0 : (this.getActiveSht()?.hitbox ?? this.team.hitboxRadius);
  }

  get grazeRadius(): number {
    return this.getActiveSht()?.grazeRadius ?? this.team.grazeRadius;
  }

  // Authentic TH08 Marisa Human can auto-collect above PoC even when unfocused & below Full Power!
  get isMarisaHuman(): boolean {
    return this.team.id === 1 && !this.isYoukaiActive;
  }

  // Authentic TH08 Sakuya Human gets a wider item pickup magnet!
  get extraItemPullRadius(): number {
    return this.team.id === 2 && !this.isYoukaiActive ? 42 : 0;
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
    this.invulnTimer = 120;
    this.respawnTimer = 0;
    this.deathbombTimer = 0;
    this.shotTick = 0;
    this.youmuAimAngle = -Math.PI / 2;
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

  triggerHit(audio: AudioEngine, bullets: BulletSystem): void {
    if (this.invulnTimer > 0 || this.respawnTimer > 0 || this.deathbombTimer > 0) return;
    // Exact original TH08 deathbomb window from .sht (18f Border, 10f Magic/Scarlet, 12f Ghost)
    const shtDb = this.getActiveSht()?.deathbomb ?? this.team.deathbombFrames;
    this.deathbombTimer = shtDb;
    audio.playSfx('se_pldead00', 0.9, 100);
    bullets.spawnBurst(this.x, this.y, '#ffffff', 16, true);
  }

  activateBomb(isLastSpell: boolean, audio: AudioEngine, bullets: BulletSystem, gauge: GaugeSystem): boolean {
    if (this.bomb.active) return false;
    const cost = isLastSpell ? 2 : 1;
    if (this.bombs < cost) return false;

    const youkai = this.isYoukaiActive;
    this.bombs -= cost;
    this.deathbombTimer = 0;
    this.invulnTimer = isLastSpell ? 240 : 185;
    this.bomb.active = true;
    this.bomb.isLastSpell = isLastSpell;
    this.bomb.isYoukai = youkai;
    this.bomb.teamId = this.team.id;
    this.bomb.spellName = isLastSpell
      ? youkai
        ? this.team.lastSpellYoukai
        : this.team.lastSpellHuman
      : youkai
        ? this.team.youkaiBombName
        : this.team.humanBombName;
    this.bomb.faceAnm = youkai ? this.team.youkaiFaceAnm : this.team.humanFaceAnm;
    this.bomb.timer = 0;
    this.bomb.maxTimer = isLastSpell ? 210 : 165;
    this.bomb.x = this.x;
    this.bomb.y = this.y;

    // Authentic TH08: bombing shifts phantom gauge 30% toward the active character's side!
    gauge.onBomb(youkai);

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
    bombBlocked: boolean,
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
      if (!bombBlocked && input.justPressed('bomb')) {
        // Authentic TH08: Pair mode triggers 2-bomb Last Spell (fallback 1-bomb if only 1 left);
        // Solo mode always triggers 1-bomb normal deathbomb!
        if (this.soloMode === 'pair' && this.bombs >= 2) {
          this.activateBomb(true, audio, bullets, gauge);
          return;
        } else if (this.bombs >= 1) {
          this.activateBomb(false, audio, bullets, gauge);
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

    // Focus / Youkai swap audio + ring (only play partner-swap sound in Pair mode!)
    if (this.isFocused !== this.wasFocused && this.soloMode === 'pair') {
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
      const mul = this.isFocused ? 0.56 : 1.0;
      this.x = Math.max(12, Math.min(FIELD_W - 12, this.x + touch.dx * mul));
      this.y = Math.max(18, Math.min(FIELD_H - 16, this.y + touch.dy * mul));
      dx = touch.dx < -0.6 ? -1 : touch.dx > 0.6 ? 1 : dx;
      dy = touch.dy < -0.6 ? -1 : touch.dy > 0.6 ? 1 : dy;
    }
    this.moveDir = dx;

    if ((dx !== 0 || dy !== 0) && Math.abs(touch.dx) <= 0.05 && Math.abs(touch.dy) <= 0.05) {
      const len = Math.hypot(dx, dy);
      const activeSht = this.getActiveSht();
      const spd = this.isFocused
        ? (activeSht?.focusSpeed ?? this.team.youkaiSpeed)
        : (activeSht?.moveSpeed ?? this.team.humanSpeed);
      this.x += (dx / len) * spd;
      this.y += (dy / len) * spd;
      this.x = Math.max(12, Math.min(FIELD_W - 12, this.x));
      this.y = Math.max(18, Math.min(FIELD_H - 16, this.y));
    }

    // Track Youmu half-phantom aim vector (trails opposite to movement when moving!)
    if (this.team.id === 3 && !this.isYoukaiActive && (dx !== 0 || dy !== 0)) {
      const targetAim = Math.atan2(-dy, -dx);
      let diff = targetAim - this.youmuAimAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.youmuAimAngle += diff * 0.16;
    } else if (this.team.id === 3 && !this.isYoukaiActive && this.isFocused) {
      // Focusing as Solo Youmu locks half-phantom forward (-PI/2)
      let diff = -Math.PI / 2 - this.youmuAimAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.youmuAimAngle += diff * 0.22;
    }

    // Update familiar / option positions
    this.updateOptions(dx, dy, enemies);

    // Bomb trigger (blocked during Boss Last Spell / Last Word!)
    if (!dialogueActive && input.justPressed('bomb')) {
      if (bombBlocked) {
        audio.playSfx('se_invalid', 0.6, 80);
      } else if (this.bombs > 0 && !this.bomb.active) {
        this.activateBomb(false, audio, bullets, gauge);
      }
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

    // Shooting directly driven by authentic original .sht tables!
    const shooting = input.isDown('shot') || input.autoShotEnabled;
    if (!dialogueActive && shooting) {
      this.fireFromSht(audio, gauge);
      this.shotTick++;
    } else {
      this.shotTick = 0;
    }

    this.updateShots(enemies);
  }

  private updateOptions(dx: number, dy: number, enemies: TargetableEnemy[]): void {
    const count = Math.max(1, this.activeOptionCount);
    const youkai = this.isYoukaiActive;

    // Yukari (team 0 youkai): Ran shikigami locks directly onto nearest enemy/boss!
    let ranTarget: TargetableEnemy | null = null;
    if (this.team.id === 0 && youkai) {
      let bestD2 = Infinity;
      for (const e of enemies) {
        if (!e.active || e.isFamiliar || (e.flags & 0x0d) !== 0) continue;
        const d2 = (e.x - this.x) ** 2 + (e.y - this.y) ** 2;
        if (d2 < bestD2) {
          bestD2 = d2;
          ranTarget = e;
        }
      }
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
        // Ran locks onto the boss/enemy slightly below it
        tx = ranTarget.x;
        ty = Math.min(FIELD_H - 32, ranTarget.y + 38);
      } else if (this.team.id === 3 && !youkai) {
        // Youmu half-phantom trails opposite movement direction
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

      // Alice Shanghai Dolls (opt=1, st=5) fire from ALL active dolls (1..4) simultaneously!
      if (this.team.id === 1 && youkai && sp.opt === 1 && sp.st === 5) {
        const dollCount = Math.max(1, this.activeOptionCount);
        for (let d = 0; d < dollCount; d++) {
          const o = this.options[d];
          this.spawnFromSpec(sp, o.x + sp.ox, o.y + sp.oy - 10, sp.ang, youkai, true);
        }
        continue;
      }

      // Standard player body (opt=0) or specific familiar slot (opt=1..4)
      let sx = this.x + sp.ox;
      let sy = this.y + sp.oy - 10;
      let ang = sp.ang;

      if (sp.opt > 0) {
        if (this.team.id === 3 && !youkai && sp.opt === 3) {
          // Youmu half-phantom fires relative to its trailing aim angle!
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

      this.spawnFromSpec(sp, sx, sy, ang, youkai, false);
    }

    if (firedAny) {
      if (this.shotTick - this.lastShotSfxTick >= 4) {
        audio.playSfx('se_plst00', 0.24, 50);
        this.lastShotSfxTick = this.shotTick;
      }
      if (gaugeDeltaSum !== 0) {
        // Apply authentic TH08 .sht phantom gauge shift (scaled smoothly to match 60fps per-shot rate)
        gauge.shiftByRaw(gaugeDeltaSum * 0.28, sht.maxGauge || 8000);
      } else {
        // Remilia / Yuyuko have gs=0 on some shots; gentle drift toward Youkai side
        gauge.shiftToward(youkai, 0.14);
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
      damage: isAliceLaser ? Math.round(sp.dmg * 1.35) : sp.dmg,
      radius: Math.max(6, Math.min(18, (sp.hw + sp.hh) * 0.24)),
      homing: isHoming,
      piercing: isAliceLaser,
      isLaser: isAliceLaser,
      color,
      width: isAliceLaser ? 8 : Math.max(6, Math.min(18, sp.hw * 0.55)),
      height: isAliceLaser ? 44 : Math.max(14, Math.min(34, sp.hh * 0.55)),
      isYoukaiShot: youkai,
      maxAge: isAliceLaser ? 36 : 72,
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
          // Authentic TH08 rule: Youkai shots pass right through familiars!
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

    // 1. Active Bomb visual effect
    if (this.bomb.active) {
      this.renderBombEffect(ctx, sprites);
    }

    // 2. Player shots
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

    // 3. Familiar / Option orbs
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

    // 4. Character sprite from original player00..03.anm!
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

    // Swap ring flash (Pair mode)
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

    // 5. Focused Hitbox crystal (original TH08 glowing rotating hitbox!)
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
      ctx.arc(0, 0, this.hitboxRadius + 1.2, 0, Math.PI * 2);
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
