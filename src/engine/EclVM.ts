import type { EclData, EclSubInstr, EclTimelineInstr } from '../assets/AssetManager';
import type { AudioEngine } from '../assets/AudioEngine';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import { FIELD_CX, FIELD_H, FIELD_W, type Difficulty, type StageConfig } from '../types';
import { EX_SLOT_COUNT, type BulletSystem, type ExSlotConfig, type ItemKind } from './BulletSystem';

export interface EclCallFrame {
  subId: number;
  ip: number;
  time: number;
  regsI: Int32Array;
  regsF: Float64Array;
}

export interface EclThread {
  slot: number;
  subId: number;
  ip: number;
  time: number;
  wait: number;
  regsI: Int32Array;
  regsF: Float64Array;
  callStack: EclCallFrame[];
  active: boolean;
}

export interface VarInterp {
  varId: number;
  mode: number;
  timer: number;
  duration: number;
  startVal: number;
  endVal: number;
  c1: number;
  c2: number;
}

export interface BulletEmitterConfig {
  mode: number; // 96..104
  type: number;
  color: number;
  count1: number;
  count2: number;
  speed1: number;
  speed2: number;
  angle1: number;
  angle2: number;
  flags: number;
  offsetX: number;
  offsetY: number;
  sfx: number;
}

export interface EclEnemy {
  uid: number;
  active: boolean;
  isBoss: boolean;
  isBossEntity: boolean;
  bossSlot: number;
  bossTimer: number;
  isFamiliar: boolean;
  followParent: boolean;
  followOffX: number;
  followOffY: number;
  ownerBossUid: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  z: number;
  vx: number;
  vy: number;
  angle: number;
  angleVel: number;
  speed: number;
  accel: number;
  // Timed interpolation move
  moveStartX: number;
  moveStartY: number;
  moveTargetX: number;
  moveTargetY: number;
  moveTimer: number;
  moveDuration: number;
  moveEase: number;
  // Circular move
  circleActive: boolean;
  circleTimer: number;
  originX: number;
  originY: number;
  circleRadius: number;
  circleRadiusVel: number;
  circleAngle: number;
  circleSpeed: number;
  // Bounds clamp
  hasLimit: boolean;
  limitLeft: number;
  limitTop: number;
  limitRight: number;
  limitBottom: number;

  hitboxW: number;
  hitboxH: number;
  life: number;
  maxLife: number;
  lifeThreshold: number;
  lifeThresholdSub: number;
  lifeThresholds: ({ hp: number; sub: number } | null)[];
  timerThreshold: number;
  timerThresholdSub: number;
  interruptSub: number;
  eventSubs: Record<number, number>;
  invuln: number;
  flags: number;
  pauseOnBomb: boolean;
  invulnOnBomb: boolean;
  dropItem: number;
  dropExtra: number;
  scoreValue: number;
  lastFrameDamage: number;
  age: number;
  anmFile: 'enemy' | 'stage';
  anmScript: number;
  bossLivesRemaining: number;

  regsI: Int32Array;
  regsF: Float64Array;
  mainThread: EclThread;
  asyncThreads: EclThread[];
  varInterps: VarInterp[];

  bulletCfg: BulletEmitterConfig;
  exSlots: (ExSlotConfig | null)[];
  autoFireInterval: number;
  autoFireTimer: number;
  noAutoFire: boolean;
  noShootRadius: number;
  laserId: number;
  rankSpeedBoost: number;
  rankCount1Boost: number;
  rankCount2Boost: number;
}

export interface ActiveSpellInfo {
  active: boolean;
  id: number;
  type: number;
  name: string;
  bossName: string;
  comment: string;
  maxBonus: number;
  currentBonus: number;
  timerFrames: number;
  maxTimerFrames: number;
  failed: boolean;
  isTimeoutSpell: boolean;
  bonusFrozen: boolean;
  cutInTimer: number;
}

export interface EclContext {
  diff: Difficulty;
  stage: StageConfig;
  playerX: number;
  playerY: number;
  playerIsYoukai: boolean;
  playerBombActive: boolean;
  timeQuotaMet: boolean;
  spellsCapturedCount: number;
  isDialogueActive: () => boolean;
  bullets: BulletSystem;
  audio: AudioEngine;
  onStartMsg: (entryId: number) => void;
  onTriggerBossBgm: () => void;
  onStageFinished: () => void;
  onSpellDeclared: (spell: ActiveSpellInfo) => void;
  onSpellEnded: (spell: ActiveSpellInfo, captured: boolean) => void;
  onBossDefeated: (x: number, y: number) => void;
  onTimeAdd: (minutes: number) => void;
  onMystiaBlindness: (active: boolean) => void;
}

interface TimelineRunner {
  id: number;
  active: boolean;
  instrs: EclTimelineInstr[];
  cursor: number;
  time: number;
  waitingBossSlot: number;
  waitingMsg: boolean;
  waitingSignal: number; // -1 = not waiting, >=0 = waiting on sync channel from tl op 14
}

function emptyExSlots(): (ExSlotConfig | null)[] {
  return new Array<ExSlotConfig | null>(EX_SLOT_COUNT).fill(null);
}

export class EclVM {
  private ecl: EclData | null = null;
  private timelines: TimelineRunner[] = [];
  private timelineSignals = new Map<number, number>();
  private bossSubSlotMap = new Map<number, number>();
  private msgSignals = 0;

  enemies: EclEnemy[] = [];
  private nextUid = 1;
  stageFinished = false;
  stageTick = 0;
  spawnPrevented = false;
  lastSpellCapturedFlag = 0;

  spell: ActiveSpellInfo = this.emptySpell();
  isLastSpellActive = false;
  private lastSpellMode = false;

  private emptySpell(): ActiveSpellInfo {
    return {
      active: false,
      id: 0,
      type: 0,
      name: '',
      bossName: '',
      comment: '',
      maxBonus: 1000000,
      currentBonus: 1000000,
      timerFrames: 2400,
      maxTimerFrames: 2400,
      failed: false,
      isTimeoutSpell: false,
      bonusFrozen: false,
      cutInTimer: 0,
    };
  }

  loadStage(ecl: EclData, spellPracticeSub?: number, isLastWord = false, spellPracticeHp?: number): void {
    this.ecl = ecl;
    this.enemies = [];
    this.nextUid = 1;
    this.stageFinished = false;
    this.stageTick = 0;
    this.msgSignals = 0;
    this.spawnPrevented = false;
    this.lastSpellCapturedFlag = 0;
    this.timelineSignals.clear();
    this.spell = this.emptySpell();
    this.isLastSpellActive = isLastWord;
    this.lastSpellMode = spellPracticeSub !== undefined;

    this.bossSubSlotMap.clear();
    ecl.subs.forEach((sub, subIdx) => {
      for (const ins of sub) {
        if (ins.op === 127 && ins.t === 0 && Number(ins.a[0] ?? -1) >= 0) {
          this.bossSubSlotMap.set(subIdx, Math.round(Number(ins.a[0])));
          break;
        }
      }
    });

    // Authentic TH08: ALL timelines start active in parallel and synchronize via tl op 13 (wait) / op 14 (signal)!
    this.timelines = ecl.timelines.map((instrs, idx) => ({
      id: idx,
      active: spellPracticeSub === undefined && instrs.length > 0,
      instrs,
      cursor: 0,
      time: 0,
      waitingBossSlot: -1,
      waitingMsg: false,
      waitingSignal: -1,
    }));

    if (spellPracticeSub !== undefined) {
      const initHp = spellPracticeHp && spellPracticeHp > 0 ? spellPracticeHp : isLastWord ? 4500 : 2800;
      const boss = this.spawnEnemy(spellPracticeSub, FIELD_CX, 128, initHp, -1, 0, 50000, false, -1);
      if (boss) {
        boss.isBoss = true;
        boss.isBossEntity = true;
        boss.bossSlot = 0;
        boss.anmFile = 'stage';
        boss.anmScript = 0;
      }
    }
  }

  notifyMsgSignal(): void {
    this.msgSignals++;
  }

  onTimeOrbCollected(): void {
    // Authentic TH08: collecting a Time Orb restores +8000 spell bonus (up to maxBonus) unless frozen by op 184!
    if (this.spell.active && !this.spell.failed && !this.spell.bonusFrozen && !this.spell.isTimeoutSpell) {
      this.spell.currentBonus = Math.min(this.spell.maxBonus, this.spell.currentBonus + 8000);
    }
  }

  getActiveBoss(): EclEnemy | null {
    for (const e of this.enemies) {
      if (e.active && e.bossSlot >= 0) return e;
    }
    return null;
  }

  getBossBySlot(slot: number): EclEnemy | null {
    for (const e of this.enemies) {
      if (e.active && (slot < 0 ? e.bossSlot >= 0 : e.bossSlot === slot)) return e;
    }
    return null;
  }

  getEnemyByUid(uid: number): EclEnemy | null {
    if (uid < 0) return null;
    for (const e of this.enemies) {
      if (e.active && e.uid === uid) return e;
    }
    return null;
  }

  markSpellFailed(): void {
    if (this.spell.active) {
      this.spell.failed = true;
      this.spell.currentBonus = 0;
    }
  }

  failLastSpellByPlayerHit(ctx: EclContext): boolean {
    if (!this.isLastSpellActive) return false;
    const boss = this.getActiveBoss();
    this.isLastSpellActive = false;
    this.markSpellFailed();
    this.lastSpellCapturedFlag = 0;
    ctx.audio.playSfx('se_pldead00', 0.9, 100);
    ctx.bullets.spawnBurst(ctx.playerX, ctx.playerY, '#f0abfc', 20, true);
    ctx.bullets.cancelBullets(false, undefined, undefined, undefined, 'star', true);
    if (boss) {
      if (this.spell.active) {
        ctx.onSpellEnded({ ...this.spell }, false);
        this.spell.active = false;
      }
      ctx.onMystiaBlindness(false);
      this.clearBossLasers(boss.uid, ctx);
      this.killFamiliarsOf(boss.uid, ctx, false);
      if (boss.interruptSub >= 0 && !this.lastSpellMode) {
        const nextSub = boss.interruptSub;
        boss.interruptSub = -1;
        this.transitionBossSub(boss, nextSub, ctx);
      } else {
        boss.active = false;
      }
    }
    return true;
  }

