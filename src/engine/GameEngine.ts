import type { AssetManager } from '../assets/AssetManager';
import type { AudioEngine } from '../assets/AudioEngine';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import {
  FIELD_CX,
  FIELD_H,
  FIELD_W,
  FIELD_X,
  FIELD_Y,
  LAST_WORD_OVERRIDES,
  POC_Y,
  STAGES,
  TEAMS,
  type Difficulty,
  type GameOptions,
  type PlayMode,
  type SaveData,
  type SoloMode,
  type SpellCardMeta,
  type StageConfig,
  type StageKey,
  type TeamId,
} from '../types';
import { BulletSystem } from './BulletSystem';
import { EclVM, type ActiveSpellInfo, type EclEnemy } from './EclVM';
import { GaugeSystem } from './GaugeSystem';
import type { InputManager } from './InputManager';
import { MsgSystem } from './MsgSystem';
import { PlayerSystem } from './PlayerSystem';
import { StdRenderer } from './StdRenderer';

export type GameplaySubState =
  | 'playing'
  | 'paused'
  | 'stage_clear'
  | 'route_choice'
  | 'game_over'
  | 'run_complete';

export interface StageClearSummary {
  stageTitle: string;
  clearBonus: number;
  pointValue: number;
  timeOrbs: number;
  timeQuota: number;
  quotaMet: boolean;
  nightClock: string;
  totalAdded: number;
}

export class GameEngine {
  player = new PlayerSystem();
  bullets = new BulletSystem();
  gauge = new GaugeSystem();
  ecl = new EclVM();
  std = new StdRenderer();
  msg = new MsgSystem();

  mode: PlayMode = 'story';
  diff: Difficulty = 1;
  teamId: TeamId = 0;
  soloMode: SoloMode = 'pair';
  stage: StageConfig = STAGES[0];
  subState: GameplaySubState = 'playing';

  stageBannerTimer = 0;
  spellBannerToast: { text: string; bonus: number; timer: number; captured: boolean } | null = null;
  clearSummary: StageClearSummary | null = null;
  clearTimer = 0;
  pauseCursor = 0;
  routeCursor = 0; // 0 = Final A (Eirin), 1 = Final B (Kaguya)
  gameOverCursor = 0;
  dawnGameOver = false;
  continuesUsed = 0;
  spellsCapturedRun = 0;
  extendIndex = 0;
  // Authentic TH08 1UP Extend thresholds by Point Items!
  private readonly storyExtendPoints = [100, 250, 500, 800, 1100];
  private readonly extraExtendPoints = [200, 666];

  spellPracticeTarget: SpellCardMeta | null = null;
  private stageLoading = false;
  private mystiaBlindTarget = 0;
  private mystiaBlindAlpha = 0;

  constructor(
    private assets: AssetManager,
    private audio: AudioEngine,
    private sprites: SpriteRenderer,
    private save: SaveData,
    private onSave: () => void,
    private onReturnTitle: () => void,
    private onGoEnding: (route: '6a' | '6b' | 'ex') => void,
  ) {}

  async startRun(
    mode: PlayMode,
    diff: Difficulty,
    teamId: TeamId,
    startStageKey: StageKey = '1',
    spellMeta?: SpellCardMeta,
    soloMode: SoloMode = 'pair',
  ): Promise<void> {
    this.mode = mode;
    this.diff = mode === 'extra' ? 4 : diff;
    this.teamId = teamId;
    this.soloMode = soloMode;
    this.continuesUsed = 0;
    this.spellsCapturedRun = 0;
    this.extendIndex = 0;
    this.dawnGameOver = false;
    this.spellPracticeTarget = spellMeta ?? null;
    this.subState = 'playing';
    this.clearSummary = null;
    this.spellBannerToast = null;

    const opts: GameOptions = this.save.options;
    const lives = mode === 'spell' ? 1 : mode === 'extra' ? 3 : opts.startingLives;
    const bombs = mode === 'spell' ? 0 : opts.startingBombs;
    const fullPower = mode === 'practice' || mode === 'spell' || startStageKey !== '1';

    this.player.setShtData(this.assets.shtData);
    this.player.reset(teamId, lives, bombs, fullPower, soloMode);
    this.gauge.resetRun(soloMode, teamId);

    const stg = STAGES.find((s) => s.key === startStageKey) ?? STAGES[0];
    await this.loadStage(stg, spellMeta);
  }

  private async loadStage(stg: StageConfig, spellMeta?: SpellCardMeta): Promise<void> {
    this.stageLoading = true;
    const lwOverride = spellMeta ? LAST_WORD_OVERRIDES[spellMeta.ecl] : undefined;
    const effectiveStage: StageConfig = lwOverride
      ? {
          ...stg,
          bossNameJa: lwOverride.bossName,
          bossNameEn: lwOverride.bossName,
          enmAnm: lwOverride.enmAnm,
          bossSpriteBase: lwOverride.bossSpriteBase,
          bossFaceAnm: lwOverride.bossFaceAnm,
          bossBgm: lwOverride.bgm,
        }
      : stg;
    this.stage = effectiveStage;
    this.bullets.clearAll();
    this.player.resetPositionForStage();
    this.msg.active = false;
    this.subState = 'playing';
    this.stageBannerTimer = spellMeta ? 0 : 210;
    this.mystiaBlindTarget = 0;
    this.mystiaBlindAlpha = 0;

    // Preload stage-specific ANM sheets & ECL/STD files
    const eclName = spellMeta ? spellMeta.ecl : effectiveStage.eclFile;
    const [eclData, stdData] = await Promise.all([
      this.assets.loadEcl(eclName),
      this.assets.loadStd(effectiveStage.stdFile),
      this.assets.preloadAnm(effectiveStage.bgAnm),
      this.assets.preloadAnm(effectiveStage.enmAnm),
      this.assets.preloadAnm(effectiveStage.bossFaceAnm),
      this.assets.preloadAnm('face_cdbg'),
    ]);

    const isLastWord = !!(spellMeta && spellMeta.type >= 205);
    // In Spell Practice mode, ensure diff matches the Spell Card's allowed difficulty mask!
    if (spellMeta) {
      if (spellMeta.diff !== undefined && !isLastWord) {
        const mask = spellMeta.diffMask ?? 0x0f;
        const curBit = this.diff === 4 ? 16 : 1 << this.diff;
        if ((mask & curBit) === 0) {
          this.diff = spellMeta.diff;
        }
      } else if (isLastWord && spellMeta.diffMask === 16) {
        this.diff = 4;
      }
    }

    this.std.setStage(effectiveStage, stdData);
    this.gauge.startStage(effectiveStage.timeQuota[this.diff] ?? 200);
    this.ecl.loadStage(eclData, spellMeta ? spellMeta.sub : undefined, isLastWord, spellMeta?.hp);
    void this.audio.playBgm(
      spellMeta ? (isLastWord ? 'th08_17' : effectiveStage.bossBgm) : effectiveStage.stageBgm,
      true,
    );
    this.stageLoading = false;
  }

