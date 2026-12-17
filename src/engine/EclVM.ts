import type { EclData, EclSubInstr, EclTimelineInstr } from '../assets/AssetManager';
import type { AudioEngine } from '../assets/AudioEngine';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import { FIELD_CX, FIELD_H, FIELD_W, type Difficulty, type StageConfig } from '../types';
import type { BulletSystem, ExSlotConfig, ItemKind } from './BulletSystem';

export interface EclThread {
  slot: number;
  subId: number;
  ip: number;
  time: number;
  wait: number;
  callStack: { subId: number; ip: number; time: number }[];
  active: boolean;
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
  bossSlot: number;
  isFamiliar: boolean;
  ownerBossUid: number;
  x: number;
  y: number;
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
  timerThreshold: number;
  timerThresholdSub: number;
  interruptSub: number;
  invuln: number;
  flags: number;
  dropItem: number;
  dropExtra: number;
  scoreValue: number;
  lastFrameDamage: number;
  age: number;
  anmFile: 'enemy' | 'stage';
  anmScript: number;
  bossLivesRemaining: number;

  // VM Registers
  regsI: Int32Array;
  regsF: Float64Array;
  mainThread: EclThread;
  asyncThreads: EclThread[];

  // Bullet state + 6 independent TH08 etEx slots!
  bulletCfg: BulletEmitterConfig;
  exSlots: (ExSlotConfig | null)[];
  autoFireInterval: number;
  autoFireTimer: number;
  noAutoFire: boolean;
  laserId: number;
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
  cutInTimer: number;
}

export interface EclContext {
  diff: Difficulty;
  stage: StageConfig;
  playerX: number;
  playerY: number;
  playerIsYoukai: boolean;
  isDialogueActive: boolean;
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
  waitingEnemy: boolean;
  waitingMsg: boolean;
}

export class EclVM {
  private ecl: EclData | null = null;
  private timelines: TimelineRunner[] = [];
  enemies: EclEnemy[] = [];
  private nextUid = 1;
  stageFinished = false;
  stageTick = 0;