  clearStageForBossOrDialogue(ctx: EclContext, preserveBosses = true): void {
    for (const e of this.enemies) {
      if (!e.active) continue;
      if (preserveBosses && (e.isBoss || e.isBossEntity)) continue;
      e.active = false;
      ctx.bullets.spawnBurst(e.x, e.y, '#c4b5fd', 5);
    }
    ctx.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', true);
    ctx.bullets.collectAllItems();
  }

  // Authentic TH08 rank + Human/Youkai bitmask check (low nibble = diff, 0x20 = Human, 0x40 = Youkai)!
  private matchesRank(mask: number, diff: Difficulty, isYoukai?: boolean): boolean {
    if (mask === 0xff || mask === 0) return true;
    const diffBits = mask & 0x0f;
    if (diffBits !== 0) {
      const bit = diff === 4 ? 0x0f : 1 << diff;
      if ((diffBits & bit) === 0) return false;
    }
    if (isYoukai !== undefined) {
      const hyBits = mask & 0x60;
      if (hyBits !== 0 && hyBits !== 0x60) {
        if (isYoukai && (hyBits & 0x40) === 0) return false;
        if (!isYoukai && (hyBits & 0x20) === 0) return false;
      }
    }
    return true;
  }

  update(ctx: EclContext): void {
    if (!this.ecl) return;
    this.stageTick++;

    if (ctx.isDialogueActive()) {
      if (!this.lastSpellMode) {
        const tl0 = this.timelines[0];
        if (tl0 && tl0.active) this.updateTimeline(tl0, ctx);
      }
      for (const e of this.enemies) {
        if (!e.active || (!e.isBoss && !e.isBossEntity)) continue;
        this.updateEnemy(e, ctx, true);
      }
      return;
    }

    // Authentic TH08 Spell Bonus decay:
    // - Normal spells decay toward ~1/7 of maxBonus (unless frozen by op 184)
    // - Survival/Timeout spells (op 155) do NOT decay over time!
    if (this.spell.active) {
      if (this.spell.cutInTimer > 0) this.spell.cutInTimer--;
      if (this.spell.timerFrames > 0) {
        this.spell.timerFrames--;
        if (!this.spell.failed && !this.spell.bonusFrozen && !this.spell.isTimeoutSpell && this.spell.maxTimerFrames > 0) {
          const decayPerFrame = (this.spell.maxBonus * (6 / 7)) / this.spell.maxTimerFrames;
          const floorBonus = Math.floor(this.spell.maxBonus / 7);
          this.spell.currentBonus = Math.max(
            floorBonus,
            Math.floor((this.spell.currentBonus - decayPerFrame) / 10) * 10,
          );
        }
      }
    }

    if (!this.lastSpellMode) {
      const tl0 = this.timelines[0];
      for (const tl of this.timelines) {
        if (!tl.active) continue;
        this.updateTimeline(tl, ctx);
      }
      const tl0Done = !tl0 || !tl0.active;
      if (tl0Done && !this.stageFinished && !ctx.isDialogueActive() && !this.getActiveBoss()) {
        this.stageFinished = true;
        ctx.onMystiaBlindness(false);
        ctx.onStageFinished();
      }
    } else {
      if (this.stageTick > 30 && !this.getActiveBoss() && !this.stageFinished) {
        this.stageFinished = true;
        ctx.onMystiaBlindness(false);
        ctx.onStageFinished();
      }
    }

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.active) continue;
      this.updateEnemy(e, ctx, false);
    }

    if (this.enemies.length > 160) {
      this.enemies = this.enemies.filter((e) => e.active);
    }
  }

  private updateTimeline(tl: TimelineRunner, ctx: EclContext): void {
    // 1. Waiting for parallel timeline sync signal (tl op 13 -> woken by tl op 14)!
    if (tl.waitingSignal >= 0) {
      const count = this.timelineSignals.get(tl.waitingSignal) ?? 0;
      if (count > 0) {
        this.timelineSignals.set(tl.waitingSignal, count - 1);
        tl.waitingSignal = -1;
      } else {
        return;
      }
    }

    // 2. Waiting for dialogue signal / completion
    if (tl.waitingMsg) {
      if (ctx.isDialogueActive()) {
        if (this.msgSignals > 0) {
          this.msgSignals--;
          tl.waitingMsg = false;
        } else {
          return;
        }
      } else {
        tl.waitingMsg = false;
        this.msgSignals = 0;
      }
    }

    // 3. Waiting for a specific Boss slot to be defeated
    if (tl.waitingBossSlot >= 0) {
      if (this.getBossBySlot(tl.waitingBossSlot) !== null) {
        return;
      }
      tl.waitingBossSlot = -1;
    }

    // Pause secondary timelines during dialogue or when op 175 spawnPrevented is active
    if (tl.id > 0 && (ctx.isDialogueActive() || this.spawnPrevented)) {
      return;
    }

    if (!ctx.isDialogueActive()) {
      tl.time++;
    }

    let guard = 0;
    while (tl.cursor < tl.instrs.length && guard < 40) {
      const ins = tl.instrs[tl.cursor];
      const dlgNow = ctx.isDialogueActive();
      if (ins.t >= 0 && ins.t > tl.time + (dlgNow ? 1 : 0)) break;
      if (dlgNow && ins.t > tl.time) {
        tl.time = ins.t;
      }
      tl.cursor++;
      guard++;

      if (!this.matchesRank(ins.rank, ctx.diff)) continue;

      const a = ins.a;
      switch (ins.op) {
        case 0:
        case 1:
        case 15: {
          if (this.spawnPrevented && !this.bossSubSlotMap.has(Number(a[0]))) break;
          const subId = Number(a[0]);
          const isBossSpawn = this.bossSubSlotMap.has(subId);
          if (isBossSpawn) {
            this.clearStageForBossOrDialogue(ctx, true);
          }
          // Authentic TH08: op 1 is mirrored X (`FIELD_W - x`)!
          const rawX = Number(a[1]);
          const sx = ins.op === 1 ? FIELD_W - rawX : rawX;
          const created = this.spawnEnemy(
            subId,
            sx,
            Number(a[2]),
            Number(a[3]),
            Number(a[4]),
            0,
            Number(a[5] ?? 1000),
            false,
            -1,
          );
          if (created && created.isBoss) {
            this.stepThread(created, created.mainThread, ctx, ctx.isDialogueActive());
          }
          break;
        }
        case 2:
        case 4: {
          if (this.spawnPrevented) break;
          // Authentic TH08 tl op 2/4: spawn at random X in [minX, maxX], Y = a[2]
          const baseX = Number(a[1]);
          const rx = Math.max(16, Math.min(FIELD_W - 16, baseX + (Math.random() - 0.5) * 96));
          this.spawnEnemy(
            Number(a[0]),
            ins.op === 4 ? FIELD_W - rx : rx,
            Number(a[2]),
            Number(a[3]),
            Number(a[4]),
            0,
            Number(a[5] ?? 1000),
            false,
            -1,
          );
          break;
        }
        case 3:
        case 5: {
          if (this.spawnPrevented) break;
          // Authentic TH08 tl op 3/5: random X across playfield [32..FIELD_W-32]
          const rx = 32 + Math.random() * (FIELD_W - 64);
          this.spawnEnemy(
            Number(a[0]),
            rx,
            Number(a[2]),
            Number(a[3]),
            Number(a[4]),
            0,
            Number(a[5] ?? 1000),
            false,
            -1,
          );
          break;
        }
        case 6: {
          this.clearStageForBossOrDialogue(ctx, true);
          this.msgSignals = 0;
          ctx.onStartMsg(Number(a[0] ?? 0));
          break;
        }
        case 7: {
          if (ctx.isDialogueActive()) {
            tl.waitingMsg = true;
            return;
          }
          break;
        }
        case 8: {
          const bossSlot = Math.round(Number(a[0] ?? 0));
          const eventId = Math.round(Number(a[1] ?? 1));
          const boss = this.getBossBySlot(bossSlot) ?? this.getActiveBoss();
          if (!ctx.isDialogueActive()) {
            ctx.onTriggerBossBgm();
          }
          if (boss) {
            const targetSub = boss.eventSubs[eventId];
            if (targetSub !== undefined && targetSub >= 0) {
              delete boss.eventSubs[eventId];
              this.transitionBossSub(boss, targetSub, ctx);
            }
          }
          break;
        }
        case 9:
          ctx.bullets.collectAllItems();
          break;
        case 10: {
          const slot = Math.round(Number(a[0] ?? 0));
          if (this.getBossBySlot(slot) !== null) {
            tl.waitingBossSlot = slot;
            return;
          }
          break;
        }
        case 11:
        case 12: {
          if (this.spawnPrevented) break;
          const sx = ins.op === 12 ? FIELD_W - Number(a[1]) : Number(a[1]);
          this.spawnEnemy(Number(a[0]), sx, Number(a[2]), Number(a[3]), Number(a[4]), Number(a[5] ?? 2), Number(a[6] ?? 1500), false, -1);
          break;
        }
        case 13: {
          // Authentic TH08 tl op 13: wait for sync signal channel `sig` (sent by tl op 14)!
          const sig = Math.round(Number(a[0] ?? 0));
          const pending = this.timelineSignals.get(sig) ?? 0;
          if (pending > 0) {
            this.timelineSignals.set(sig, pending - 1);
          } else {
            tl.waitingSignal = sig;
            return;
          }
          break;
        }
        case 14: {
          // Authentic TH08 tl op 14: broadcast/enqueue sync signal `sig` to wake waiting timeline!
          const sig = Math.round(Number(a[0] ?? 0));
          let wokeOne = false;
          for (const other of this.timelines) {
            if (other.active && other.id !== tl.id && other.waitingSignal === sig) {
              other.waitingSignal = -1;
              wokeOne = true;
            }
          }
          if (!wokeOne) {
            this.timelineSignals.set(sig, (this.timelineSignals.get(sig) ?? 0) + 1);
          }
          break;
        }
        case 16:
          tl.active = false;
          return;
      }
    }

    if (tl.cursor >= tl.instrs.length && tl.waitingBossSlot < 0 && !tl.waitingMsg && tl.waitingSignal < 0) {
      tl.active = false;
    }
  }

  private transitionBossSub(boss: EclEnemy, targetSub: number, ctx: EclContext): void {
    if (!this.ecl || targetSub < 0 || targetSub >= this.ecl.subs.length) return;
    this.killFamiliarsOf(boss.uid, ctx, true);
    this.clearBossLasers(boss.uid, ctx);
    ctx.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', true);

    boss.mainThread = {
      slot: -1,
      subId: targetSub,
      ip: 0,
      time: 0,
      wait: 0,
      regsI: boss.regsI,
      regsF: boss.regsF,
      callStack: [],
      active: true,
    };
    boss.bossTimer = 0;
    boss.asyncThreads = [];
    boss.varInterps = [];
    boss.exSlots = emptyExSlots();
    boss.autoFireInterval = 0;
    boss.autoFireTimer = 0;
    boss.noAutoFire = false;
    boss.rankSpeedBoost = 0;
    boss.rankCount1Boost = 0;
    boss.rankCount2Boost = 0;
    boss.moveDuration = 0;
    boss.circleActive = false;
    boss.speed = 0;
    boss.accel = 0;
    boss.angleVel = 0;
    boss.lifeThreshold = -1;
    boss.lifeThresholdSub = -1;
    boss.lifeThresholds = [];
    boss.timerThreshold = -1;
    boss.timerThresholdSub = -1;
    this.isLastSpellActive = false;
  }

  private clearBossLasers(ownerUid: number, ctx: EclContext): void {
    for (const l of ctx.bullets.lasers) {
      if (l.active && (ownerUid < 0 || l.ownerId === ownerUid)) {
        l.active = false;
      }
    }
  }

  spawnEnemy(
    subId: number,
    x: number,
    y: number,
    life: number,
    dropItem: number,
    dropExtra: number,
    scoreValue: number,
    isFamiliar: boolean,
    ownerBossUid: number,
    parent?: EclEnemy,
    followParent = false,
    followOffX = 0,
    followOffY = 0,
  ): EclEnemy | null {
    if (!this.ecl || subId < 0 || subId >= this.ecl.subs.length) return null;
    const hp = Math.max(1, life || 20);
    const regsI = new Int32Array(32);
    const regsF = new Float64Array(32);

    if (parent) {
      regsI.set(parent.regsI.subarray(0, 12), 0);
      regsF.set(parent.regsF.subarray(0, 10), 0);
      regsI.set(parent.regsI.subarray(20, 24), 24);
      regsF.set(parent.regsF.subarray(18, 22), 22);
    }

    const preBossSlot = this.bossSubSlotMap.get(subId);
    const isBoss = preBossSlot !== undefined;

    const e: EclEnemy = {
      uid: this.nextUid++,
      active: true,
      isBoss,
      isBossEntity: isBoss,
      bossSlot: preBossSlot ?? -1,
      bossTimer: 0,
      isFamiliar,
      followParent,
      followOffX,
      followOffY,
      ownerBossUid,
      x,
      y,
      prevX: x,
      prevY: y,
      z: 0,
      vx: 0,
      vy: 0,
      angle: Math.PI / 2,
      angleVel: 0,
      speed: 0,
      accel: 0,
      moveStartX: x,
      moveStartY: y,
      moveTargetX: x,
      moveTargetY: y,
      moveTimer: 0,
      moveDuration: 0,
      moveEase: 0,
      circleActive: false,
      circleTimer: 0,
      originX: x,
      originY: y,
      circleRadius: 0,
      circleRadiusVel: 0,
      circleAngle: 0,
      circleSpeed: 0,
      hasLimit: false,
      limitLeft: 24,
      limitTop: 24,
      limitRight: FIELD_W - 24,
      limitBottom: FIELD_H - 120,
      hitboxW: isFamiliar ? 22 : isBoss ? 44 : 24,
      hitboxH: isFamiliar ? 22 : isBoss ? 44 : 24,
      life: hp,
      maxLife: hp,
      lifeThreshold: -1,
      lifeThresholdSub: -1,
      lifeThresholds: [],
      timerThreshold: -1,
      timerThresholdSub: -1,
      interruptSub: -1,
      eventSubs: {},
      invuln: 0,
      flags: 0,
      pauseOnBomb: false,
      invulnOnBomb: false,
      dropItem,
      dropExtra,
      scoreValue: scoreValue || 1000,
      lastFrameDamage: 0,
      age: 0,
      anmFile: isBoss ? 'stage' : 'enemy',
      anmScript: 0,
      bossLivesRemaining: 1,
      regsI,
      regsF,
      mainThread: {
        slot: -1,
        subId,
        ip: 0,
        time: 0,
        wait: 0,
        regsI,
        regsF,
        callStack: [],
        active: true,
      },
      asyncThreads: [],
      varInterps: [],
      bulletCfg: {
        mode: 96,
        type: 1,
        color: 1,
        count1: 1,
        count2: 1,
        speed1: 2.5,
        speed2: 2.0,
        angle1: 0,
        angle2: 0.2,
        flags: 0,
        offsetX: 0,
        offsetY: 0,
        sfx: 6,
      },
      exSlots: emptyExSlots(),
      autoFireInterval: 0,
      autoFireTimer: 0,
      noAutoFire: false,
      noShootRadius: 32,
      laserId: 0,
      rankSpeedBoost: 0,
      rankCount1Boost: 0,
      rankCount2Boost: 0,
    };
    this.enemies.push(e);
    return e;
  }

  // Authentic TH08 damageEnemy:
  // - Per-frame damage cap = 70
  // - Durable Last Spells (op 176 + op 155) absorb shots (must be timed out)
  // - op 160 armor: Bosses take floor(dmg / 9), non-bosses are invulnerable (0 dmg)
  // - op 183: invulnerable during player bomb
  // - op 80 bit 5 (0x20): no-death clamp at 1 HP
  // - Non-bomb Familiar damage transfers 50% to root owner Boss!
  // - Preserves untriggered multi-slot op 133 lifeThresholds!
  damageEnemy(e: EclEnemy, dmg: number, ctx: EclContext, isBomb = false): boolean {
    if (!e.active || (e.flags & 0x0d) !== 0 || ctx.isDialogueActive()) return false;
    if (e.invulnOnBomb && ctx.playerBombActive) return false;
    // Authentic TH08: Durable Last Spells (e.g. Hourai Elixir / Imperishable Shooting) absorb player shots!
    if (e.isBoss && this.isLastSpellActive && this.spell.isTimeoutSpell) return false;

    // Authentic TH08 op 160 armor: non-boss invulnerable, boss takes dmg / 9!
    let scaledDmg = dmg;
    if (e.invuln > 0) {
      if (!e.isBoss && !e.isBossEntity) return false;
      scaledDmg = Math.max(1, Math.floor(dmg / 9));
    }

    // Authentic TH08 per-frame damage cap (70 max damage per enemy per frame!)
    const capRemain = Math.max(0, 70 - e.lastFrameDamage);
    if (capRemain <= 0) return false;
    const effectiveDmg = Math.min(capRemain, scaledDmg);
    e.life -= effectiveDmg;
    e.lastFrameDamage += effectiveDmg;

    // Authentic TH08: non-bomb hits on a Familiar transfer 50% damage to root Boss!
    if (e.isFamiliar && !isBomb && e.ownerBossUid >= 0) {
      let root = this.getEnemyByUid(e.ownerBossUid);
      let hops = 0;
      while (root && root.isFamiliar && root.ownerBossUid >= 0 && hops < 4) {
        root = this.getEnemyByUid(root.ownerBossUid);
        hops++;
      }
      if (root && (root.isBoss || root.isBossEntity)) {
        this.damageEnemy(root, Math.max(1, Math.floor(effectiveDmg * 0.5)), ctx, false);
      }
    }

    // Check multi-slot op 133 lifeThreshold (preserve untriggered slots like Reisen 6200 -> 3200!)
    let triggeredSlot = -1;
    let triggeredHp = -1;
    let triggeredSub = -1;
    for (let s = 0; s < e.lifeThresholds.length; s++) {
      const th = e.lifeThresholds[s];
      if (th && th.sub >= 0 && e.life <= th.hp && th.hp > triggeredHp) {
        triggeredSlot = s;
        triggeredHp = th.hp;
        triggeredSub = th.sub;
      }
    }
    if (triggeredSlot >= 0) {
      e.lifeThresholds[triggeredSlot] = null;
      // Lock HP at threshold so remaining bars aren't over-damaged
      if (e.life < triggeredHp) e.life = triggeredHp;
      this.syncPrimaryLifeThreshold(e);
      this.handleBossPhaseInterrupt(e, triggeredSub, true, false, ctx);
      return false;
    }

    // Authentic TH08 flags bit 5 (0x20): cannot die (clamped at 1 HP)
    if (e.life <= 0 && (e.flags & 0x20) !== 0) {
      e.life = 1;
      return false;
    }

    if (e.life <= 0) {
      if ((e.isBoss || e.isBossEntity) && e.interruptSub >= 0 && !this.lastSpellMode) {
        const nextSub = e.interruptSub;
        e.interruptSub = -1;
        this.handleBossPhaseInterrupt(e, nextSub, true, true, ctx);
        return false;
      }
      this.killEnemy(e, true, ctx);
      return true;
    }
    return false;
  }

  private syncPrimaryLifeThreshold(e: EclEnemy): void {
    let bestHp = -1;
    let bestSub = -1;
    for (const th of e.lifeThresholds) {
      if (th && th.sub >= 0 && th.hp > bestHp) {
        bestHp = th.hp;
        bestSub = th.sub;
      }
    }
    e.lifeThreshold = bestHp;
    e.lifeThresholdSub = bestSub;
  }

  private handleBossPhaseInterrupt(
    e: EclEnemy,
    targetSub: number,
    defeatedByDamage: boolean,
    wasDeathInterrupt: boolean,
    ctx: EclContext,
  ): void {
    if (this.spell.active && e.isBoss) {
      const captured = (defeatedByDamage || this.spell.isTimeoutSpell) && !this.spell.failed;
      this.lastSpellCapturedFlag = captured ? 1 : 0;
      ctx.onSpellEnded({ ...this.spell }, captured);
      this.spell.active = false;
    }
    this.isLastSpellActive = false;
    ctx.onMystiaBlindness(false);
    this.clearBossLasers(e.uid, ctx);
    this.killFamiliarsOf(e.uid, ctx, true);
    ctx.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', true);
    ctx.audio.playSfx('se_enep01', 0.95, 100);
    ctx.bullets.spawnBurst(e.x, e.y, '#f5d0fe', 26, true);

    for (let k = 0; k < 6; k++) {
      ctx.bullets.spawnItem(
        k % 2 === 0 ? 'point' : 'power',
        e.x + (Math.random() - 0.5) * 60,
        e.y + (Math.random() - 0.5) * 30,
      );
    }

    if (this.ecl && targetSub >= 0 && targetSub < this.ecl.subs.length) {
      // If a Non-Spell timed out into its Spell Card while a lifeThreshold was uncrossed, clamp HP to threshold
      if (!defeatedByDamage && !wasDeathInterrupt) {
        let pendingThresholdHp = -1;
        for (let s = 0; s < e.lifeThresholds.length; s++) {
          const th = e.lifeThresholds[s];
          if (th && th.sub === targetSub && th.hp > pendingThresholdHp) {
            pendingThresholdHp = th.hp;
            e.lifeThresholds[s] = null;
          }
        }
        if (pendingThresholdHp > 0 && e.life > pendingThresholdHp) {
          e.life = pendingThresholdHp;
        }
      }

      e.mainThread = {
        slot: -1,
        subId: targetSub,
        ip: 0,
        time: 0,
        wait: 0,
        regsI: e.regsI,
        regsF: e.regsF,
        callStack: [],
        active: true,
      };
      e.bossTimer = 0;
      e.asyncThreads = [];
      e.varInterps = [];
      e.exSlots = emptyExSlots();
      e.autoFireInterval = 0;
      e.autoFireTimer = 0;
      e.noAutoFire = false;
      e.rankSpeedBoost = 0;
      e.rankCount1Boost = 0;
      e.rankCount2Boost = 0;
      e.moveDuration = 0;
      e.circleActive = false;
      e.speed = 0;
      e.accel = 0;
      e.angleVel = 0;
      // Preserve untriggered lifeThresholds slots (only reset on death interrupt)!
      if (wasDeathInterrupt) {
        e.lifeThresholds = [];
        e.lifeThreshold = -1;
        e.lifeThresholdSub = -1;
      } else {
        this.syncPrimaryLifeThreshold(e);
      }
      e.timerThreshold = -1;
      e.timerThresholdSub = -1;
      if (wasDeathInterrupt && e.life <= 0) {
        e.life = 1;
      }
    } else {
      this.killEnemy(e, true, ctx);
    }
  }

  private killFamiliarsOf(ownerUid: number, ctx: EclContext, spawnOrbs: boolean): void {
    for (const f of this.enemies) {
      if (!f.active || f.isBoss || f.isBossEntity) continue;
      if (ownerUid < 0 ? f.isFamiliar : f.ownerBossUid === ownerUid) {
        f.active = false;
        ctx.bullets.spawnBurst(f.x, f.y, '#93c5fd', 8);
        // Authentic TH08: Familiar chain explosion cancels nearby bullets into Time Orbs!
        if (spawnOrbs && f.isFamiliar) {
          ctx.bullets.cancelBullets(true, f.x, f.y, 76, 'time_orb', false);
          ctx.bullets.spawnItem('time_orb', f.x, f.y);
        }
      }
    }
  }

  private killEnemy(e: EclEnemy, byPlayer: boolean, ctx: EclContext): void {
    e.active = false;
    this.clearBossLasers(e.uid, ctx);
    if (byPlayer) {
      ctx.audio.playSfx(e.isBoss ? 'se_enep01' : 'se_enep00', e.isBoss ? 1.0 : 0.45, 50);
      ctx.bullets.spawnBurst(e.x, e.y, e.isBoss ? '#f472b6' : '#a5b4fc', e.isBoss ? 36 : 10, e.isBoss);
      this.spawnEnemyDrops(e, ctx);
      // Authentic TH08: killing an enemy chain-explodes its owned familiars & cancels nearby bullets into Time Orbs!
      this.killFamiliarsOf(e.uid, ctx, true);
      if (e.isBoss) {
        if (this.spell.active) {
          const captured = !this.spell.failed;
          this.lastSpellCapturedFlag = captured ? 1 : 0;
          ctx.onSpellEnded({ ...this.spell }, captured);
          this.spell.active = false;
        }
        this.isLastSpellActive = false;
        ctx.onMystiaBlindness(false);
        ctx.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', true);
        ctx.onBossDefeated(e.x, e.y);
      }
    }
  }

  private spawnEnemyDrops(e: EclEnemy, ctx: EclContext): void {
    const mapDrop = (id: number): ItemKind | null => {
      switch (id) {
        case 0: return 'power';
        case 1: return 'point';
        case 2: return 'big_power';
        case 3: return 'bomb';
        case 4: return 'full_power';
        case 5: return 'one_up';
        case 6: return 'star';
        case 7: return 'time_orb';
        default: return null;
      }
    };
    const main = mapDrop(e.dropItem);
    if (main) {
      ctx.bullets.spawnItem(main, e.x, e.y);
    } else if (e.dropItem === -2) {
      ctx.bullets.spawnItem(ctx.playerIsYoukai ? 'time_orb' : 'power', e.x, e.y);
    }
    if (e.isFamiliar) {
      ctx.bullets.spawnItem('time_orb', e.x, e.y);
    }
    for (let i = 0; i < Math.min(8, e.dropExtra); i++) {
      ctx.bullets.spawnItem(
        i % 2 === 0 ? 'point' : 'power',
        e.x + (Math.random() - 0.5) * 44,
        e.y + (Math.random() - 0.5) * 32,
      );
    }
  }

  private updateEnemy(e: EclEnemy, ctx: EclContext, dialogueOnly: boolean): void {
    // Authentic TH08 op 173: pause enemy action during player bomb if set
    if (!dialogueOnly && e.pauseOnBomb && ctx.playerBombActive) {
      return;
    }

    e.age++;
    e.prevX = e.x;
    e.prevY = e.y;
    e.lastFrameDamage = 0;

    if (!dialogueOnly) {
      e.bossTimer++;
      if (e.invuln > 0) e.invuln--;
    }

    // Update op 36 variable interpolators (Hermite / eased curves!)
    if (!dialogueOnly && e.varInterps.length > 0) {
      for (let i = e.varInterps.length - 1; i >= 0; i--) {
        const vi = e.varInterps[i];
        vi.timer++;
        const t = Math.min(1, vi.timer / Math.max(1, vi.duration));
        let val: number;
        if (vi.mode === 7) {
          // Cubic Hermite interpolation
          const t2 = t * t;
          const t3 = t2 * t;
          val =
            (2 * t3 - 3 * t2 + 1) * vi.startVal +
            (t3 - 2 * t2 + t) * vi.c1 +
            (-2 * t3 + 3 * t2) * vi.endVal +
            (t3 - t2) * vi.c2;
        } else {
          const et = vi.mode === 1 || vi.mode === 4 ? 1 - (1 - t) * (1 - t) : vi.mode === 2 ? t * t : t;
          val = vi.startVal + (vi.endVal - vi.startVal) * et;
        }
        this.setVar(e, e.mainThread, vi.varId, val);
        if (vi.timer >= vi.duration) {
          e.varInterps.splice(i, 1);
        }
      }
    }

    if (!dialogueOnly && e.timerThreshold >= 0 && e.bossTimer >= e.timerThreshold && e.timerThresholdSub >= 0) {
      const targetSub = e.timerThresholdSub;
      e.timerThreshold = -1;
      e.timerThresholdSub = -1;
      if (this.lastSpellMode) {
        if (this.spell.active && e.isBoss) {
          const captured = this.spell.isTimeoutSpell && !this.spell.failed;
          this.lastSpellCapturedFlag = captured ? 1 : 0;
          ctx.onSpellEnded({ ...this.spell }, captured);
          this.spell.active = false;
        }
        this.isLastSpellActive = false;
        this.clearBossLasers(e.uid, ctx);
        this.killFamiliarsOf(e.uid, ctx, false);
        ctx.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', true);
        e.active = false;
        return;
      }
      this.handleBossPhaseInterrupt(e, targetSub, false, false, ctx);
    }

    this.stepThread(e, e.mainThread, ctx, dialogueOnly);

    if (!dialogueOnly) {
      for (let i = e.asyncThreads.length - 1; i >= 0; i--) {
        const th = e.asyncThreads[i];
        if (!th.active) {
          e.asyncThreads.splice(i, 1);
          continue;
        }
        this.stepThread(e, th, ctx, false);
      }
    }

    if (!e.active) return;

    if (!dialogueOnly && e.autoFireInterval > 0 && !e.noAutoFire) {
      e.autoFireTimer--;
      if (e.autoFireTimer <= 0) {
        e.autoFireTimer = e.autoFireInterval;
        this.fireBulletConfig(e, ctx);
      }
    }

    // Authentic TH08 op 92: parent-following Familiar tracks owner position!
    if (e.followParent && e.ownerBossUid >= 0) {
      const parent = this.getEnemyByUid(e.ownerBossUid);
      if (parent && parent.active) {
        e.x = parent.x + e.followOffX;
        e.y = parent.y + e.followOffY;
      } else {
        e.followParent = false;
      }
    } else if (e.moveDuration > 0 && e.moveTimer < e.moveDuration) {
      e.moveTimer++;
      let t = e.moveTimer / e.moveDuration;
      if (e.moveEase === 1 || e.moveEase === 4) {
        t = 1 - (1 - t) * (1 - t);
      } else if (e.moveEase === 2) {
        t = t * t;
      } else if (e.moveEase === 3) {
        t = t * t * (3 - 2 * t);
      }
      e.x = e.moveStartX + (e.moveTargetX - e.moveStartX) * t;
      e.y = e.moveStartY + (e.moveTargetY - e.moveStartY) * t;
      if (e.moveTimer >= e.moveDuration) {
        e.moveDuration = 0;
        e.speed = 0;
      }
    } else if (e.circleActive) {
      const oldX = e.x;
      const oldY = e.y;
      e.circleAngle += e.circleSpeed;
      // Authentic TH08: allow signed radius (no Math.max(0,...))!
      e.circleRadius += e.circleRadiusVel;
      e.x = e.originX + Math.cos(e.circleAngle) * e.circleRadius;
      e.y = e.originY + Math.sin(e.circleAngle) * e.circleRadius;
      if (e.circleTimer > 0) {
        e.circleTimer--;
        if (e.circleTimer === 0) {
          e.circleActive = false;
          // Preserve final tangential velocity cleanly on circle end
          const dx = e.x - oldX;
          const dy = e.y - oldY;
          e.speed = Math.hypot(dx, dy);
          if (e.speed > 1e-4) e.angle = Math.atan2(dy, dx);
        }
      }
    } else {
      e.angle += e.angleVel;
      e.speed += e.accel;
      e.vx = Math.cos(e.angle) * e.speed;
      e.vy = Math.sin(e.angle) * e.speed;
      e.x += e.vx;
      e.y += e.vy;
    }

    if (e.hasLimit) {
      e.x = Math.max(e.limitLeft, Math.min(e.limitRight, e.x));
      e.y = Math.max(e.limitTop, Math.min(e.limitBottom, e.y));
    }

    // Authentic TH08 flags bit 4 (0x10): keep offscreen (do not despawn!)
    if (
      !e.isBoss &&
      !e.isBossEntity &&
      (e.flags & 0x10) === 0 &&
      e.age > 90 &&
      (e.x < -80 || e.x > FIELD_W + 80 || e.y < -100 || e.y > FIELD_H + 80)
    ) {
      e.active = false;
    }
  }

  private stepThread(e: EclEnemy, th: EclThread, ctx: EclContext, dialogueOnly: boolean): void {
    if (!this.ecl || !th.active) return;
    if (th.wait > 0) {
      th.wait--;
      return;
    }

    let ops = 0;
    while (ops < 64 && e.active && th.active) {
      const sub = this.ecl.subs[th.subId];
      if (!sub) {
        th.active = false;
        return;
      }
      if (th.ip >= sub.length) {
        if (th.callStack.length > 0) {
          this.popCallFrame(th);
          continue;
        }
        break;
      }
      const ins = sub[th.ip];
      if (ins.t > th.time) break;
      if (dialogueOnly && ((ins.op >= 90 && ins.op <= 121) || ins.op === 122)) {
        break;
      }
      th.ip++;
      ops++;

      if (!this.matchesRank(ins.rm, ctx.diff, ctx.playerIsYoukai)) continue;

      const stop = this.execInstr(e, th, ins, ctx);
      if (stop) return;
    }

    th.time++;
    const curSub = this.ecl.subs[th.subId];
    if (!curSub || th.ip >= curSub.length) {
      if (th.callStack.length > 0) {
        this.popCallFrame(th);
      } else {
        th.active = false;
      }
    }
  }

  private popCallFrame(th: EclThread): void {
    const ret = th.callStack.pop()!;
    th.subId = ret.subId;
    th.ip = ret.ip;
    th.time = ret.time;
    // Restore caller local registers (I0..I15, F0..F11), preserving returned arg slots
    th.regsI.set(ret.regsI.subarray(0, 20), 0);
    th.regsF.set(ret.regsF.subarray(0, 18), 0);
  }

  private readArg(e: EclEnemy, th: EclThread, ins: EclSubInstr, idx: number, ctx: EclContext): number {
    const raw = Number(ins.a[idx] ?? 0);
    const isVar = ((ins.pm >> idx) & 1) !== 0;
    if (!isVar) return raw;
    return this.getVar(e, th, Math.round(raw), ctx);
  }

  private getVar(e: EclEnemy, th: EclThread, id: number, ctx: EclContext): number {
    const rI = th.regsI;
    const rF = th.regsF;
    if (id >= 10000 && id <= 10003) return rI[id - 10000];
    if (id >= 10036 && id <= 10039) return rI[4 + (id - 10036)];
    if (id >= 10004 && id <= 10007) return rI[8 + (id - 10004)];
    if (id >= 10008 && id <= 10015) return rI[12 + (id - 10008)];
    if (id >= 10016 && id <= 10023) return rF[id - 10016];
    if (id === 10094) return rF[8];
    if (id === 10095) return rF[9];
    if (id === 10030) return rF[10];
    if (id === 10031) return rF[11];
    if (id >= 10024 && id <= 10029) return rF[12 + (id - 10024)];
    if (id >= 10053 && id <= 10056) return rI[24 + (id - 10053)];
    if (id >= 10061 && id <= 10064) return rI[20 + (id - 10061)];
    if (id >= 10057 && id <= 10060) return rF[22 + (id - 10057)];
    if (id >= 10065 && id <= 10068) return rF[18 + (id - 10065)];

    switch (id) {
      case 10032: return Math.floor(Math.random() * 0x7fffffff);
      case 10033: return Math.random();
      case 10035: return Math.random() * 2 - 1;
      case 10040: return ctx.diff;
      case 10041: return 16 + ctx.diff * 8;
      case 10042: return e.x;
      case 10043: return e.y;
      case 10044: return e.z;
      case 10045: return ctx.playerX;
      case 10046: return ctx.playerY;
      case 10047: return 0;
      case 10048: return Math.atan2(ctx.playerY - e.y, ctx.playerX - e.x);
      case 10049: return th.time;
      case 10050: return Math.hypot(ctx.playerX - e.x, ctx.playerY - e.y);
      case 10051: return e.life;
      case 10052: return 0;
      case 10069: return e.angle;
      case 10070: return e.angleVel;
      case 10071: return e.speed;
      case 10072: return e.accel;
      case 10073: return e.circleRadius;
      case 10074: return e.originX;
      case 10075: return e.originY;
      case 10076: return 0;
      case 10077: return e.circleAngle;
      case 10078: return e.circleSpeed;
      // Authentic TH08 10079/10080: relative delta to move target
      case 10079: return e.moveTargetX - e.x;
      case 10080: return e.moveTargetY - e.y;
      case 10081: return 0;
      case 10082: return (Math.random() * 2 - 1) * Math.PI;
      case 10083: return e.lastFrameDamage;
      case 10084: return e.bossSlot;
      // Authentic TH08 10085/10086: previous frame displacement
      case 10085: return e.x - e.prevX;
      case 10086: return e.y - e.prevY;
      case 10088: return e.lifeThresholds[0]?.hp ?? e.lifeThreshold;
      case 10089: return e.lifeThresholds[1]?.hp ?? -1;
      case 10092: return e.dropItem;
      case 10093: return e.scoreValue;
      // Authentic TH08 10096: active familiars in THIS enemy's familiar chain
      case 10096: {
        const owner = e.isFamiliar && e.ownerBossUid >= 0 ? e.ownerBossUid : e.uid;
        let cnt = 0;
        for (const x of this.enemies) {
          if (x.active && x.isFamiliar && x.ownerBossUid === owner) cnt++;
        }
        return cnt;
      }
      case 10097: return ctx.playerIsYoukai ? 1 : 0;
      case 10098: return ctx.timeQuotaMet ? 2 : 0;
      case 10099: return this.spell.active ? (this.spell.failed ? 0 : 1) : this.lastSpellCapturedFlag;
      case 10100: return e.timerThreshold > 0 ? Math.max(0, e.timerThreshold - e.bossTimer) : this.spell.timerFrames;
      default: return 0;
    }
  }

  private setVar(e: EclEnemy, th: EclThread, id: number, val: number): void {
    const iv = Math.trunc(val);
    const rI = th.regsI;
    const rF = th.regsF;
    if (id >= 10000 && id <= 10003) { rI[id - 10000] = iv; return; }
    if (id >= 10036 && id <= 10039) { rI[4 + (id - 10036)] = iv; return; }
    if (id >= 10004 && id <= 10007) { rI[8 + (id - 10004)] = iv; return; }
    if (id >= 10008 && id <= 10015) { rI[12 + (id - 10008)] = iv; return; }
    if (id >= 10016 && id <= 10023) { rF[id - 10016] = val; return; }
    if (id === 10094) { rF[8] = val; return; }
    if (id === 10095) { rF[9] = val; return; }
    if (id === 10030) { rF[10] = val; return; }
    if (id === 10031) { rF[11] = val; return; }
    if (id >= 10024 && id <= 10029) { rF[12 + (id - 10024)] = val; return; }
    if (id >= 10053 && id <= 10056) { rI[24 + (id - 10053)] = iv; return; }
    if (id >= 10061 && id <= 10064) { rI[20 + (id - 10061)] = iv; return; }
    if (id >= 10057 && id <= 10060) { rF[22 + (id - 10057)] = val; return; }
    if (id >= 10065 && id <= 10068) { rF[18 + (id - 10065)] = val; return; }

    switch (id) {
      case 10042: e.x = val; break;
      case 10043: e.y = val; break;
      case 10044: e.z = val; break;
      case 10051: e.life = iv; break;
      case 10069: e.angle = val; break;
      case 10070: e.angleVel = val; break;
      case 10071: e.speed = val; break;
      case 10072: e.accel = val; break;
      case 10073: e.circleRadius = val; break;
      case 10074: e.originX = val; break;
      case 10075: e.originY = val; break;
      case 10077: e.circleAngle = val; break;
      case 10078: e.circleSpeed = val; break;
      case 10079: e.moveTargetX = e.x + val; break;
      case 10080: e.moveTargetY = e.y + val; break;
      case 10092: e.dropItem = iv; break;
      case 10093: e.scoreValue = iv; break;
    }
  }

  private execInstr(e: EclEnemy, th: EclThread, ins: EclSubInstr, ctx: EclContext): boolean {
    const a = ins.a;
    const arg = (i: number) => this.readArg(e, th, ins, i, ctx);
    const dst = () => Math.round(Number(a[0] ?? 0));

    switch (ins.op) {
      case 0:
      case 3:
      case 84:
      case 85:
        break;
      case 1:
        if (th === e.mainThread) {
          if (e.isBoss && this.spell.active) {
            ctx.onSpellEnded({ ...this.spell }, false);
            this.spell.active = false;
          }
          this.clearBossLasers(e.uid, ctx);
          e.active = false;
        } else {
          th.active = false;
        }
        return true;
      case 2:
        th.wait = Math.max(0, Math.round(arg(0)));
        return true;
      case 4:
        th.time = Math.round(arg(0));
        th.ip = Math.max(0, Math.round(Number(a[1] ?? 0)));
        break;
      case 5: {
        const cid = Math.round(Number(a[2] ?? 0));
        const cur = this.getVar(e, th, cid, ctx) - 1;
        this.setVar(e, th, cid, cur);
        if (cur > 0) {
          th.time = Math.round(arg(0));
          th.ip = Math.max(0, Math.round(Number(a[1] ?? 0)));
        }
        break;
      }
      case 6:
      case 7:
        this.setVar(e, th, dst(), arg(1));
        break;
      case 8:
      case 9:
        this.setVar(e, th, dst(), (Math.random() < 0.5 ? -1 : 1) * arg(1));
        break;
      case 10: case 15: this.setVar(e, th, dst(), this.getVar(e, th, dst(), ctx) + arg(1)); break;
      case 11: case 16: this.setVar(e, th, dst(), this.getVar(e, th, dst(), ctx) - arg(1)); break;
      case 12: case 17: this.setVar(e, th, dst(), this.getVar(e, th, dst(), ctx) * arg(1)); break;
      case 13: case 18: {
        const d = arg(1);
        this.setVar(e, th, dst(), Math.abs(d) > 1e-6 ? this.getVar(e, th, dst(), ctx) / d : 0);
        break;
      }
      case 14: case 19: {
        const d = arg(1);
        this.setVar(e, th, dst(), Math.abs(d) > 1e-6 ? this.getVar(e, th, dst(), ctx) % d : 0);
        break;
      }
      case 20: case 25: this.setVar(e, th, dst(), arg(1) + arg(2)); break;
      case 21: case 26: this.setVar(e, th, dst(), arg(1) - arg(2)); break;
      case 22: case 27: this.setVar(e, th, dst(), arg(1) * arg(2)); break;
      case 23: case 28: {
        const d = arg(2);
        this.setVar(e, th, dst(), Math.abs(d) > 1e-6 ? arg(1) / d : 0);
        break;
      }
      case 24: case 29: {
        const d = arg(2);
        this.setVar(e, th, dst(), Math.abs(d) > 1e-6 ? arg(1) % d : 0);
        break;
      }
      case 30: this.setVar(e, th, dst(), this.getVar(e, th, dst(), ctx) + 1); break;
      case 31: this.setVar(e, th, dst(), this.getVar(e, th, dst(), ctx) - 1); break;
      case 32: this.setVar(e, th, dst(), Math.sin(arg(1))); break;
      case 33: this.setVar(e, th, dst(), Math.cos(arg(1))); break;
      case 34:
        this.setVar(e, th, dst(), Math.atan2(arg(4) - arg(2), arg(3) - arg(1)));
        break;
      case 36: {
        // Authentic TH08 op 36: variable / Hermite interpolation!
        const varId = dst();
        const duration = Math.max(1, Math.round(arg(1)));
        const mode = Math.round(arg(2));
        const startVal = arg(4);
        const endVal = arg(5);
        const c1 = arg(6);
        const c2 = arg(7);
        const existing = e.varInterps.findIndex((v) => v.varId === varId);
        if (existing !== -1) e.varInterps.splice(existing, 1);
        e.varInterps.push({ varId, mode, timer: 0, duration, startVal, endVal, c1, c2 });
        break;
      }
      case 37: {
        let v = this.getVar(e, th, dst(), ctx);
        while (v > Math.PI) v -= Math.PI * 2;
        while (v < -Math.PI) v += Math.PI * 2;
        this.setVar(e, th, dst(), v);
        break;
      }
      case 38: {
        const ang = arg(2);
        const rad = arg(3);
        this.setVar(e, th, Math.round(Number(a[0])), Math.cos(ang) * rad);
        this.setVar(e, th, Math.round(Number(a[1])), Math.sin(ang) * rad);
        break;
      }
      case 39:
        this.setVar(e, th, dst(), Math.hypot(arg(3) - arg(1), arg(4) - arg(2)));
        break;

      case 40: case 41: if (arg(0) === arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;
      case 42: case 43: if (arg(0) !== arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;
      case 44: case 45: if (arg(0) < arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;
      case 46: case 47: if (arg(0) <= arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;
      case 48: case 49: if (arg(0) > arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;
      case 50: case 51: if (arg(0) >= arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;

      case 52: {
        // Authentic TH08 op 52 call: save full register context & copy call args 10061..10068 -> 10053..10060!
        const target = Math.round(arg(0));
        if (this.ecl && target >= 0 && target < this.ecl.subs.length && th.callStack.length < 16) {
          th.callStack.push({
            subId: th.subId,
            ip: th.ip,
            time: th.time,
            regsI: new Int32Array(th.regsI),
            regsF: new Float64Array(th.regsF),
          });
          th.regsI.set(th.regsI.subarray(20, 24), 24);
          th.regsF.set(th.regsF.subarray(18, 22), 22);
          th.subId = target;
          th.ip = 0;
          th.time = 0;
        }
        break;
      }
      case 53: {
        if (th.callStack.length > 0) {
          this.popCallFrame(th);
        } else {
          th.active = false;
          return true;
        }
        break;
      }

      case 54: case 55: case 56: case 57:
        e.anmFile = 'enemy';
        e.anmScript = Math.max(0, Math.round(arg(0)));
        break;
      case 58: case 59: case 60: case 61:
        e.anmFile = 'stage';
        e.anmScript = Math.max(0, Math.round(arg(0)));
        break;

      case 63:
        e.x = arg(0);
        e.y = arg(1);
        e.moveDuration = 0;
        e.circleActive = false;
        break;
      case 64:
        e.moveStartX = e.x;
        e.moveStartY = e.y;
        e.moveTargetX = arg(2);
        e.moveTargetY = arg(3);
        e.moveDuration = Math.max(1, Math.round(arg(0)));
        e.moveTimer = 0;
        e.moveEase = Math.round(arg(1));
        e.circleActive = false;
        break;
      case 65:
        e.angle = arg(0);
        e.speed = arg(1);
        e.moveDuration = 0;
        e.circleActive = false;
        break;
      case 66: {
        // Authentic TH08 op 66: displacement = speed * duration (no artificial 0.55 scaling!)
        const dur = Math.max(1, Math.round(arg(0)));
        const ease = Math.round(arg(1));
        const ang = arg(2);
        const spd = arg(3);
        const totalDist = spd * dur;
        e.moveStartX = e.x;
        e.moveStartY = e.y;
        e.moveTargetX = e.x + Math.cos(ang) * totalDist;
        e.moveTargetY = e.y + Math.sin(ang) * totalDist;
        e.moveDuration = dur;
        e.moveTimer = 0;
        e.moveEase = ease;
        e.circleActive = false;
        break;
      }
      case 67:
      case 178: {
        // Authentic TH08 op 67/178: player- & boundary-aware random boss movement!
        const dur = Math.max(1, Math.round(arg(0)));
        const ease = Math.round(arg(1));
        const spd = Math.abs(arg(2)) || 1.2;
        const dist = spd * dur;
        const left = e.hasLimit ? e.limitLeft : 48;
        const right = e.hasLimit ? e.limitRight : FIELD_W - 48;
        const top = e.hasLimit ? e.limitTop : 48;
        const bot = e.hasLimit ? e.limitBottom : 175;
        let tx = e.x;
        let ty = e.y;
        const preferRight = ctx.playerX > e.x ? 1 : -1;
        for (let tries = 0; tries < 16; tries++) {
          const baseAng = tries < 8 ? (preferRight > 0 ? 0 : Math.PI) : Math.random() * Math.PI * 2;
          const ang = baseAng + (Math.random() - 0.5) * 1.8;
          const cx = e.x + Math.cos(ang) * dist;
          const cy = e.y + Math.sin(ang) * dist * 0.65;
          if (cx >= left && cx <= right && cy >= top && cy <= bot) {
            tx = cx;
            ty = cy;
            break;
          }
        }
        tx = Math.max(left, Math.min(right, tx));
        ty = Math.max(top, Math.min(bot, ty));
        e.moveStartX = e.x;
        e.moveStartY = e.y;
        e.moveTargetX = tx;
        e.moveTargetY = ty;
        e.moveDuration = dur;
        e.moveTimer = 0;
        e.moveEase = ease;
        e.circleActive = false;
        break;
      }
      case 68:
        e.x += arg(0);
        e.y += arg(1);
        break;
      case 69:
        e.moveStartX = e.x;
        e.moveStartY = e.y;
        e.moveTargetX = e.x + arg(2);
        e.moveTargetY = e.y + arg(3);
        e.moveDuration = Math.max(1, Math.round(arg(0)));
        e.moveTimer = 0;
        e.moveEase = Math.round(arg(1));
        e.circleActive = false;
        break;
      case 70: e.angleVel = arg(0); break;
      case 71: e.accel = arg(0); break;
      case 72:
        e.circleActive = true;
        e.moveDuration = 0;
        e.circleTimer = Math.max(0, Math.round(arg(0)));
        e.originX = arg(1);
        e.originY = arg(2);
        e.circleAngle = arg(3);
        e.circleSpeed = arg(4);
        e.circleRadius = arg(5);
        e.circleRadiusVel = arg(6);
        break;
      case 73:
        e.circleActive = true;
        e.moveDuration = 0;
        e.circleTimer = Math.max(0, Math.round(arg(0)));
        e.originX = e.x;
        e.originY = e.y;
        e.circleAngle = arg(1);
        e.circleSpeed = arg(2);
        e.circleRadius = 0;
        e.circleRadiusVel = arg(3);
        break;
      case 74:
        e.circleActive = true;
        e.circleTimer = Math.max(0, Math.round(arg(0)));
        e.circleSpeed = arg(1);
        e.circleRadiusVel = arg(2);
        break;
      case 75:
        e.hasLimit = true;
        e.limitLeft = Math.max(24, Math.min(FIELD_W - 24, arg(0)));
        e.limitTop = Math.max(24, Math.min(FIELD_H - 60, arg(1)));
        e.limitRight = Math.max(e.limitLeft + 20, Math.min(FIELD_W - 24, arg(2)));
        e.limitBottom = Math.max(e.limitTop + 20, Math.min(FIELD_H - 60, arg(3)));
        break;
      case 76:
        e.hasLimit = false;
        break;

      case 77:
        e.hitboxW = Math.max(12, arg(0));
        e.hitboxH = Math.max(12, arg(1));
        break;
      case 80: e.flags |= Math.round(arg(0)); break;
      case 81: e.flags &= ~Math.round(arg(0)); break;
      case 82:
        // Authentic TH08 op 82: set no-shoot radius around player (default 32, can be 0 or 48)
        e.noShootRadius = Math.max(0, arg(0));
        break;

      case 86: {
        // op 86: write boss variable
        const bossSlot = a.length >= 3 ? Math.round(arg(2)) : 0;
        const boss = this.getBossBySlot(bossSlot) ?? this.getActiveBoss();
        if (boss) this.setVar(boss, boss.mainThread, Math.round(Number(a[0])), arg(1));
        break;
      }
      case 87: {
        // Authentic TH08 op 87: READ variable `a[1]` from Boss `a[2]` into `e`'s `a[0]`!
        const bossSlot = a.length >= 3 ? Math.round(arg(2)) : 0;
        const boss = this.getBossBySlot(bossSlot) ?? this.getActiveBoss();
        if (boss) {
          const val = this.getVar(boss, boss.mainThread, Math.round(Number(a[1])), ctx);
          this.setVar(e, th, dst(), val);
        }
        break;
      }
      case 88: {
        // Authentic TH08 op 88: call sub `a[1]` in Boss `a[0]`'s context!
        const bossSlot = Math.round(arg(0));
        const subId = Math.round(arg(1));
        const boss = this.getBossBySlot(bossSlot) ?? this.getActiveBoss();
        if (boss && this.ecl && subId >= 0 && subId < this.ecl.subs.length) {
          this.startAsyncThread(boss, 7, subId);
        }
        break;
      }

      case 90:
      case 91:
      case 92: {
        const subId = Math.round(arg(0));
        const offX = arg(1);
        const offY = arg(2);
        const fx = ins.op === 90 ? offX : e.x + offX;
        const fy = ins.op === 90 ? offY : e.y + offY;
        const life = Math.max(20, Math.round(arg(3)));
        const follow = ins.op === 92;
        this.spawnEnemy(
          subId,
          fx,
          fy,
          life,
          Math.round(arg(4)),
          0,
          Math.round(arg(5)),
          true,
          e.uid,
          e,
          follow,
          follow ? offX : 0,
          follow ? offY : 0,
        );
        break;
      }
      case 93:
      case 94: {
        const subId = Math.round(arg(0));
        const ex = ins.op === 93 ? arg(1) : e.x + arg(1);
        const ey = ins.op === 93 ? arg(2) : e.y + arg(2);
        this.spawnEnemy(subId, ex, ey, Math.max(10, Math.round(arg(4))), Math.round(arg(5)), 0, Math.round(arg(6)), false, e.uid, e);
        break;
      }
      case 95:
        this.killFamiliarsOf(e.uid, ctx, true);
        break;

      case 96: case 97: case 98: case 99: case 100: case 101: case 102: case 103: case 104: {
        e.bulletCfg.mode = ins.op;
        e.bulletCfg.type = Math.round(arg(0));
        e.bulletCfg.color = Math.round(arg(1));
        // Authentic TH08 limits: up to 80 ways x 32 layers!
        e.bulletCfg.count1 = Math.max(1, Math.min(80, Math.round(arg(2) + e.rankCount1Boost)));
        e.bulletCfg.count2 = Math.max(1, Math.min(32, Math.round(arg(3) + e.rankCount2Boost)));
        e.bulletCfg.speed1 = arg(4);
        e.bulletCfg.speed2 = arg(5);
        e.bulletCfg.angle1 = arg(6);
        e.bulletCfg.angle2 = arg(7);
        e.bulletCfg.flags = Math.round(arg(8));
        if (!e.noAutoFire) {
          this.fireBulletConfig(e, ctx);
        }
        break;
      }
      case 105:
        e.autoFireInterval = Math.max(0, Math.round(arg(0)));
        e.autoFireTimer = e.autoFireInterval;
        break;
      case 106: {
        // Authentic TH08 op 106: set autoFire interval with random initial phase!
        const iv = Math.max(0, Math.round(arg(0)));
        e.autoFireInterval = iv;
        e.autoFireTimer = iv > 1 ? 1 + Math.floor(Math.random() * iv) : iv;
        break;
      }
      case 107:
        e.noAutoFire = true;
        break;
      case 108:
        e.noAutoFire = false;
        break;
      case 109:
        this.fireBulletConfig(e, ctx);
        break;
      case 110:
        e.bulletCfg.offsetX = arg(0);
        e.bulletCfg.offsetY = arg(1);
        break;
      case 111: {
        // Authentic TH08 18-slot etEx (0..17)!
        const slotIdx = Math.max(0, Math.min(EX_SLOT_COUNT - 1, Math.round(arg(0))));
        e.exSlots[slotIdx] = {
          flag: Math.round(arg(1)),
          a: Math.round(arg(2)),
          b: Math.round(arg(3)),
          c: Math.round(arg(4)),
          r: arg(5),
          s: arg(6),
        };
        break;
      }
      case 112:
        // Authentic TH08 op 112: full-screen bullet & laser cancel to items!
        ctx.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', true);
        break;
      case 113:
        e.bulletCfg.sfx = Math.round(arg(0));
        break;

      case 114:
      case 115: {
        const color = Math.round(arg(1));
        const baseAng = ins.op === 115 ? Math.atan2(ctx.playerY - e.y, ctx.playerX - e.x) + arg(2) : arg(2);
        const speed = Math.max(0, arg(3));
        const startOffset = Math.max(0, arg(4));
        const endLen = Math.abs(arg(6)) || Math.abs(arg(5)) || 380;
        const width = Math.max(4, Math.min(48, Math.abs(arg(7)) || 12));
        const startDelay = Math.max(0, Math.round(arg(8)));
        const duration = Math.max(10, Math.round(arg(9)) || 90);
        const endDelay = Math.max(6, Math.round(arg(10)) || 20);
        ctx.bullets.spawnLaser(
          e.uid,
          e.laserId,
          e.x,
          e.y,
          baseAng,
          speed,
          startOffset,
          endLen,
          width,
          color,
          startDelay,
          duration,
          endDelay,
        );
        ctx.audio.playSfx('se_lazer00', 0.5, 90);
        break;
      }
      case 116: e.laserId = Math.round(arg(0)); break;
      case 117: {
        const lid = Math.round(arg(0));
        const da = arg(1);
        for (const l of ctx.bullets.lasers) {
          if (l.active && l.ownerId === e.uid && l.id === lid) l.angle += da;
        }
        break;
      }
      case 119: {
        const lid = Math.round(arg(0));
        for (const l of ctx.bullets.lasers) {
          if (l.active && l.ownerId === e.uid && l.id === lid) {
            l.x = e.x + arg(1);
            l.y = e.y + arg(2);
          }
        }
        break;
      }
      case 120: {
        // Authentic TH08 op 120: query laser alive state into I0 (10000)
        const lid = Math.round(arg(0));
        this.setVar(e, th, 10000, ctx.bullets.hasActiveLaser(e.uid, lid) ? 1 : 0);
        break;
      }
      case 121: {
        // Authentic TH08 op 121: fade laser out cleanly instead of instant delete!
        const lid = Math.round(arg(0));
        ctx.bullets.fadeOutLaser(e.uid, lid);
        break;
      }
      case 167: {
        const lid = Math.round(arg(0));
        for (const l of ctx.bullets.lasers) {
          if (l.active && l.ownerId === e.uid && l.id === lid) l.angle = arg(1);
        }
        break;
      }

      case 122: {
        const spId = Math.round(Number(a[0] ?? 0));
        const spType = Math.round(Number(a[1] ?? 0));
        const bonus = Math.max(100000, Math.round(Number(a[2] ?? 1000000)));
        const name = String(a[3] ?? '符卡');
        const bossName = String(a[4] ?? ctx.stage.bossNameJa);
        const comment = `${String(a[5] ?? '')} ${String(a[6] ?? '')}`.trim();
        const timerFrames = e.timerThreshold > 0 && e.timerThreshold < 20000 ? e.timerThreshold : 2400;

        this.spell = {
          active: true,
          id: spId,
          type: spType,
          name,
          bossName,
          comment,
          maxBonus: bonus,
          currentBonus: bonus,
          timerFrames,
          maxTimerFrames: timerFrames,
          failed: false,
          isTimeoutSpell: false,
          bonusFrozen: false,
          cutInTimer: 95,
        };
        ctx.bullets.cancelBullets(true, undefined, undefined, undefined, 'star', true);
        ctx.audio.playSfx('se_cat00', 0.9, 100);
        ctx.onSpellDeclared({ ...this.spell });
        break;
      }
      case 123: {
        if (this.spell.active) {
          const captured = !this.spell.failed;
          this.lastSpellCapturedFlag = captured ? 1 : 0;
          ctx.onSpellEnded({ ...this.spell }, captured);
          this.spell.active = false;
        }
        break;
      }
      case 124: {
        const sid = Math.round(arg(0));
        if (sid >= 0) ctx.audio.playSfxById(sid);
        break;
      }
      case 126: {
        const subId = Math.round(arg(0));
        const eventId = Math.round(arg(1));
        e.eventSubs[eventId] = subId;
        break;
      }
      case 127: {
        const slot = Math.round(arg(0));
        e.isBoss = slot >= 0;
        e.bossSlot = slot;
        if (slot >= 0) {
          e.isBossEntity = true;
          e.anmFile = 'stage';
        }
        break;
      }
      case 130:
        e.interruptSub = Math.round(arg(0));
        break;
      case 131: {
        const hp = Math.max(50, Math.round(arg(0)));
        e.life = hp;
        e.maxLife = hp;
        break;
      }
      case 132:
        e.bossTimer = Math.round(arg(0));
        break;
      case 133: {
        const slot = Math.max(0, Math.min(3, Math.round(arg(0))));
        const hp = Math.round(arg(1));
        const subId = Math.round(arg(2));
        e.lifeThresholds[slot] = { hp, sub: subId };
        this.syncPrimaryLifeThreshold(e);
        break;
      }
      case 134: {
        const frames = Math.round(arg(0));
        e.timerThreshold = frames > 0 && frames < 100000 ? frames : -1;
        e.timerThresholdSub = Math.round(arg(1));
        if (this.spell.active && e.timerThreshold > 0) {
          this.spell.timerFrames = e.timerThreshold;
          this.spell.maxTimerFrames = e.timerThreshold;
        }
        break;
      }
      case 135: {
        const slot = Math.round(arg(0));
        const subId = Math.round(arg(1));
        this.startAsyncThread(e, slot, subId);
        break;
      }
      case 136: {
        const fnId = Math.round(arg(0));
        if (fnId === 24) {
          // Authentic TH08 op 136(24): writes captured spells count into I0 (unlocks Extra Mokou "Imperishable Shooting" at >= 7!)
          this.setVar(e, th, 10000, ctx.spellsCapturedCount);
        } else if (ctx.stage.key === '2' && (fnId === 1 || fnId === 0)) {
          ctx.onMystiaBlindness(fnId === 1);
        }
        break;
      }
      case 137: {
        const cbId = Math.round(arg(0));
        if (ctx.stage.key === '5' && cbId >= 0) {
          ctx.bullets.triggerReisenIllusion(90, 0);
          ctx.audio.playSfx('se_kira00', 0.65, 100);
        } else if (ctx.stage.key === '4a' && cbId === 2) {
          ctx.bullets.applyReimuBoundaryWrap();
        }
        break;
      }
      case 141:
      case 143:
        e.dropItem = Math.round(arg(0));
        break;
      case 142:
        for (let i = 0; i < Math.min(12, Math.round(arg(0))); i++) {
          ctx.bullets.spawnItem(i % 2 === 0 ? 'point' : 'power', e.x + (Math.random() - 0.5) * 60, e.y + (Math.random() - 0.5) * 40);
        }
        break;
      case 144:
        e.dropExtra = Math.max(0, Math.round(arg(0)));
        break;
      case 148:
        e.bossLivesRemaining = Math.max(0, Math.round(arg(0)));
        break;
      case 152: {
        // Authentic TH08 op 152 etRankBoost(spdMin, spdMax, cnt1Min, cnt1Max, cnt2Min, cnt2Max)
        const rankT = Math.min(1, ctx.diff / 3);
        const sMin = arg(0);
        const sMax = arg(1);
        const c1Min = arg(2);
        const c1Max = arg(3);
        const c2Min = arg(4);
        const c2Max = arg(5);
        e.rankSpeedBoost = Number.isFinite(sMin) && Number.isFinite(sMax) ? sMin + (sMax - sMin) * rankT : 0;
        e.rankCount1Boost = Number.isFinite(c1Min) && Number.isFinite(c1Max) ? Math.round(c1Min + (c1Max - c1Min) * rankT) : 0;
        e.rankCount2Boost = Number.isFinite(c2Min) && Number.isFinite(c2Max) ? Math.round(c2Min + (c2Max - c2Min) * rankT) : 0;
        break;
      }
      case 153: {
        // Authentic TH08 op 153: when a Spell Card starts, timer timeout redirects to death interruptSub (fixes Kaguya 6B timeout -> Imperishable Shooting!)
        if (e.interruptSub >= 0) {
          e.timerThresholdSub = e.interruptSub;
        }
        break;
      }
      case 155:
        if (this.spell.active) {
          this.spell.isTimeoutSpell = Math.round(arg(0)) !== 0;
        }
        break;
      case 160:
        e.invuln = Math.max(0, Math.round(arg(0)));
        break;
      case 162:
        ctx.bullets.cancelBullets(false, undefined, undefined, undefined, 'star', true);
        break;
      case 168:
        for (let i = 0; i < Math.min(16, Math.round(arg(0))); i++) {
          ctx.bullets.spawnItem('point', e.x + (Math.random() - 0.5) * 80, e.y + (Math.random() - 0.5) * 40);
        }
        break;
      case 173:
        e.pauseOnBomb = Math.round(arg(0)) !== 0;
        break;
      case 175:
        this.spawnPrevented = Math.round(arg(0)) !== 0;
        break;
      case 176:
        this.isLastSpellActive = Math.round(arg(0)) !== 0;
        break;
      case 181:
        ctx.onTimeAdd(30);
        break;
      case 183:
        e.invulnOnBomb = Math.round(arg(0)) !== 0;
        break;
      case 184:
        if (this.spell.active) {
          this.spell.bonusFrozen = Math.round(arg(0)) !== 0;
        }
        break;
    }

    return false;
  }

  private startAsyncThread(e: EclEnemy, slot: number, subId: number): void {
    if (!this.ecl) return;
    const existingIdx = e.asyncThreads.findIndex((t) => t.slot === slot);
    if (existingIdx !== -1) e.asyncThreads.splice(existingIdx, 1);
    if (subId >= 0 && subId < this.ecl.subs.length) {
      // Authentic TH08: async thread owns its OWN local copy of registers (never clobbers mainThread!)
      const localI = new Int32Array(e.regsI);
      const localF = new Float64Array(e.regsF);
      e.asyncThreads.push({
        slot,
        subId,
        ip: 0,
        time: 0,
        wait: 0,
        regsI: localI,
        regsF: localF,
        callStack: [],
        active: true,
      });
    }
  }

  private fireBulletConfig(e: EclEnemy, ctx: EclContext): void {
    const cfg = e.bulletCfg;
    const ox = e.x + cfg.offsetX;
    const oy = e.y + cfg.offsetY;

    // Authentic TH08 op 82: no-shoot safety radius around player!
    if (e.noShootRadius > 0) {
      const pd = Math.hypot(ctx.playerX - ox, ctx.playerY - oy);
      if (pd < e.noShootRadius) return;
    }

    const aim = Math.atan2(ctx.playerY - oy, ctx.playerX - ox);
    const c1 = Math.max(1, cfg.count1);
    const c2 = Math.max(1, cfg.count2);

    if (cfg.sfx >= 0) {
      ctx.audio.playSfxById(cfg.sfx);
    }

    for (let layer = 0; layer < c2; layer++) {
      // Authentic TH08 layer speed interpolation divides by c2 (NOT c2 - 1), and allows 0-speed stationary bullets!
      let spd =
        (c2 > 1 ? cfg.speed1 + ((cfg.speed2 - cfg.speed1) * layer) / c2 : cfg.speed1) + e.rankSpeedBoost;
      if (!Number.isFinite(spd)) spd = 2.0;
      spd = Math.max(0, Math.abs(spd));

      for (let i = 0; i < c1; i++) {
        let ang = 0;
        let bSpd = spd;

        switch (cfg.mode) {
          case 96:
            ang = aim + cfg.angle1 + (i - (c1 - 1) / 2) * cfg.angle2;
            break;
          case 97:
            ang = cfg.angle1 + (i - (c1 - 1) / 2) * cfg.angle2;
            break;
          case 98:
            // Authentic TH08 ring mode 98/99/100/101 adds `layer * angle2` per layer!
            ang = aim + cfg.angle1 + (i / c1) * Math.PI * 2 + layer * cfg.angle2;
            break;
          case 99:
            ang = cfg.angle1 + (i / c1) * Math.PI * 2 + layer * cfg.angle2;
            break;
          case 100:
            ang = aim + cfg.angle1 + ((i + 0.5) / c1) * Math.PI * 2 + layer * cfg.angle2;
            break;
          case 101:
            ang = cfg.angle1 + ((i + 0.5) / c1) * Math.PI * 2 + layer * cfg.angle2;
            break;
          case 102:
            ang = cfg.angle1 + (Math.random() * 2 - 1) * (cfg.angle2 || Math.PI);
            break;
          case 103:
            ang = aim + cfg.angle1 + (i - (c1 - 1) / 2) * cfg.angle2;
            bSpd = Math.min(cfg.speed1, cfg.speed2) + Math.random() * Math.abs(cfg.speed1 - cfg.speed2);
            bSpd = Math.max(0, Math.abs(bSpd));
            break;
          case 104:
          default:
            ang = cfg.angle1 + (Math.random() * 2 - 1) * (cfg.angle2 || Math.PI);
            bSpd = Math.min(cfg.speed1, cfg.speed2) + Math.random() * Math.abs(cfg.speed1 - cfg.speed2);
            bSpd = Math.max(0, Math.abs(bSpd));
            break;
        }

        ctx.bullets.spawnBullet(ox, oy, ang, bSpd, cfg.type, cfg.color, cfg.flags, e.exSlots);
      }
    }
  }

  renderEnemies(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer, stage: StageConfig): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.active || (e.flags & 0x08) !== 0) continue;

      if (e.isFamiliar) {
        const rot = e.age * 0.08 * (e.uid % 2 === 0 ? 1 : -1);
        sprites.drawSprite(ctx, 'etama', e.uid % 2 === 0 ? 192 : 214, e.x, e.y, {
          rotation: rot,
          scaleX: 0.52,
          scaleY: 0.52,
          additive: true,
        });
        continue;
      }

      if (e.isBoss || e.anmFile === 'stage') {
        const bobY = Math.sin(e.age * 0.07) * 3.5;
        const drawn =
          stage.bossSpriteBase !== undefined
            ? sprites.drawSprite(ctx, stage.enmAnm, stage.bossSpriteBase + (Math.floor(e.age / 8) % 4), e.x, e.y + bobY)
            : sprites.drawScriptFrame(ctx, stage.enmAnm, 0, e.age, e.x, e.y + bobY) ||
              sprites.drawSprite(ctx, stage.enmAnm, Math.floor(e.age / 8) % 4, e.x, e.y + bobY);
        if (!drawn) {
          ctx.save();
          ctx.fillStyle = '#f472b6';
          ctx.beginPath();
          ctx.arc(e.x, e.y + bobY, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else {
        const ok =
          sprites.drawScriptFrame(ctx, 'enemy', e.anmScript, e.age, e.x, e.y) ||
          sprites.drawSprite(ctx, 'enemy', (e.anmScript % 8) * 16 + (Math.floor(e.age / 6) % 4), e.x, e.y);
        if (!ok) {
          sprites.drawSprite(ctx, 'enemy', Math.floor(e.age / 6) % 4, e.x, e.y);
        }
      }
    }
  }
}