  update(input: InputManager): void {
    if (this.stageLoading) return;

    if (this.subState === 'paused') {
      this.updatePause(input);
      return;
    }
    if (this.subState === 'stage_clear') {
      this.updateStageClear(input);
      return;
    }
    if (this.subState === 'route_choice') {
      this.updateRouteChoice(input);
      return;
    }
    if (this.subState === 'game_over') {
      this.updateGameOver(input);
      return;
    }

    if (input.justPressed('pause')) {
      this.subState = 'paused';
      this.pauseCursor = 0;
      this.audio.playSfx('se_pause', 0.85, 50);
      return;
    }

    if (this.stageBannerTimer > 0) this.stageBannerTimer--;
    this.mystiaBlindAlpha += (this.mystiaBlindTarget - this.mystiaBlindAlpha) * 0.05;
    if (this.spellBannerToast) {
      this.spellBannerToast.timer--;
      if (this.spellBannerToast.timer <= 0) this.spellBannerToast = null;
    }

    // 1. Update dialogue if active
    if (this.msg.active) {
      this.msg.update(input, this.audio);
    }

    // 2. Update 3D background
    this.std.update(this.ecl.spell.active);

    // 3. Update Player (Bomb blocked during authentic Boss Last Spell / Last Word!)
    const wasBombing = this.player.bomb.active;
    const bombBlocked = this.ecl.isLastSpellActive || this.mode === 'spell';
    this.player.update(
      input,
      this.audio,
      this.bullets,
      this.gauge,
      this.ecl.enemies,
      this.msg.active,
      bombBlocked,
      () => this.onPlayerDeath(),
    );
    if (!wasBombing && this.player.bomb.active) {
      this.ecl.markSpellFailed();
    }

    // 4. Update ECL VM (enemies, bosses, timelines, bullet spawning)
    const eclCtx = this.makeEclContext();
    this.ecl.update(eclCtx);

    // 5. Update Bullets, Lasers, Items, Particles (Authentic TH08 PoC, Magic=160, Sakuya slow fall, Time Orb ceasefire!)
    const canPocCollect =
      this.player.power >= 128 || this.player.isFocused || this.player.isMarisaHuman;
    this.bullets.update(
      this.player.x,
      this.player.y,
      this.player.isFocused,
      canPocCollect,
      this.player.pocY,
      this.player.itemFallMultiplier,
      this.player.isShooting,
      this.player.extraItemPullRadius,
    );

    // 6. Resolve Combat Collisions (completely paused during dialogue so player is 100% safe!)
    if (!this.msg.active) {
      this.resolveCollisions(eclCtx);
    }

    // 7. Update High Score
    this.updateHighScore();
  }

  private makeEclContext() {
    return {
      diff: this.diff,
      stage: this.stage,
      playerX: this.player.x,
      playerY: this.player.y,
      playerIsYoukai: this.player.isYoukaiActive,
      playerBombActive: this.player.bomb.active,
      timeQuotaMet: this.gauge.stageQuota === 0 || this.gauge.stageTimeOrbs >= this.gauge.stageQuota,
      spellsCapturedCount: this.spellsCapturedRun,
      isDialogueActive: () => this.msg.active,
      bullets: this.bullets,
      audio: this.audio,
      onStartMsg: (entryId: number) => {
        if (this.mode === 'spell') return;
        this.player.clearShots();
        this.msg.start(
          this.assets,
          this.stage,
          TEAMS[this.teamId],
          entryId,
          () => {
            void this.audio.playBgm(this.stage.bossBgm);
          },
          () => {
            this.ecl.notifyMsgSignal();
          },
        );
      },
      onTriggerBossBgm: () => {
        void this.audio.playBgm(this.stage.bossBgm);
      },
      onStageFinished: () => {
        this.beginStageClear();
      },
      onSpellDeclared: (spell: ActiveSpellInfo) => {
        const key = `${this.stage.key}:${spell.name}`;
        const rec = (this.save.spellRecords[key] ||= { seen: 0, captured: 0, bestBonus: 0 });
        rec.seen++;
        this.onSave();
      },
      onSpellEnded: (spell: ActiveSpellInfo, captured: boolean) => {
        const key = `${this.stage.key}:${spell.name}`;
        const rec = (this.save.spellRecords[key] ||= { seen: 0, captured: 0, bestBonus: 0 });
        if (captured) {
          this.spellsCapturedRun++;
          rec.captured++;
          const bonus = Math.max(10000, spell.currentBonus);
          if (bonus > rec.bestBonus) rec.bestBonus = bonus;
          this.player.score += bonus;
          // Authentic TH08: Capturing a Spell awards Time Orbs (Survival spell = 650; normal = scaled by remaining time!)
          const orbReward = spell.isTimeoutSpell
            ? 650
            : Math.max(15, Math.round((spell.timerFrames / Math.max(1, spell.maxTimerFrames)) * 180));
          this.gauge.addTimeOrb(orbReward);
          this.audio.playSfx('se_cardget', 0.95, 80);
          this.audio.playSfx('se_bonus', 0.85, 80);
          this.spellBannerToast = {
            text: '符卡收取成功！',
            bonus,
            timer: 160,
            captured: true,
          };
        } else {
          this.spellBannerToast = {
            text: '符卡收取失败…',
            bonus: 0,
            timer: 110,
            captured: false,
          };
        }
        this.onSave();
      },
      onBossDefeated: (_x: number, _y: number) => {
        this.bullets.collectAllItems();
      },
      onTimeAdd: (minutes: number) => {
        this.gauge.addNightMinutes(minutes);
        // Authentic TH08 6B Rule: reaching 05:00 AM during Imperishable Shooting skips remaining Final Spells and clears the stage!
        if (this.stage.key === '6b' && this.gauge.isDawn && !this.ecl.stageFinished) {
          this.ecl.stageFinished = true;
          this.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', true);
          this.beginStageClear();
        }
      },
      onMystiaBlindness: (active: boolean) => {
        this.mystiaBlindTarget = active ? 1 : 0;
      },
    };
  }