  spell: ActiveSpellInfo = this.emptySpell();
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
      cutInTimer: 0,
    };
  }

  loadStage(ecl: EclData, spellPracticeSub?: number): void {
    this.ecl = ecl;
    this.enemies = [];
    this.nextUid = 1;
    this.stageFinished = false;
    this.stageTick = 0;
    this.spell = this.emptySpell();
    this.lastSpellMode = spellPracticeSub !== undefined;

    this.timelines = ecl.timelines.map((instrs, idx) => ({
      id: idx,
      active: spellPracticeSub === undefined && idx === 0,
      instrs,
      cursor: 0,
      time: 0,
      waitingEnemy: false,
      waitingMsg: false,
    }));

    if (spellPracticeSub !== undefined) {
      const boss = this.spawnEnemy(spellPracticeSub, FIELD_CX, 120, 2800, -1, 0, 50000, false, -1);
      if (boss) {
        boss.isBoss = true;
        boss.bossSlot = 0;
        boss.anmFile = 'stage';
        boss.anmScript = 0;
      }
    }
  }

  getActiveBoss(): EclEnemy | null {
    for (const e of this.enemies) {
      if (e.active && e.isBoss) return e;
    }
    return null;
  }

  markSpellFailed(): void {
    if (this.spell.active) {
      this.spell.failed = true;
      this.spell.currentBonus = 0;
    }
  }

  private matchesRank(mask: number, diff: Difficulty): boolean {
    if (mask === 0xff || mask === 0) return true;
    // Extra (diff=4) matches all low-4 bits (or standard Extra scripts use 0xff / bit 0..3)
    const bit = diff === 4 ? 0x0f : 1 << diff;
    return (mask & bit) !== 0;
  }

  update(ctx: EclContext): void {
    if (!this.ecl) return;
    this.stageTick++;

    if (this.spell.active) {
      if (this.spell.cutInTimer > 0) this.spell.cutInTimer--;
      if (this.spell.timerFrames > 0) {
        this.spell.timerFrames--;
        if (!this.spell.failed && this.spell.maxTimerFrames > 0) {
          const ratio = 0.35 + 0.65 * (this.spell.timerFrames / this.spell.maxTimerFrames);
          this.spell.currentBonus = Math.floor((this.spell.maxBonus * ratio) / 10) * 10;
        }
      }
    }

    if (!this.lastSpellMode) {
      let anyActive = false;
      for (const tl of this.timelines) {
        if (!tl.active) continue;
        anyActive = true;
        this.updateTimeline(tl, ctx);
      }
      if (!anyActive && !this.stageFinished && !ctx.isDialogueActive && !this.getActiveBoss()) {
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
      this.updateEnemy(e, ctx);
    }

    if (this.enemies.length > 128) {
      this.enemies = this.enemies.filter((e) => e.active);
    }
  }

  private updateTimeline(tl: TimelineRunner, ctx: EclContext): void {
    if (tl.waitingMsg) {
      if (ctx.isDialogueActive) return;
      tl.waitingMsg = false;
    }
    if (tl.waitingEnemy) {
      if (this.getActiveBoss() !== null) return;
      tl.waitingEnemy = false;
    }

    if (tl.cursor < tl.instrs.length && this.enemies.every((e) => !e.active)) {
      const nextT = tl.instrs[tl.cursor].t;
      if (nextT - tl.time > 140) {
        tl.time = nextT - 60;
      }
    }

    tl.time++;
    let guard = 0;
    while (tl.cursor < tl.instrs.length && guard < 40) {
      const ins = tl.instrs[tl.cursor];
      if (ins.t >= 0 && ins.t > tl.time) break;
      tl.cursor++;
      guard++;

      if (!this.matchesRank(ins.rank, ctx.diff)) continue;

      const a = ins.a;
      switch (ins.op) {
        case 0:
        case 1:
        case 15:
          this.spawnEnemy(Number(a[0]), Number(a[1]), Number(a[2]), Number(a[3]), Number(a[4]), 0, Number(a[5] ?? 1000), false, -1);
          break;
        case 2:
        case 4: {
          const rx = Number(a[1]) + (Math.random() - 0.5) * 2 * Number(a[3] || 30);
          this.spawnEnemy(Number(a[0]), Math.max(20, Math.min(FIELD_W - 20, rx)), Number(a[2]), Number(a[4]), Number(a[5]), 0, Number(a[6] ?? 1000), false, -1);
          break;
        }
        case 3:
        case 5: {
          const rx = 32 + Math.random() * (FIELD_W - 64);
          this.spawnEnemy(Number(a[0]), rx, Number(a[1]), Number(a[2]), Number(a[3]), 0, Number(a[4] ?? 1000), false, -1);
          break;
        }
        case 6:
          ctx.onStartMsg(Number(a[0] ?? 0));
          break;
        case 7:
          if (ctx.isDialogueActive) {
            tl.waitingMsg = true;
            return;
          }
          break;
        case 8:
          ctx.onTriggerBossBgm();
          break;
        case 9:
          ctx.bullets.collectAllItems();
          break;
        case 10:
          if (this.getActiveBoss() !== null) {
            tl.waitingEnemy = true;
            return;
          }
          break;
        case 11:
        case 12:
          this.spawnEnemy(Number(a[0]), Number(a[1]), Number(a[2]), Number(a[3]), Number(a[4]), Number(a[5] ?? 2), Number(a[6] ?? 1500), false, -1);
          break;
        case 13: {
          const tid = Number(a[0] ?? 0);
          if (this.timelines[tid]) this.timelines[tid].active = false;
          break;
        }
        case 14: {
          const tid = Number(a[0] ?? 0);
          if (this.timelines[tid]) {
            this.timelines[tid].active = true;
            this.timelines[tid].time = 0;
            this.timelines[tid].cursor = 0;
          }
          break;
        }
        case 16:
          tl.active = false;
          return;
      }
    }

    if (tl.cursor >= tl.instrs.length && !tl.waitingEnemy && !tl.waitingMsg) {
      tl.active = false;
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
  ): EclEnemy | null {
    if (!this.ecl || subId < 0 || subId >= this.ecl.subs.length) return null;
    const hp = Math.max(1, life || 20);
    const regsI = new Int32Array(32);
    const regsF = new Float64Array(32);

    // Authentic TH08 parent-to-child register inheritance!
    // Copies parent's I0..I11 & F0..F9 AND maps parent's A..D -> ARG_A..D, R..N -> ARG_R..N
    if (parent) {
      regsI.set(parent.regsI.subarray(0, 12), 0);
      regsF.set(parent.regsF.subarray(0, 10), 0);
      regsI.set(parent.regsI.subarray(20, 24), 24);
      regsF.set(parent.regsF.subarray(18, 22), 22);
    }

    const e: EclEnemy = {
      uid: this.nextUid++,
      active: true,
      isBoss: false,
      bossSlot: -1,
      isFamiliar,
      ownerBossUid,
      x,
      y,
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
      hitboxW: isFamiliar ? 22 : 24,
      hitboxH: isFamiliar ? 22 : 24,
      life: hp,
      maxLife: hp,
      lifeThreshold: -1,
      lifeThresholdSub: -1,
      timerThreshold: -1,
      timerThresholdSub: -1,
      interruptSub: -1,
      invuln: 0,
      flags: 0,
      dropItem,
      dropExtra,
      scoreValue: scoreValue || 1000,
      lastFrameDamage: 0,
      age: 0,
      anmFile: 'enemy',
      anmScript: 0,
      bossLivesRemaining: 1,
      regsI,
      regsF,
      mainThread: { slot: -1, subId, ip: 0, time: 0, wait: 0, callStack: [], active: true },
      asyncThreads: [],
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
      exSlots: [null, null, null, null, null, null],
      autoFireInterval: 0,
      autoFireTimer: 0,
      noAutoFire: false,
      laserId: 0,
    };
    this.enemies.push(e);
    return e;
  }

  damageEnemy(e: EclEnemy, dmg: number, ctx: EclContext): boolean {
    if (!e.active || e.invuln > 0 || (e.flags & 0x04) !== 0) return false;
    e.life -= dmg;
    e.lastFrameDamage += dmg;

    // Check life threshold interrupt (boss non-spell -> spell card transition!)
    if (e.lifeThreshold >= 0 && e.life <= e.lifeThreshold && e.lifeThresholdSub >= 0) {
      const targetSub = e.lifeThresholdSub;
      e.lifeThreshold = -1;
      e.lifeThresholdSub = -1;
      this.handleBossPhaseInterrupt(e, targetSub, true, false, ctx);
      return false;
    }

    if (e.life <= 0) {
      if (e.isBoss && e.interruptSub >= 0) {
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

  private handleBossPhaseInterrupt(
    e: EclEnemy,
    targetSub: number,
    defeatedByDamage: boolean,
    wasDeathInterrupt: boolean,
    ctx: EclContext,
  ): void {
    if (this.spell.active && e.isBoss) {
      const captured = defeatedByDamage && !this.spell.failed;
      ctx.onSpellEnded({ ...this.spell }, captured);
      this.spell.active = false;
    }
    ctx.onMystiaBlindness(false);
    this.killFamiliarsOf(e.uid, ctx);
    ctx.bullets.cancelBullets(true);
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
      e.mainThread = { slot: -1, subId: targetSub, ip: 0, time: 0, wait: 0, callStack: [], active: true };
      e.asyncThreads = [];
      e.lifeThreshold = -1;
      e.timerThreshold = -1;
      e.timerThresholdSub = -1;
      e.exSlots = [null, null, null, null, null, null];
      if (wasDeathInterrupt || e.life <= 0) {
        // Give safe default HP until next sub executes lifeSet (op 131)
        e.life = 1500;
        e.maxLife = 1500;
      }
    } else {
      this.killEnemy(e, true, ctx);
    }
  }

  private killFamiliarsOf(bossUid: number, ctx: EclContext): void {
    for (const f of this.enemies) {
      if (f.active && (f.isFamiliar || (bossUid >= 0 && f.ownerBossUid === bossUid && !f.isBoss))) {
        f.active = false;
        ctx.bullets.spawnBurst(f.x, f.y, '#93c5fd', 8);
        ctx.bullets.spawnItem('time_orb', f.x, f.y);
      }
    }
  }

  private killEnemy(e: EclEnemy, byPlayer: boolean, ctx: EclContext): void {
    e.active = false;
    if (byPlayer) {
      ctx.audio.playSfx(e.isBoss ? 'se_enep01' : 'se_enep00', e.isBoss ? 1.0 : 0.45, 50);
      ctx.bullets.spawnBurst(e.x, e.y, e.isBoss ? '#f472b6' : '#a5b4fc', e.isBoss ? 36 : 10, e.isBoss);
      this.spawnEnemyDrops(e, ctx);
      if (e.isBoss) {
        if (this.spell.active) {
          ctx.onSpellEnded({ ...this.spell }, !this.spell.failed);
          this.spell.active = false;
        }
        ctx.onMystiaBlindness(false);
        this.killFamiliarsOf(e.uid, ctx);
        ctx.bullets.cancelBullets(true);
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

  private updateEnemy(e: EclEnemy, ctx: EclContext): void {
    e.age++;
    e.lastFrameDamage = 0;
    if (e.invuln > 0) e.invuln--;

    if (e.timerThreshold >= 0 && e.mainThread.time >= e.timerThreshold && e.timerThresholdSub >= 0) {
      const targetSub = e.timerThresholdSub;
      e.timerThreshold = -1;
      e.timerThresholdSub = -1;
      this.handleBossPhaseInterrupt(e, targetSub, false, false, ctx);
    }

    this.stepThread(e, e.mainThread, ctx);

    for (let i = e.asyncThreads.length - 1; i >= 0; i--) {
      const th = e.asyncThreads[i];
      if (!th.active) {
        e.asyncThreads.splice(i, 1);
        continue;
      }
      this.stepThread(e, th, ctx);
    }

    if (!e.active) return;

    if (e.autoFireInterval > 0 && !e.noAutoFire) {
      e.autoFireTimer--;
      if (e.autoFireTimer <= 0) {
        e.autoFireTimer = e.autoFireInterval;
        this.fireBulletConfig(e, ctx);
      }
    }

    if (e.moveDuration > 0 && e.moveTimer < e.moveDuration) {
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
      e.circleAngle += e.circleSpeed;
      e.circleRadius = Math.max(0, e.circleRadius + e.circleRadiusVel);
      e.x = e.originX + Math.cos(e.circleAngle) * e.circleRadius;
      e.y = e.originY + Math.sin(e.circleAngle) * e.circleRadius;
      if (e.circleTimer > 0) {
        e.circleTimer--;
        if (e.circleTimer === 0) e.circleActive = false;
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

    if (!e.isBoss && e.age > 90 && (e.x < -80 || e.x > FIELD_W + 80 || e.y < -100 || e.y > FIELD_H + 80)) {
      e.active = false;
    }
  }

  private stepThread(e: EclEnemy, th: EclThread, ctx: EclContext): void {
    if (!this.ecl || !th.active) return;
    if (th.wait > 0) {
      th.wait--;
      return;
    }

    const sub = this.ecl.subs[th.subId];
    if (!sub) {
      th.active = false;
      return;
    }

    let ops = 0;
    while (th.ip < sub.length && ops < 64 && e.active && th.active) {
      const ins = sub[th.ip];
      if (ins.t > th.time) break;
      th.ip++;
      ops++;

      if (!this.matchesRank(ins.rm, ctx.diff)) continue;

      const stop = this.execInstr(e, th, ins, ctx);
      if (stop) return;
    }

    th.time++;
    if (th.ip >= sub.length) {
      if (th.callStack.length > 0) {
        const ret = th.callStack.pop()!;
        th.subId = ret.subId;
        th.ip = ret.ip;
        th.time = ret.time;
      } else {
        th.active = false;
      }
    }
  }

  private readArg(e: EclEnemy, ins: EclSubInstr, idx: number, ctx: EclContext): number {
    const raw = Number(ins.a[idx] ?? 0);
    const isVar = ((ins.pm >> idx) & 1) !== 0;
    if (!isVar) return raw;
    return this.getVar(e, Math.round(raw), ctx);
  }

  private getVar(e: EclEnemy, id: number, ctx: EclContext): number {
    if (id >= 10000 && id <= 10003) return e.regsI[id - 10000];
    if (id >= 10036 && id <= 10039) return e.regsI[4 + (id - 10036)];
    if (id >= 10004 && id <= 10007) return e.regsI[8 + (id - 10004)];
    if (id >= 10008 && id <= 10015) return e.regsI[12 + (id - 10008)];
    if (id >= 10016 && id <= 10023) return e.regsF[id - 10016];
    if (id === 10094) return e.regsF[8];
    if (id === 10095) return e.regsF[9];
    if (id === 10030) return e.regsF[10];
    if (id === 10031) return e.regsF[11];
    if (id >= 10024 && id <= 10029) return e.regsF[12 + (id - 10024)];
    if (id >= 10053 && id <= 10056) return e.regsI[24 + (id - 10053)];
    if (id >= 10061 && id <= 10064) return e.regsI[20 + (id - 10061)];
    if (id >= 10057 && id <= 10060) return e.regsF[22 + (id - 10057)];
    if (id >= 10065 && id <= 10068) return e.regsF[18 + (id - 10065)];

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
      case 10049: return e.mainThread.time;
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
      case 10079: return e.moveTargetX;
      case 10080: return e.moveTargetY;
      case 10081: return 0;
      case 10082: return (Math.random() * 2 - 1) * Math.PI;
      case 10083: return e.lastFrameDamage;
      case 10084: return e.bossSlot;
      case 10088: return e.lifeThreshold;
      case 10092: return e.dropItem;
      case 10093: return e.scoreValue;
      case 10096: return this.enemies.filter((x) => x.active && x.isFamiliar).length;
      case 10097: return ctx.playerIsYoukai ? 1 : 0;
      case 10098: return 1;
      case 10099: return this.spell.failed ? 0 : 1;
      case 10100: return this.spell.timerFrames;
      default: return 0;
    }
  }

  private setVar(e: EclEnemy, id: number, val: number): void {
    const iv = Math.trunc(val);
    if (id >= 10000 && id <= 10003) { e.regsI[id - 10000] = iv; return; }
    if (id >= 10036 && id <= 10039) { e.regsI[4 + (id - 10036)] = iv; return; }
    if (id >= 10004 && id <= 10007) { e.regsI[8 + (id - 10004)] = iv; return; }
    if (id >= 10008 && id <= 10015) { e.regsI[12 + (id - 10008)] = iv; return; }
    if (id >= 10016 && id <= 10023) { e.regsF[id - 10016] = val; return; }
    if (id === 10094) { e.regsF[8] = val; return; }
    if (id === 10095) { e.regsF[9] = val; return; }
    if (id === 10030) { e.regsF[10] = val; return; }
    if (id === 10031) { e.regsF[11] = val; return; }
    if (id >= 10024 && id <= 10029) { e.regsF[12 + (id - 10024)] = val; return; }
    if (id >= 10053 && id <= 10056) { e.regsI[24 + (id - 10053)] = iv; return; }
    if (id >= 10061 && id <= 10064) { e.regsI[20 + (id - 10061)] = iv; return; }
    if (id >= 10057 && id <= 10060) { e.regsF[22 + (id - 10057)] = val; return; }
    if (id >= 10065 && id <= 10068) { e.regsF[18 + (id - 10065)] = val; return; }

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
      case 10079: e.moveTargetX = val; break;
      case 10080: e.moveTargetY = val; break;
      case 10092: e.dropItem = iv; break;
      case 10093: e.scoreValue = iv; break;
    }
  }

  private execInstr(e: EclEnemy, th: EclThread, ins: EclSubInstr, ctx: EclContext): boolean {
    const a = ins.a;
    const arg = (i: number) => this.readArg(e, ins, i, ctx);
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
        const cur = this.getVar(e, cid, ctx) - 1;
        this.setVar(e, cid, cur);
        if (cur > 0) {
          th.time = Math.round(arg(0));
          th.ip = Math.max(0, Math.round(Number(a[1] ?? 0)));
        }
        break;
      }
      case 6:
      case 7:
        this.setVar(e, dst(), arg(1));
        break;
      case 8:
      case 9:
        this.setVar(e, dst(), (Math.random() < 0.5 ? -1 : 1) * arg(1));
        break;
      case 10: case 15: this.setVar(e, dst(), this.getVar(e, dst(), ctx) + arg(1)); break;
      case 11: case 16: this.setVar(e, dst(), this.getVar(e, dst(), ctx) - arg(1)); break;
      case 12: case 17: this.setVar(e, dst(), this.getVar(e, dst(), ctx) * arg(1)); break;
      case 13: case 18: {
        const d = arg(1);
        this.setVar(e, dst(), Math.abs(d) > 1e-6 ? this.getVar(e, dst(), ctx) / d : 0);
        break;
      }
      case 14: case 19: {
        const d = arg(1);
        this.setVar(e, dst(), Math.abs(d) > 1e-6 ? this.getVar(e, dst(), ctx) % d : 0);
        break;
      }
      case 20: case 25: this.setVar(e, dst(), arg(1) + arg(2)); break;
      case 21: case 26: this.setVar(e, dst(), arg(1) - arg(2)); break;
      case 22: case 27: this.setVar(e, dst(), arg(1) * arg(2)); break;
      case 23: case 28: {
        const d = arg(2);
        this.setVar(e, dst(), Math.abs(d) > 1e-6 ? arg(1) / d : 0);
        break;
      }
      case 24: case 29: {
        const d = arg(2);
        this.setVar(e, dst(), Math.abs(d) > 1e-6 ? arg(1) % d : 0);
        break;
      }
      case 30: this.setVar(e, dst(), this.getVar(e, dst(), ctx) + 1); break;
      case 31: this.setVar(e, dst(), this.getVar(e, dst(), ctx) - 1); break;
      case 32: this.setVar(e, dst(), Math.sin(arg(1))); break;
      case 33: this.setVar(e, dst(), Math.cos(arg(1))); break;
      case 34:
        this.setVar(e, dst(), Math.atan2(arg(4) - arg(2), arg(3) - arg(1)));
        break;
      case 37: {
        let v = this.getVar(e, dst(), ctx);
        while (v > Math.PI) v -= Math.PI * 2;
        while (v < -Math.PI) v += Math.PI * 2;
        this.setVar(e, dst(), v);
        break;
      }
      case 38: {
        const ang = arg(2);
        const rad = arg(3);
        this.setVar(e, Math.round(Number(a[0])), Math.cos(ang) * rad);
        this.setVar(e, Math.round(Number(a[1])), Math.sin(ang) * rad);
        break;
      }
      case 39:
        this.setVar(e, dst(), Math.hypot(arg(3) - arg(1), arg(4) - arg(2)));
        break;

      case 40: case 41: if (arg(0) === arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;
      case 42: case 43: if (arg(0) !== arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;
      case 44: case 45: if (arg(0) < arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;
      case 46: case 47: if (arg(0) <= arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;
      case 48: case 49: if (arg(0) > arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;
      case 50: case 51: if (arg(0) >= arg(1)) { th.time = Math.round(arg(2)); th.ip = Math.round(Number(a[3])); } break;

      case 52: {
        const target = Math.round(arg(0));
        if (this.ecl && target >= 0 && target < this.ecl.subs.length && th.callStack.length < 16) {
          th.callStack.push({ subId: th.subId, ip: th.ip, time: th.time });
          th.subId = target;
          th.ip = 0;
          th.time = 0;
        }
        break;
      }
      case 53: {
        if (th.callStack.length > 0) {
          const r = th.callStack.pop()!;
          th.subId = r.subId;
          th.ip = r.ip;
          th.time = r.time;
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

      // Movement (63..76) — corrected speed-to-distance scaling & circle initial angle!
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
      case 66: { // moveDirTime(dur, ease, angle, speedPerFrame)
        const dur = Math.max(1, Math.round(arg(0)));
        const ease = Math.round(arg(1));
        const ang = arg(2);
        const spd = arg(3);
        const totalDist = spd * dur * (ease === 1 || ease === 4 ? 0.55 : 1.0);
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
      case 178: { // moveRandTime(dur, ease, speedPerFrame)
        const dur = Math.max(1, Math.round(arg(0)));
        const ease = Math.round(arg(1));
        const spd = Math.abs(arg(2)) || 1.2;
        const dist = Math.max(36, Math.min(130, spd * dur * 0.7));
        const left = e.hasLimit ? e.limitLeft : 48;
        const right = e.hasLimit ? e.limitRight : FIELD_W - 48;
        const top = e.hasLimit ? e.limitTop : 48;
        const bot = e.hasLimit ? e.limitBottom : 175;
        let tx = e.x;
        let ty = e.y;
        for (let tries = 0; tries < 10; tries++) {
          const ang = Math.random() * Math.PI * 2;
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
      case 72: // moveCircleAbs(dur, ox, oy, initAngle, angSpd, initRad, radVel)
        e.circleActive = true;
        e.moveDuration = 0;
        e.circleTimer = Math.max(0, Math.round(arg(0)));
        e.originX = arg(1);
        e.originY = arg(2);
        e.circleAngle = arg(3);
        e.circleSpeed = arg(4);
        e.circleRadius = Math.max(0, arg(5));
        e.circleRadiusVel = arg(6);
        break;
      case 73: // moveCircle(dur, initAngle, angSpd, radVel)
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
      case 74: // moveCircleChange(dur, angSpd, radVel)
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

      case 86:
      case 87: {
        const boss = this.getActiveBoss();
        if (boss) this.setVar(boss, Math.round(Number(a[0])), arg(1));
        break;
      }
      case 88: {
        const boss = this.getActiveBoss();
        const slot = Math.round(arg(0));
        const subId = Math.round(arg(1));
        if (boss && this.ecl && subId >= 0 && subId < this.ecl.subs.length) {
          this.startAsyncThread(boss, slot, subId);
        }
        break;
      }

      // Familiars & Child Enemies (90..95) WITH full parent register inheritance!
      case 90:
      case 91:
      case 92: {
        const subId = Math.round(arg(0));
        const fx = ins.op === 90 ? arg(1) : e.x + arg(1);
        const fy = ins.op === 90 ? arg(2) : e.y + arg(2);
        const life = Math.max(20, Math.round(arg(3)));
        this.spawnEnemy(subId, fx, fy, life, Math.round(arg(4)), 0, Math.round(arg(5)), true, e.uid, e);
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
        this.killFamiliarsOf(-1, ctx);
        break;

      // Bullet patterns (96..104)
      case 96: case 97: case 98: case 99: case 100: case 101: case 102: case 103: case 104: {
        e.bulletCfg.mode = ins.op;
        e.bulletCfg.type = Math.round(arg(0));
        e.bulletCfg.color = Math.round(arg(1));
        e.bulletCfg.count1 = Math.max(1, Math.min(64, Math.round(arg(2))));
        e.bulletCfg.count2 = Math.max(1, Math.min(12, Math.round(arg(3))));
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
      case 106:
        e.autoFireTimer = Math.max(1, Math.round(arg(0)));
        break;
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
      case 111: { // Authentic 6-slot TH08 etEx(slot, flag, a, b, c, r, s)!!
        const slotIdx = Math.max(0, Math.min(5, Math.round(arg(0))));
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
        e.exSlots = [null, null, null, null, null, null];
        break;
      case 113:
        e.bulletCfg.sfx = Math.round(arg(0));
        break;

      // Lasers (114..121, 167) — fixed arg(6) length!
      case 114:
      case 115: {
        const color = Math.round(arg(1));
        const baseAng = ins.op === 115 ? Math.atan2(ctx.playerY - e.y, ctx.playerX - e.x) + arg(2) : arg(2);
        const len = Math.max(120, Math.abs(arg(6)) || Math.abs(arg(5)) || 380);
        const width = Math.max(6, Math.min(36, Math.abs(arg(7)) || 12));
        const startDelay = Math.max(18, Math.round(arg(8)) || 35);
        const duration = Math.max(20, Math.round(arg(9)) || 90);
        const endDelay = Math.max(10, Math.round(arg(10)) || 20);
        ctx.bullets.spawnLaser(e.uid, e.laserId, e.x, e.y, baseAng, len, width, color, startDelay, duration, endDelay);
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
      case 121: {
        const lid = Math.round(arg(0));
        for (const l of ctx.bullets.lasers) {
          if (l.active && l.ownerId === e.uid && l.id === lid) l.active = false;
        }
        break;
      }
      case 167: {
        const lid = Math.round(arg(0));
        for (const l of ctx.bullets.lasers) {
          if (l.active && l.ownerId === e.uid && l.id === lid) l.angle = arg(1);
        }
        break;
      }

      // Spell Card Declaration (122) & End (123)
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
          cutInTimer: 95,
        };
        ctx.bullets.cancelBullets(true);
        ctx.audio.playSfx('se_cat00', 0.9, 100);
        ctx.onSpellDeclared({ ...this.spell });
        break;
      }
      case 123: {
        if (this.spell.active) {
          ctx.onSpellEnded({ ...this.spell }, !this.spell.failed);
          this.spell.active = false;
        }
        break;
      }
      case 124: {
        const sid = Math.round(arg(0));
        if (sid >= 0) ctx.audio.playSfxById(sid);
        break;
      }
      case 127: {
        const slot = Math.round(arg(0));
        e.isBoss = slot >= 0;
        e.bossSlot = slot;
        if (e.isBoss) e.anmFile = 'stage';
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
        e.mainThread.time = Math.round(arg(0));
        break;
      case 133: // FIXED! TH08 op 133 format is SSN: (slot, hp_threshold, sub_id)!
        e.lifeThreshold = Math.round(arg(1));
        e.lifeThresholdSub = Math.round(arg(2));
        break;
      case 134: { // timerThreshold(frames, sub_id)
        const frames = Math.round(arg(0));
        e.timerThreshold = frames > 0 && frames < 100000 ? frames : -1;
        e.timerThresholdSub = Math.round(arg(1));
        if (this.spell.active && e.timerThreshold > 0) {
          this.spell.timerFrames = e.timerThreshold;
          this.spell.maxTimerFrames = e.timerThreshold;
        }
        break;
      }
      case 135: { // callAsync(slot, sub_id) — replaces same slot cleanly!
        const slot = Math.round(arg(0));
        const subId = Math.round(arg(1));
        this.startAsyncThread(e, slot, subId);
        break;
      }
      case 136: { // funcCall — Stage 2 Mystia Night Blindness (arg0=1 on, 0 off)!
        if (ctx.stage.key === '2') {
          ctx.onMystiaBlindness(Math.round(arg(0)) === 1);
        }
        break;
      }
      case 137: { // funcSet — Stage 5 Reisen Lunatic Red Eyes illusion (arg0=13)!
        if (ctx.stage.key === '5' && Math.round(arg(0)) >= 0) {
          ctx.bullets.triggerReisenIllusion(85);
          ctx.audio.playSfx('se_kira00', 0.65, 100);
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
      case 155:
        if (this.spell.active) {
          this.spell.failed = true;
          this.spell.currentBonus = 0;
        }
        break;
      case 160:
        e.invuln = Math.max(0, Math.round(arg(0)));
        break;
      case 162:
        ctx.bullets.cancelBullets(false);
        break;
      case 168:
        for (let i = 0; i < Math.min(16, Math.round(arg(0))); i++) {
          ctx.bullets.spawnItem('point', e.x + (Math.random() - 0.5) * 80, e.y + (Math.random() - 0.5) * 40);
        }
        break;
      case 181:
        ctx.onTimeAdd(30);
        break;
    }

    return false;
  }

  private startAsyncThread(e: EclEnemy, slot: number, subId: number): void {
    if (!this.ecl) return;
    // Remove existing thread in this slot
    const existingIdx = e.asyncThreads.findIndex((t) => t.slot === slot);
    if (existingIdx !== -1) e.asyncThreads.splice(existingIdx, 1);
    if (subId >= 0 && subId < this.ecl.subs.length) {
      e.asyncThreads.push({ slot, subId, ip: 0, time: 0, wait: 0, callStack: [], active: true });
    }
  }

  private fireBulletConfig(e: EclEnemy, ctx: EclContext): void {
    const cfg = e.bulletCfg;
    const ox = e.x + cfg.offsetX;
    const oy = e.y + cfg.offsetY;
    const aim = Math.atan2(ctx.playerY - oy, ctx.playerX - ox);
    const c1 = Math.max(1, cfg.count1);
    const c2 = Math.max(1, cfg.count2);

    if (cfg.sfx >= 0) {
      ctx.audio.playSfxById(cfg.sfx);
    }

    for (let layer = 0; layer < c2; layer++) {
      const layerT = c2 > 1 ? layer / (c2 - 1) : 0;
      let spd = cfg.speed1 + (cfg.speed2 - cfg.speed1) * layerT;
      if (!Number.isFinite(spd)) spd = 2.0;
      // Allow zero initial speed when etEx accel/turn will launch the bullet!
      const hasMotionEx = (cfg.flags & (16 | 32 | 64 | 128)) !== 0;
      if (!hasMotionEx && Math.abs(spd) < 0.25) spd = 1.8;
      spd = Math.max(hasMotionEx ? 0 : 0.45, Math.min(7.5, Math.abs(spd)));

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
            ang = aim + cfg.angle1 + (i / c1) * Math.PI * 2;
            break;
          case 99:
            ang = cfg.angle1 + (i / c1) * Math.PI * 2;
            break;
          case 100:
            ang = aim + cfg.angle1 + ((i + 0.5) / c1) * Math.PI * 2;
            break;
          case 101:
            ang = cfg.angle1 + ((i + 0.5) / c1) * Math.PI * 2;
            break;
          case 102:
            ang = cfg.angle1 + (Math.random() * 2 - 1) * (cfg.angle2 || Math.PI);
            break;
          case 103:
            ang = aim + cfg.angle1 + (i - (c1 - 1) / 2) * cfg.angle2;
            bSpd = Math.min(cfg.speed1, cfg.speed2) + Math.random() * Math.abs(cfg.speed1 - cfg.speed2);
            bSpd = Math.max(0.5, Math.min(6.5, bSpd || 2.0));
            break;
          case 104:
          default:
            ang = cfg.angle1 + (Math.random() * 2 - 1) * (cfg.angle2 || Math.PI);
            bSpd = Math.min(cfg.speed1, cfg.speed2) + Math.random() * Math.abs(cfg.speed1 - cfg.speed2);
            bSpd = Math.max(0.5, Math.min(6.5, bSpd || 2.0));
            break;
        }

        ctx.bullets.spawnBullet(ox, oy, ang, bSpd, cfg.type, cfg.color, cfg.flags, e.exSlots);
      }
    }
  }

  renderEnemies(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer, stage: StageConfig): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.active) continue;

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
          sprites.drawScriptFrame(ctx, stage.enmAnm, 0, e.age, e.x, e.y + bobY) ||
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
