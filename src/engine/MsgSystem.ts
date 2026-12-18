import type { AssetManager, MsgCmd } from '../assets/AssetManager';
import type { AudioEngine } from '../assets/AudioEngine';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import { FIELD_H, FIELD_W, type StageConfig, type TeamInfo } from '../types';
import type { InputManager } from './InputManager';

export class MsgSystem {
  active = false;
  private cmds: MsgCmd[] = [];
  private cursor = 0;
  private timer = 0;
  private waitTimer = 0;
  private waitingForKey = false;

  // Displayed dialogue state
  private lines: string[] = [];
  private activeSide: 0 | 1 | 2 = 0; // 0 = left human, 1 = left youkai, 2 = right boss
  private leftHumanVisible = false;
  private leftYoukaiVisible = false;
  private rightBossVisible = false;
  private leftHumanFace = 0;
  private leftYoukaiFace = 0;
  private rightBossFace = 0;

  private team!: TeamInfo;
  private stage!: StageConfig;
  private onTriggerBossBgm?: () => void;
  private onTimelineSignal?: () => void;

  start(
    assets: AssetManager,
    stage: StageConfig,
    team: TeamInfo,
    entryId: number,
    onTriggerBossBgm?: () => void,
    onTimelineSignal?: () => void,
  ): boolean {
    this.stage = stage;
    this.team = team;
    this.onTriggerBossBgm = onTriggerBossBgm;
    this.onTimelineSignal = onTimelineSignal;

    let msgKey = `${stage.msgPrefix}${team.msgSuffix}`;
    if (!assets.msgData[msgKey]) {
      const prefix = stage.msgPrefix;
      const keys = Object.keys(assets.msgData).filter((k) => k.startsWith(prefix));
      msgKey = keys[0] ?? '';
    }
    const file = assets.msgData[msgKey];
    let entry = file?.[String(entryId)];
    // TH08 Stage 6A/6B readMsg(0) falls back to entry 1 (main pre-boss dialogue when slot 0 is empty),
    // and Stage 5 readMsg(10) selects post-boss entry 1!
    if ((!entry || entry.length === 0) && (entryId === 0 || entryId === 10)) {
      entry = file?.['1'];
    }
    if (!entry || entry.length === 0) {
      this.active = false;
      return false;
    }

    this.cmds = entry;
    this.cursor = 0;
    this.timer = 0;
    this.waitTimer = 0;
    this.waitingForKey = false;
    this.lines = [];
    this.activeSide = 0;
    this.leftHumanVisible = false;
    this.leftYoukaiVisible = false;
    this.rightBossVisible = false;
    this.leftHumanFace = 0;
    this.leftYoukaiFace = 0;
    this.rightBossFace = 0;
    this.active = true;
    return true;
  }

  update(input: InputManager, audio: AudioEngine): void {
    if (!this.active) return;

    const skipping = input.isDown('skip');
    if (this.waitingForKey) {
      this.waitTimer--;
      if (skipping || input.justPressed('shot') || this.waitTimer <= 0) {
        this.waitingForKey = false;
        this.lines = [];
        if (!skipping) audio.playSfx('se_ok00', 0.35, 60);
      } else {
        return;
      }
    }

    const steps = skipping ? 8 : 1;
    for (let s = 0; s < steps && this.active && !this.waitingForKey; s++) {
      this.timer++;
      let guard = 0;
      while (this.cursor < this.cmds.length && guard < 40) {
        const cmd = this.cmds[this.cursor];
        if (cmd.t > this.timer && !skipping) {
          if (cmd.t - this.timer > 24 && this.lines.length === 0) {
            this.timer = cmd.t;
          } else {
            break;
          }
        }
        this.cursor++;
        guard++;
        this.execCmd(cmd);
        if (this.waitingForKey || !this.active) break;
      }
      if (this.cursor >= this.cmds.length && !this.waitingForKey) {
        this.active = false;
      }
    }
  }