  private handlePlayerHit(eclCtx: ReturnType<GameEngine['makeEclContext']>): void {
    // Authentic TH08 Spell Practice / Last Word: first hit immediately fails & ends attempt (no normal Miss/respawn!)
    if (this.mode === 'spell') {
      this.audio.playSfx('se_pldead00', 0.9, 100);
      this.bullets.spawnBurst(this.player.x, this.player.y, '#f87171', 20, true);
      this.ecl.markSpellFailed();
      this.subState = 'game_over';
      this.gameOverCursor = 0;
      return;
    }
    // Authentic TH08 Boss Last Spell / Imperishable Shooting rule (op 176 playerNullify):
    // Getting hit fails & ends the Last Spell immediately WITHOUT losing a life or power!
    if (this.ecl.isLastSpellActive) {
      if (this.ecl.failLastSpellByPlayerHit(eclCtx)) {
        this.player.invulnTimer = 95;
        return;
      }
    }
    const quotaMet = this.gauge.stageQuota === 0 || this.gauge.stageTimeOrbs >= this.gauge.stageQuota;
    this.player.triggerHit(this.audio, this.bullets, this.ecl.spell.active, quotaMet);
    this.ecl.markSpellFailed();
  }

  private resolveCollisions(eclCtx: ReturnType<GameEngine['makeEclContext']>): void {
    const px = this.player.x;
    const py = this.player.y;
    const hitHalf = this.player.hitboxHalfSize;
    const grazeR = this.player.grazeRadius;
    const isYoukai = this.player.isYoukaiActive;
    const familiarYoukai = this.player.familiarYoukaiEffective;
    // Authentic TH08: Youkai Full (+80%..) grants a shot damage bonus!
    const shotDmgMul = isYoukai && this.gauge.isYoukaiMax ? 1.2 : 1.0;

    // A. Player Shots vs Enemies / Familiars
    for (let i = 0; i < this.player.shots.length; i++) {
      const s = this.player.shots[i];
      if (!s.active) continue;

      for (let j = 0; j < this.ecl.enemies.length; j++) {
        const e = this.ecl.enemies[j];
        if (!e.active) continue;
        // Authentic TH08 Rule: Youkai shots pass harmlessly through Familiars (with 8-frame switch delay)!
        if (familiarYoukai && e.isFamiliar) continue;

        const dx = Math.abs(s.x - e.x);
        const dy = Math.abs(s.y - e.y);
        if (dx < e.hitboxW * 0.65 + s.radius && dy < e.hitboxH * 0.65 + s.radius) {
          if (!s.piercing) s.active = false;
          this.audio.playSfx(e.life < e.maxLife * 0.25 ? 'se_damage01' : 'se_damage00', 0.24, 55);
          this.player.score += 100;

          // Authentic TH08 Human Full (-80% / -30% Ghost) hit Time Orb generation (Solo Human ~1.5x Pair!)
          const orbPeriod = this.soloMode === 'human' ? 5 : 8;
          if (!s.isYoukaiShot && this.gauge.isHumanMax && this.ecl.stageTick % orbPeriod === 0) {
            this.gauge.addTimeOrb(1);
            this.ecl.onTimeOrbCollected();
            this.player.score += 500;
          }

          const dmg = Math.max(1, Math.round(s.damage * shotDmgMul));
          const killed = this.ecl.damageEnemy(e, dmg, eclCtx, false);

          // Authentic TH08 Marisa Missile AoE splash explosion on hit!
          if (s.splashRadius > 0) {
            this.bullets.spawnBurst(s.x, s.y, '#fb923c', 6);
            const r2 = s.splashRadius * s.splashRadius;
            for (const oe of this.ecl.enemies) {
              if (!oe.active || oe === e) continue;
              if (familiarYoukai && oe.isFamiliar) continue;
              const sdx = oe.x - s.x;
              const sdy = oe.y - s.y;
              if (sdx * sdx + sdy * sdy <= r2) {
                this.ecl.damageEnemy(oe, Math.max(1, Math.round(dmg * 0.55)), eclCtx, false);
              }
            }
          }

          if (killed) {
            this.player.score += e.scoreValue;
            if (e.isFamiliar && !isYoukai) {
              this.gauge.onFamiliarKilledByHuman();
            }
            if (this.gauge.isHumanMax) {
              this.bullets.spawnItem('time_orb', e.x, e.y);
            } else if (this.gauge.isYoukaiMax) {
              this.gauge.addTimeOrb(e.isFamiliar ? 3 : 2);
            }
          }
          if (!s.active) break;
        }
      }
    }

    // B. Active Player Bomb AoE damage (per-character authentic behavior!)
    if (this.player.bomb.active && this.player.bomb.timer % 4 === 0) {
      const dmg = this.player.bomb.isLastSpell ? 36 : 24;
      const b = this.player.bomb;
      for (const e of this.ecl.enemies) {
        if (!e.active) continue;
        if (b.teamId === 1 && !b.isYoukai) {
          // Marisa Master Spark: vertical beam column above player
          if (Math.abs(e.x - px) < 100 && e.y < py + 20) {
            this.ecl.damageEnemy(e, dmg * 1.45, eclCtx, true);
          }
        } else if (b.teamId === 0 && b.isYoukai) {
          // Yukari Quadruple Barrier: expanding ring border around player
          const ringR = 40 + (b.timer / b.maxTimer) * 230;
          const dist = Math.hypot(e.x - px, e.y - py);
          if (Math.abs(dist - ringR) < 75 || dist < 90) {
            this.ecl.damageEnemy(e, dmg * 1.25, eclCtx, true);
          }
        } else if (b.teamId === 2 && b.isYoukai) {
          // Remilia Scarlet Meister: enhanced shooting deals the primary damage, light aura nearby
          if (Math.hypot(e.x - px, e.y - py) < 140) {
            this.ecl.damageEnemy(e, dmg * 0.6, eclCtx, true);
          }
        } else {
          this.ecl.damageEnemy(e, dmg, eclCtx, true);
        }
      }
    }

    // C. Enemy Bullets vs Player Square Hitbox (1.65 / 2.0) & Grazebox
    const canBeHit = this.player.invulnTimer === 0 && this.player.respawnTimer === 0 && this.player.deathbombTimer === 0;
    for (let i = 0; i < this.bullets.bullets.length; i++) {
      const b = this.bullets.bullets[i];
      if (!b.active || b.delay > 0 || b.intangible) continue;
      const dx = Math.abs(b.x - px);
      const dy = Math.abs(b.y - py);

      // Authentic TH08 square hitbox check!
      const hBox = hitHalf + b.radius;
      if (canBeHit && dx < hBox && dy < hBox) {
        b.active = false;
        this.handlePlayerHit(eclCtx);
        break;
      }

      if (!b.grazed && this.player.respawnTimer === 0) {
        const gr = grazeR + b.radius;
        if (dx * dx + dy * dy < gr * gr) {
          b.grazed = true;
          this.player.graze++;
          this.player.score += 500;
          this.audio.playSfx('se_graze', 0.45, 45);
          this.bullets.spawnBurst(px, py, '#e9d5ff', 3);
          if (isYoukai) {
            this.gauge.shiftToward(true, 1.4);
            if (this.gauge.isYoukaiMax) {
              // Authentic TH08: Youkai Full spell graze awards 3 Time Orbs (Pair / Solo Youmu) or 2 (Solo Youkai)!
              const orbs = this.ecl.spell.active
                ? this.soloMode === 'youkai'
                  ? 2
                  : 3
                : 1;
              this.gauge.addTimeOrb(orbs);
              this.ecl.onTimeOrbCollected();
            }
          }
        }
      }
    }

    // D. Enemy Lasers vs Player (dynamic startOffset..curLength!)
    for (let i = 0; i < this.bullets.lasers.length; i++) {
      const l = this.bullets.lasers[i];
      if (!l.active || l.age < l.startDelay + 4 || l.age > l.startDelay + l.duration) continue;
      const cos = Math.cos(l.angle);
      const sin = Math.sin(l.angle);
      const rx = px - l.x;
      const ry = py - l.y;
      const proj = rx * cos + ry * sin;
      if (proj < l.startOffset || proj > l.startOffset + l.curLength) continue;
      const perp = Math.abs(-rx * sin + ry * cos);
      const halfW = l.width * 0.34;
      if (canBeHit && perp < halfW + hitHalf) {
        this.handlePlayerHit(eclCtx);
        break;
      }
      if (l.grazeCooldown === 0 && perp < halfW + grazeR && this.player.respawnTimer === 0) {
        l.grazeCooldown = 8;
        this.player.graze++;
        this.player.score += 500;
        this.audio.playSfx('se_graze', 0.4, 55);
        if (isYoukai) {
          this.gauge.shiftToward(true, 1.0);
          if (this.gauge.isYoukaiMax) {
            this.gauge.addTimeOrb(this.ecl.spell.active ? 2 : 1);
            this.ecl.onTimeOrbCollected();
          }
        }
      }
    }

    // E. Enemy Body Contact vs Player:
    // Authentic TH08: Youkai (with 8f delay) passes through Familiars safely, AND Reimu is innately immune to Familiar body contact!
    if (canBeHit) {
      for (const e of this.ecl.enemies) {
        if (!e.active || (e.flags & 0x0a) !== 0) continue;
        if (e.isFamiliar && (familiarYoukai || this.player.isReimuHuman)) continue;
        const dx = Math.abs(e.x - px);
        const dy = Math.abs(e.y - py);
        const rx = e.hitboxW * 0.35 + hitHalf;
        const ry = e.hitboxH * 0.35 + hitHalf;
        if (dx < rx && dy < ry) {
          this.handlePlayerHit(eclCtx);
          break;
        }
      }
    }

    // F. Items Pickup
    for (let i = 0; i < this.bullets.items.length; i++) {
      const it = this.bullets.items[i];
      if (!it.active) continue;
      const dx = it.x - px;
      const dy = it.y - py;
      if (dx * dx + dy * dy < 22 * 22) {
        it.active = false;
        this.collectItem(it.kind, it.x, it.y);
      }
    }
  }

  private collectItem(kind: string, x: number, y: number): void {
    switch (kind) {
      case 'power': {
        // Authentic TH08: Small Power = +1, reaching 128 Full Power cancels all non-protected bullets!
        const prevMax = this.player.power >= 128;
        this.player.power = Math.min(128, this.player.power + 1);
        this.player.score += prevMax ? 10000 : 100;
        this.audio.playSfx(this.player.power >= 128 && !prevMax ? 'se_powerup' : 'se_item00', 0.45, 35);
        if (this.player.power >= 128 && !prevMax) {
          this.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', false);
          this.bullets.spawnFloatingText(x, y, 'FULL POWER!!', '#fde047');
        }
        break;
      }
      case 'big_power': {
        // Authentic TH08: Big Power = +8, reaching 128 Full Power cancels bullets!
        const prevMax = this.player.power >= 128;
        this.player.power = Math.min(128, this.player.power + 8);
        this.player.score += 1000;
        this.audio.playSfx('se_powerup', 0.65, 50);
        if (this.player.power >= 128 && !prevMax) {
          this.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', false);
          this.bullets.spawnFloatingText(x, y, 'FULL POWER!!', '#fde047');
        }
        break;
      }
      case 'full_power': {
        const prevMax = this.player.power >= 128;
        this.player.power = 128;
        this.player.score += 10000;
        this.audio.playSfx('se_powerup', 0.8, 60);
        if (!prevMax) this.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', false);
        this.bullets.spawnFloatingText(x, y, 'FULL POWER!!', '#fde047');
        break;
      }
      case 'point': {
        // Authentic TH08 Point Item Formula:
        // Base = 60k / 100k / 200k / 300k / 300k + floor(timeOrbs/2)*10, x2 at Human Max, ~50% just below PoC!
        this.player.pointItems++;
        const poc = this.player.pocY;
        const high = this.player.y <= poc;
        const baseByDiff = [60000, 100000, 200000, 300000, 300000][this.diff] ?? 100000;
        const rawMax = baseByDiff + Math.floor(this.gauge.timeOrbs / 2) * 10;
        const maxVal = this.gauge.isHumanMax ? rawMax * 2 : rawMax;
        const val = high
          ? maxVal
          : Math.floor((maxVal * 0.52 * Math.max(0.25, 1 - (this.player.y - poc) / (FIELD_H - poc))) / 10) * 10;
        this.player.score += val;
        this.audio.playSfx('se_item00', 0.45, 35);
        this.bullets.spawnFloatingText(x, y, String(val), high ? '#fde047' : '#93c5fd');
        // Authentic TH08 1UP Extend thresholds (Story: 100/250/500/800/1100, Extra: 200/666; at 8 lives -> +1 Bomb!)
        const extendsArr = this.mode === 'extra' ? this.extraExtendPoints : this.storyExtendPoints;
        if (this.extendIndex < extendsArr.length && this.player.pointItems >= extendsArr[this.extendIndex]) {
          this.extendIndex++;
          if (this.player.lives >= 8) {
            this.player.bombs = Math.min(8, this.player.bombs + 1);
            this.audio.playSfx('se_item01', 0.85, 80);
            this.bullets.spawnFloatingText(this.player.x, this.player.y - 24, 'SPELL +1', '#86efac');
          } else {
            this.player.lives++;
            this.audio.playSfx('se_extend', 0.95, 100);
            this.bullets.spawnFloatingText(this.player.x, this.player.y - 24, 'EXTEND!!', '#f472b6');
          }
        }
        break;
      }
      case 'bomb': {
        this.player.bombs = Math.min(8, this.player.bombs + 1);
        this.audio.playSfx('se_item01', 0.75, 50);
        this.bullets.spawnFloatingText(x, y, 'SPELL +1', '#86efac');
        break;
      }
      case 'one_up': {
        if (this.player.lives >= 8) {
          this.player.bombs = Math.min(8, this.player.bombs + 1);
          this.audio.playSfx('se_item01', 0.85, 80);
          this.bullets.spawnFloatingText(x, y, 'SPELL +1', '#86efac');
        } else {
          this.player.lives++;
          this.audio.playSfx('se_extend', 0.95, 100);
          this.bullets.spawnFloatingText(x, y, '1UP!!', '#f472b6');
        }
        break;
      }
      case 'star': {
        // Authentic TH08 Star Item: 300 + floor(graze/40)*10 (100 during bomb!)
        const starVal = this.player.bomb.active ? 100 : 300 + Math.floor(this.player.graze / 40) * 10;
        this.player.score += starVal;
        this.audio.playSfx('se_item00', 0.2, 55);
        break;
      }
      case 'time_orb': {
        // Authentic TH08 Time Orb: max(100, floor(pointItems/2)*10) (100 during bomb!), nudges gauge & restores spell bonus!
        this.gauge.addTimeOrb(1);
        this.gauge.onTimeOrbPickup(this.player.isYoukaiActive);
        this.ecl.onTimeOrbCollected();
        const orbVal = this.player.bomb.active ? 100 : Math.max(100, Math.floor(this.player.pointItems / 2) * 10);
        this.player.score += orbVal;
        this.audio.playSfx('se_item00', 0.3, 40);
        break;
      }
    }
  }