  private execCmd(cmd: MsgCmd): void {
    const a = cmd.args;
    switch (cmd.op) {
      case 0: // End dialogue
        this.active = false;
        this.onTimelineSignal?.();
        break;
      case 1: {
        const slot = Number(a[0] ?? 0);
        if (slot === 0) this.leftHumanVisible = true;
        else if (slot === 1) this.leftYoukaiVisible = true;
        else this.rightBossVisible = true;
        break;
      }
      case 2: {
        const slot = Number(a[0] ?? 0);
        const face = Math.max(0, Number(a[1] ?? 0));
        if (slot === 0) this.leftHumanFace = face;
        else if (slot === 1) this.leftYoukaiFace = face;
        else this.rightBossFace = face;
        break;
      }
      case 3:
      case 8: {
        const text = String(a[2] ?? '').trim();
        if (text) {
          if (this.lines.length >= 2) this.lines = [text];
          else this.lines.push(text);
        }
        break;
      }
      case 4: {
        const maxWait = Math.max(45, Number(a[0] ?? 300));
        if (this.lines.length > 0) {
          this.waitingForKey = true;
          this.waitTimer = maxWait;
        }
        break;
      }
      case 6: {
        // Authentic TH08 MSG op 6: release one timeline waitMsg() so Boss can fly onto screen mid-dialogue!
        this.onTimelineSignal?.();
        break;
      }
      case 7: {
        // Trigger Boss BGM!
        this.onTriggerBossBgm?.();
        break;
      }
      case 13: {
        // TH08 MSG op 13 controls stage scroll/UI sync; does NOT release timeline waitMsg
        break;
      }
      case 15: {
        const slot = Number(a[0] ?? 0);
        this.activeSide = slot === 0 ? 0 : slot === 1 ? 1 : 2;
        if (slot === 0) this.leftHumanVisible = true;
        else if (slot === 1) this.leftYoukaiVisible = true;
        else this.rightBossVisible = true;
        const f = Number(a[1] ?? -1);
        if (f >= 0) {
          if (slot === 0) this.leftHumanFace = f;
          else if (slot === 1) this.leftYoukaiFace = f;
          else this.rightBossFace = f;
        }
        break;
      }
      case 16:
      case 19:
      case 20: {
        const text = String(a[0] ?? '').trim();
        if (text) {
          if (this.lines.length >= 2) this.lines = [text];
          else this.lines.push(text);
        }
        break;
      }
      case 17: {
        const slot = Number(a[0] ?? 0);
        const val = Number(a[1] ?? 0);
        if (val === 7 || val === 1) {
          if (slot === 0) this.leftHumanVisible = true;
          else if (slot === 1) this.leftYoukaiVisible = true;
          else this.rightBossVisible = true;
        }
        break;
      }
      case 22: {
        this.lines = [];
        break;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer): void {
    if (!this.active) return;
    ctx.save();

    if (this.leftYoukaiVisible) {
      const bright = this.activeSide === 1;
      sprites.drawSprite(ctx, this.team.youkaiFaceAnm, Math.min(this.leftYoukaiFace, 3), 86, FIELD_H - 132, {
        alpha: bright ? 1.0 : 0.45,
        scaleX: 0.72,
        scaleY: 0.72,
      });
    }
    if (this.leftHumanVisible) {
      const bright = this.activeSide === 0;
      sprites.drawSprite(ctx, this.team.humanFaceAnm, Math.min(this.leftHumanFace, 3), 62, FIELD_H - 122, {
        alpha: bright ? 1.0 : 0.45,
        scaleX: 0.72,
        scaleY: 0.72,
      });
    }
    if (this.rightBossVisible) {
      const bright = this.activeSide === 2;
      sprites.drawSprite(ctx, this.stage.bossFaceAnm, Math.min(this.rightBossFace, 3), FIELD_W - 86, FIELD_H - 130, {
        alpha: bright ? 1.0 : 0.45,
        scaleX: 0.72,
        scaleY: 0.72,
      });
    }

    if (this.lines.length > 0) {
      const boxX = 12;
      const boxY = FIELD_H - 84;
      const boxW = FIELD_W - 24;
      const boxH = 72;

      const grad = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
      grad.addColorStop(0, 'rgba(12, 8, 28, 0.88)');
      grad.addColorStop(1, 'rgba(26, 12, 46, 0.92)');
      ctx.fillStyle = grad;
      ctx.fillRect(boxX, boxY, boxW, boxH);

      const borderColor =
        this.activeSide === 0
          ? this.team.accentColor
          : this.activeSide === 1
            ? this.team.youkaiColor
            : '#facc15';
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(boxX, boxY, boxW, boxH);

      const speakerName =
        this.activeSide === 0
          ? this.team.humanNameJa
          : this.activeSide === 1
            ? this.team.youkaiNameJa
            : this.stage.bossNameJa;
      ctx.fillStyle = 'rgba(10, 6, 24, 0.92)';
      ctx.fillRect(boxX + 8, boxY - 11, 152, 18);
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(boxX + 8, boxY - 11, 152, 18);
      ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = borderColor;
      ctx.fillText(speakerName, boxX + 16, boxY + 2);

      ctx.font = '13px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#f8f5ff';
      for (let i = 0; i < this.lines.length; i++) {
        ctx.fillText(this.lines[i], boxX + 14, boxY + 28 + i * 21, boxW - 28);
      }

      ctx.font = '10px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = 'rgba(220, 205, 255, 0.72)';
      ctx.textAlign = 'right';
      ctx.fillText('Z / 点屏: 下一句 · Ctrl: 跳过 ▼', boxX + boxW - 10, boxY + boxH - 7);
    }

    ctx.restore();
  }
}