  private onPlayerDeath(): void {
    this.ecl.markSpellFailed();
    if (this.player.lives < 0) {
      if (this.mode === 'spell') {
        this.subState = 'game_over';
        this.gameOverCursor = 0;
      } else {
        this.subState = 'game_over';
        this.gameOverCursor = 0;
      }
    }
  }

  private beginStageClear(): void {
    this.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', true);
    this.bullets.collectAllItems();
    const res = this.gauge.onStageClear();
    // Authentic TH08 Ghost Team (teamId === 3): restores +1 Bomb on stage clear if < 3!
    if (this.teamId === 3 && this.player.bombs < 3) {
      this.player.bombs++;
    }
    const diffMul = [0.5, 1.0, 1.2, 1.5, 2.0][this.diff] ?? 1.0;
    const clearBonus = this.stage.index * 1000000;
    const pointValue = this.player.pointItems * 10000 + this.player.graze * 500;
    const timeBonus = this.gauge.stageTimeOrbs * 1000;
    const totalAdded = Math.floor(((clearBonus + pointValue + timeBonus) * diffMul) / 10) * 10;
    this.player.score += totalAdded;
    this.audio.playSfx('se_bonus2', 0.9, 100);
    this.updateHighScore();

    this.clearSummary = {
      stageTitle: this.stage.titleJa,
      clearBonus,
      pointValue,
      timeOrbs: this.gauge.stageTimeOrbs,
      timeQuota: this.gauge.stageQuota,
      quotaMet: res.quotaMet,
      nightClock: this.gauge.formatClock(),
      totalAdded,
    };
    this.clearTimer = 0;
    this.subState = 'stage_clear';
  }

  private updatePause(input: InputManager): void {
    if (input.justPressed('pause') || input.justPressed('bomb')) {
      this.subState = 'playing';
      this.audio.playSfx('se_cancel00', 0.7, 50);
      return;
    }
    if (input.menuRepeat('up')) {
      this.pauseCursor = (this.pauseCursor + 2) % 3;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.menuRepeat('down')) {
      this.pauseCursor = (this.pauseCursor + 1) % 3;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.justPressed('shot')) {
      this.audio.playSfx('se_ok00', 0.8, 50);
      if (this.pauseCursor === 0) {
        this.subState = 'playing';
      } else if (this.pauseCursor === 1) {
        void this.startRun(
          this.mode,
          this.diff,
          this.teamId,
          this.stage.key,
          this.spellPracticeTarget ?? undefined,
          this.soloMode,
        );
      } else {
        this.onReturnTitle();
      }
    }
  }

  private updateStageClear(input: InputManager): void {
    this.clearTimer++;
    if (this.clearTimer > 45 && (input.justPressed('shot') || this.clearTimer > 280)) {
      this.audio.playSfx('se_ok00', 0.8, 50);
      if (this.mode === 'practice' || this.mode === 'spell') {
        this.onReturnTitle();
        return;
      }
      if (this.stage.key === '6a' || this.stage.key === '6b' || this.stage.key === 'ex') {
        this.onGoEnding(this.stage.key);
        return;
      }
      // Authentic TH08 5:00 AM Dawn Game Over check in Story Mode!
      if (this.mode === 'story' && this.gauge.isDawn) {
        this.dawnGameOver = true;
        this.gameOverCursor = 1;
        this.subState = 'game_over';
        return;
      }
      if (this.stage.key === '5') {
        // Authentic TH08 Stage 6A (Eirin) vs Stage 6B (Kaguya) Route Choice!
        this.subState = 'route_choice';
        this.routeCursor = 1; // Default to Final B (True Route)
        return;
      }
      // Next stage in Story progression: 1 -> 2 -> 3 -> 4A (Magic/Scarlet) or 4B (Border/Ghost) -> 5
      let nextKey: StageKey = '2';
      if (this.stage.key === '1') nextKey = '2';
      else if (this.stage.key === '2') nextKey = '3';
      else if (this.stage.key === '3') nextKey = this.teamId === 0 || this.teamId === 3 ? '4b' : '4a';
      else if (this.stage.key === '4a' || this.stage.key === '4b') nextKey = '5';

      const nextStg = STAGES.find((s) => s.key === nextKey);
      if (nextStg) void this.loadStage(nextStg);
    }
  }

  private updateRouteChoice(input: InputManager): void {
    if (input.menuRepeat('up') || input.menuRepeat('down')) {
      this.routeCursor = 1 - this.routeCursor;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.justPressed('shot')) {
      this.audio.playSfx('se_ok00', 0.85, 50);
      const nextKey: StageKey = this.routeCursor === 0 ? '6a' : '6b';
      const nextStg = STAGES.find((s) => s.key === nextKey)!;
      void this.loadStage(nextStg);
    }
  }

  private updateGameOver(input: InputManager): void {
    // Authentic TH08: Extra and Stage 6B forbid continuing!
    const canContinue =
      this.mode === 'spell' ||
      (!this.dawnGameOver && this.mode !== 'extra' && this.stage.key !== '6b' && this.gauge.nightMinutes + 30 < 29 * 60);
    if (!canContinue) {
      this.gameOverCursor = 1;
    } else if (input.menuRepeat('up') || input.menuRepeat('down')) {
      this.gameOverCursor = 1 - this.gameOverCursor;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.justPressed('shot')) {
      this.audio.playSfx('se_ok00', 0.8, 50);
      if (this.gameOverCursor === 0 && canContinue) {
        if (this.mode === 'spell') {
          void this.startRun(
            'spell',
            this.diff,
            this.teamId,
            this.stage.key,
            this.spellPracticeTarget ?? undefined,
            this.soloMode,
          );
        } else {
          // Continue (+30 min on Night Clock, reset score ones digit to continues count like authentic Touhou!)
          this.continuesUsed++;
          this.gauge.onContinue();
          this.player.lives = this.save.options.startingLives;
          this.player.bombs = this.save.options.startingBombs;
          this.player.score = this.continuesUsed;
          this.player.invulnTimer = 180;
          this.bullets.cancelBullets(false);
          this.subState = 'playing';
        }
      } else {
        this.onReturnTitle();
      }
    }
  }

  private updateHighScore(): void {
    const k = `${this.teamId}_${this.soloMode}_${this.diff}`;
    const prev = this.save.highScores[k] ?? 0;
    if (this.player.score > prev) {
      this.save.highScores[k] = this.player.score;
    }
  }

  getHighScore(): number {
    const k = `${this.teamId}_${this.soloMode}_${this.diff}`;
    return Math.max(this.player.score, this.save.highScores[k] ?? 1000000);
  }

  renderPlayfield(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.beginPath();
    ctx.rect(FIELD_X, FIELD_Y, FIELD_W, FIELD_H);
    ctx.clip();
    ctx.translate(FIELD_X, FIELD_Y);

    const boss: EclEnemy | null = this.ecl.getActiveBoss();

    // 1. 3D Stage Background + Spell Card Dimension + Boss Magic Circle
    this.std.render(
      ctx,
      this.assets,
      this.sprites,
      boss ? { x: boss.x, y: boss.y, isSpell: this.ecl.spell.active } : undefined,
    );

    // 2. Boss Spell Cut-in Portrait (first 95 frames of spell declaration!)
    if (this.ecl.spell.active && this.ecl.spell.cutInTimer > 0) {
      const t = this.ecl.spell.cutInTimer;
      const fade = t > 80 ? (95 - t) / 15 : t < 20 ? t / 20 : 1;
      const slideX = FIELD_W - 95 + (1 - fade) * 70;
      this.sprites.drawSprite(ctx, this.stage.bossFaceAnm, 0, slideX, 185, {
        alpha: fade * 0.72,
        scaleX: 0.78,
        scaleY: 0.78,
      });
    }

    // 3. Items
    this.bullets.renderItems(ctx, this.sprites);

    // 4. Enemies & Bosses
    this.ecl.renderEnemies(ctx, this.sprites, this.stage);

    // 5. Player & Player Shots & Bomb
    this.player.render(ctx, this.sprites, this.save.options.showHitboxAlways);

    // 6. Enemy Bullets, Lasers & Particles
    this.bullets.renderBulletsAndLasers(ctx, this.sprites);

    // 6b. Stage 2 Mystia Night Blindness (夜盲视野限制) & Stage 5 Reisen Red-Eye Tint!
    if (this.mystiaBlindAlpha > 0.02) {
      ctx.save();
      const blindGrad = ctx.createRadialGradient(
        this.player.x,
        this.player.y,
        52,
        this.player.x,
        this.player.y,
        145,
      );
      blindGrad.addColorStop(0, 'rgba(4, 2, 10, 0)');
      blindGrad.addColorStop(0.65, `rgba(4, 2, 10, ${(0.72 * this.mystiaBlindAlpha).toFixed(2)})`);
      blindGrad.addColorStop(1, `rgba(4, 2, 10, ${(0.96 * this.mystiaBlindAlpha).toFixed(2)})`);
      ctx.fillStyle = blindGrad;
      ctx.fillRect(0, 0, FIELD_W, FIELD_H);
      ctx.restore();
    }
    if (this.bullets.reisenIllusionTimer > 0) {
      ctx.save();
      const pulse = Math.sin(this.bullets.reisenIllusionTimer * 0.12) * 0.14 + 0.14;
      ctx.fillStyle = `rgba(220, 20, 60, ${pulse.toFixed(2)})`;
      ctx.fillRect(0, 0, FIELD_W, FIELD_H);
      ctx.restore();
    }

    // 7. Boss Top HUD (hidden during dialogue or while Boss is intangible/invisible!)
    if (boss && !this.msg.active && (boss.flags & 0x0b) === 0) {
      this.renderBossOverlay(ctx, boss);
    }

    // 8. Stage Title Banner (fade in/out at start of stage)
    if (this.stageBannerTimer > 0 && !this.msg.active) {
      const alpha =
        this.stageBannerTimer > 175
          ? (210 - this.stageBannerTimer) / 35
          : this.stageBannerTimer < 35
            ? this.stageBannerTimer / 35
            : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = 'rgba(8, 4, 22, 0.62)';
      ctx.fillRect(0, 148, FIELD_W, 66);
      ctx.strokeStyle = 'rgba(216, 180, 254, 0.5)';
      ctx.beginPath();
      ctx.moveTo(28, 152);
      ctx.lineTo(FIELD_W - 28, 152);
      ctx.moveTo(28, 210);
      ctx.lineTo(FIELD_W - 28, 210);
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.font = 'bold 18px "MS PGothic", "Yu Gothic", serif';
      ctx.fillStyle = '#f5f0ff';
      ctx.fillText(this.stage.titleJa, FIELD_CX, 178);
      ctx.font = '12px "MS PGothic", "Yu Gothic", sans-serif';
      ctx.fillStyle = '#d8b4fe';
      ctx.fillText(this.stage.subtitleJa, FIELD_CX, 200);
      ctx.restore();
    }

    // 9. Spell Capture Toast
    if (this.spellBannerToast) {
      const toast = this.spellBannerToast;
      const a = Math.min(1, toast.timer / 20);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.textAlign = 'center';
      ctx.font = 'bold 16px monospace';
      ctx.fillStyle = '#000';
      ctx.fillText(toast.text, FIELD_CX + 1, 109);
      ctx.fillStyle = toast.captured ? '#fde047' : '#f87171';
      ctx.fillText(toast.text, FIELD_CX, 108);
      if (toast.captured) {
        ctx.font = 'bold 14px monospace';
        ctx.fillStyle = '#fff';
        ctx.fillText(`+${toast.bonus.toLocaleString()}`, FIELD_CX, 128);
      }
      ctx.restore();
    }

    // 10. Boss / Stage Dialogue (MSG)
    this.msg.render(ctx, this.sprites);

    // 11. Bottom-Left TH08 Human / Youkai Phantom Gauge (authentic position inside playfield!)
    this.renderPhantomGauge(ctx);

    // 12. Overlays inside playfield (Pause / Stage Clear / Route Choice / Game Over)
    if (this.subState !== 'playing') {
      this.renderSubStateOverlay(ctx);
    }

    ctx.restore();
  }

  private renderBossOverlay(ctx: CanvasRenderingContext2D, boss: EclEnemy): void {
    ctx.save();
    // Boss Name & remaining phase stars positioned cleanly below HP bar
    ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#fde68a';
    const shownBossName =
      this.ecl.spell.active && this.ecl.spell.bossName ? this.ecl.spell.bossName : this.stage.bossNameEn;
    ctx.fillText(shownBossName, 10, 20);

    const stars = Math.max(0, Math.min(8, boss.bossLivesRemaining));
    for (let i = 0; i < stars; i++) {
      ctx.fillStyle = '#f472b6';
      ctx.fillText('★', 10 + i * 11, 32);
    }

    // Boss HP Bar (with authentic red Spell-Card threshold segment when applicable)
    const barX = 10;
    const barY = 4;
    const barW = FIELD_W - 64;
    const barH = 4;
    const hpRatio = Math.max(0, Math.min(1, boss.life / Math.max(1, boss.maxLife)));
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = this.ecl.spell.active ? '#f43f5e' : '#f8fafc';
    ctx.fillRect(barX, barY, barW * hpRatio, barH);
    if (!this.ecl.spell.active && boss.lifeThreshold > 0 && boss.maxLife > boss.lifeThreshold) {
      const threshRatio = Math.min(hpRatio, boss.lifeThreshold / boss.maxLife);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(barX, barY, barW * threshRatio, barH);
    }

    // Timer (reads authentic monotonic bossTimer!)
    const remFrames =
      boss.timerThreshold > 0 && boss.timerThreshold < 60000
        ? Math.max(0, boss.timerThreshold - boss.bossTimer)
        : this.ecl.spell.active
          ? this.ecl.spell.timerFrames
          : 0;
    const sec = Math.max(0, Math.ceil(remFrames / 60));
    if (sec > 0 && sec < 999) {
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'right';
      ctx.fillStyle = sec <= 10 ? '#ff5566' : '#f8fafc';
      ctx.fillText(sec.toString().padStart(2, '0'), FIELD_W - 10, 20);
    }

    // Spell Card Banner at top-right (authentic TH08 style!)
    if (this.ecl.spell.active) {
      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(18, 6, 36, 0.72)';
      ctx.fillRect(72, 22, FIELD_W - 78, 20);
      ctx.font = 'bold 12px "MS PGothic", "Yu Gothic", sans-serif';
      ctx.fillStyle = '#f5d0fe';
      ctx.fillText(this.ecl.spell.name, FIELD_W - 10, 36);

      ctx.font = '10px "PingFang SC", "Microsoft YaHei", monospace';
      ctx.fillStyle = this.ecl.spell.failed ? '#f87171' : '#fde047';
      const bonusStr = this.ecl.spell.failed
        ? '收取失败'
        : `赏金 ${this.ecl.spell.currentBonus.toLocaleString()}`;
      ctx.fillText(bonusStr, FIELD_W - 10, 52);
    }

    // Bottom Boss Horizontal Position Marker ("Enemy" arrow)
    ctx.fillStyle = 'rgba(255, 80, 120, 0.85)';
    ctx.beginPath();
    ctx.moveTo(boss.x, FIELD_H - 2);
    ctx.lineTo(boss.x - 6, FIELD_H - 9);
    ctx.lineTo(boss.x + 6, FIELD_H - 9);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  private renderPhantomGauge(ctx: CanvasRenderingContext2D): void {
    const gx = 8;
    const gy = FIELD_H - 22;
    const gw = 138;
    const gh = 14;
    ctx.save();
    ctx.fillStyle = 'rgba(10, 6, 24, 0.72)';
    ctx.fillRect(gx, gy, gw, gh);
    ctx.strokeStyle = 'rgba(200, 180, 255, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(gx, gy, gw, gh);

    // Gauge fill from center (-100 Human left blue, +100 Youkai right magenta)
    const mid = gx + gw / 2;
    const half = (gw - 4) / 2;
    const v = this.gauge.value / 100;
    if (v < 0) {
      ctx.fillStyle = this.gauge.isHumanMax ? '#38bdf8' : '#60a5fa';
      const w = Math.abs(v) * half;
      ctx.fillRect(mid - w, gy + 2, w, gh - 4);
    } else if (v > 0) {
      ctx.fillStyle = this.gauge.isYoukaiMax ? '#e879f9' : '#c084fc';
      const w = v * half;
      ctx.fillRect(mid, gy + 2, w, gh - 4);
    }

    // Center tick & dynamic Human/Youkai Full (逢魔) threshold ticks (e.g. -30% for Ghost/Youmu!)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mid - 0.5, gy + 1, 1, gh - 2);
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillRect(mid + half * (this.gauge.humanMaxThreshold / 100), gy + 1, 1, gh - 2);
    ctx.fillRect(mid + half * (this.gauge.youkaiMaxThreshold / 100), gy + 1, 1, gh - 2);

    ctx.font = 'bold 10px "PingFang SC", "Microsoft YaHei", monospace';
    ctx.fillStyle = this.gauge.value < 0 ? '#7dd3fc' : this.gauge.value > 0 ? '#f0abfc' : '#e2e8f0';
    const label =
      this.gauge.value < 0
        ? `人类 ${this.gauge.absPercent}%`
        : this.gauge.value > 0
          ? `妖怪 ${this.gauge.absPercent}%`
          : '均衡 0%';
    ctx.fillText(label, gx + gw + 6, gy + 11);
    ctx.restore();
  }

  handleTap(screenX: number, screenY: number, input: InputManager): void {
    const fx = screenX - FIELD_X;
    const fy = screenY - FIELD_Y;
    if (this.subState === 'playing') {
      if (this.msg.active) {
        input.pulseVirtualAction('shot');
      }
      return;
    }
    if (this.subState === 'stage_clear') {
      input.pulseVirtualAction('shot');
      return;
    }
    if (this.subState === 'paused') {
      for (let i = 0; i < 3; i++) {
        const y = 210 + i * 34;
        if (fx >= 40 && fx <= FIELD_W - 40 && fy >= y - 20 && fy <= y + 12) {
          this.pauseCursor = i;
          input.pulseVirtualAction('shot');
          return;
        }
      }
      return;
    }
    if (this.subState === 'route_choice') {
      for (let i = 0; i < 2; i++) {
        const by = 195 + i * 74;
        if (fx >= 28 && fx <= FIELD_W - 28 && fy >= by && fy <= by + 56) {
          this.routeCursor = i;
          input.pulseVirtualAction('shot');
          return;
        }
      }
      return;
    }
    if (this.subState === 'game_over') {
      for (let i = 0; i < 2; i++) {
        const y = 225 + i * 36;
        if (fx >= 40 && fx <= FIELD_W - 40 && fy >= y - 20 && fy <= y + 14) {
          this.gameOverCursor = i;
          input.pulseVirtualAction('shot');
          return;
        }
      }
    }
  }

  private renderSubStateOverlay(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = 'rgba(6, 3, 16, 0.78)';
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);
    ctx.textAlign = 'center';

    if (this.subState === 'paused') {
      ctx.font = 'bold 22px "PingFang SC", "Microsoft YaHei", serif';
      ctx.fillStyle = '#f5d0fe';
      ctx.fillText('游戏暂停', FIELD_CX, 150);

      const items = ['继续游戏', '重新开始本关', '返回标题画面'];
      items.forEach((label, idx) => {
        const sel = idx === this.pauseCursor;
        ctx.font = sel ? 'bold 16px "PingFang SC", "Microsoft YaHei", sans-serif' : '15px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = sel ? '#fde047' : '#cbd5e1';
        ctx.fillText(sel ? `▶ ${label}` : label, FIELD_CX, 210 + idx * 34);
      });
    } else if (this.subState === 'stage_clear' && this.clearSummary) {
      const s = this.clearSummary;
      ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText('关卡通过！', FIELD_CX, 110);
      ctx.font = '14px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#e9d5ff';
      ctx.fillText(s.stageTitle, FIELD_CX, 138);

      ctx.textAlign = 'left';
      ctx.font = '14px "PingFang SC", "Microsoft YaHei", monospace';
      const rows = [
        ['通关奖励', s.clearBonus.toLocaleString()],
        ['点道具结算', s.pointValue.toLocaleString()],
        ['刻符收集', `${s.timeOrbs} / ${s.timeQuota} ${s.quotaMet ? '(达成!)' : '(+1小时)'}`],
        ['当前刻限', s.nightClock],
        ['合计加分', `+${s.totalAdded.toLocaleString()}`],
      ];
      rows.forEach(([k, v], i) => {
        ctx.fillStyle = '#c4b5fd';
        ctx.fillText(k, 40, 188 + i * 28);
        ctx.textAlign = 'right';
        ctx.fillStyle = i === 4 ? '#fde047' : '#ffffff';
        ctx.fillText(v, FIELD_W - 40, 188 + i * 28);
        ctx.textAlign = 'left';
      });
      ctx.textAlign = 'center';
      ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#a78bfa';
      ctx.fillText('按 Z 或点击画面继续', FIELD_CX, 365);
    } else if (this.subState === 'route_choice') {
      ctx.font = 'bold 20px "PingFang SC", "Microsoft YaHei", serif';
      ctx.fillStyle = '#fde68a';
      ctx.fillText('最终关卡路线选择', FIELD_CX, 125);
      ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('前往虚假之月，还是夺回真正的满月…', FIELD_CX, 152);

      const opts = [
        ['最终面 A：虚假之月（八意 永琳）', '藏匿公主的夜空之珠'],
        ['最终面 B：真正满月（蓬莱山 辉夜）', '五个难题（真结局路线）'],
      ];
      opts.forEach(([title, sub], i) => {
        const sel = i === this.routeCursor;
        const by = 195 + i * 74;
        ctx.fillStyle = sel ? 'rgba(124, 58, 237, 0.45)' : 'rgba(20, 12, 42, 0.65)';
        ctx.fillRect(28, by, FIELD_W - 56, 56);
        ctx.strokeStyle = sel ? '#fde047' : 'rgba(180,150,240,0.35)';
        ctx.strokeRect(28, by, FIELD_W - 56, 56);
        ctx.font = 'bold 14px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = sel ? '#fde047' : '#e2e8f0';
        ctx.fillText(title, FIELD_CX, by + 24);
        ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#c4b5fd';
        ctx.fillText(sub, FIELD_CX, by + 44);
      });
    } else if (this.subState === 'game_over') {
      const canContinue =
        this.mode === 'spell' ||
        (!this.dawnGameOver && this.mode !== 'extra' && this.stage.key !== '6b' && this.gauge.nightMinutes + 30 < 29 * 60);
      ctx.font = 'bold 22px "PingFang SC", "Microsoft YaHei", serif';
      ctx.fillStyle = this.dawnGameOver ? '#fde68a' : '#f87171';
      ctx.fillText(
        this.mode === 'spell'
          ? '符卡挑战失败'
          : this.dawnGameOver
            ? '黎明将至（5:00 AM）· 异变未解'
            : '满身疮痍 · 游戏结束',
        FIELD_CX,
        150,
      );
      if (this.dawnGameOver) {
        ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText('天已破晓，无法再续关，请重新挑战或收集更多刻符。', FIELD_CX, 178);
      }
      const items =
        this.mode === 'spell'
          ? ['重试本张符卡', '返回标题画面']
          : canContinue
            ? ['续关继续（刻限 +30分钟）', '放弃并返回标题']
            : ['无法续关（已到黎明/Extra）', '返回标题画面'];
      items.forEach((label, idx) => {
        const disabled = idx === 0 && !canContinue;
        const sel = idx === this.gameOverCursor;
        ctx.font = sel ? 'bold 16px "PingFang SC", "Microsoft YaHei", sans-serif' : '15px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = disabled ? '#64748b' : sel ? '#fde047' : '#cbd5e1';
        ctx.fillText(sel && !disabled ? `▶ ${label}` : label, FIELD_CX, 225 + idx * 36);
      });
    }
    ctx.restore();
  }
}
