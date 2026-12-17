import type { AudioEngine } from '../assets/AudioEngine';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import type { InputManager } from '../engine/InputManager';
import {
  DIFFICULTY_SHORT,
  SCREEN_H,
  SCREEN_W,
  TEAMS,
  type Difficulty,
  type SaveData,
  type TeamId,
} from '../types';

export class OverlayScenes {
  optCursor = 0;
  resTab = 0; // 0 = High Scores, 1 = Spell Card History
  resScroll = 0;
  endingRoute: '6a' | '6b' | 'ex' = '6b';
  endingTeam: TeamId = 0;
  endingScore = 0;
  endingTick = 0;

  constructor(
    private audio: AudioEngine,
    private save: SaveData,
    private onSave: () => void,
    private onApplyOptions: () => void,
  ) {}

  handleResultTap(_x: number, y: number): void {
    if (y < 72 || y > 430) {
      this.resTab = 1 - this.resTab;
      this.resScroll = 0;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
  }

  handleOptionTap(x: number, y: number, onBack: () => void): void {
    for (let i = 0; i < 7; i++) {
      const ry = 96 + i * 48;
      if (x >= 80 && x <= SCREEN_W - 80 && y >= ry && y <= ry + 38) {
        this.optCursor = i;
        if (i === 6) {
          this.audio.playSfx('se_ok00', 0.8, 50);
          onBack();
          return;
        }
        const dir = x < SCREEN_W * 0.65 ? -1 : 1;
        this.adjustOption(i, dir);
        return;
      }
    }
  }

  private adjustOption(idx: number, dir: number): void {
    const opts = this.save.options;
    if (idx === 0) opts.startingLives = Math.max(1, Math.min(5, opts.startingLives + dir));
    else if (idx === 1) opts.startingBombs = Math.max(1, Math.min(3, opts.startingBombs + dir));
    else if (idx === 2) opts.bgmVolume = Math.max(0, Math.min(100, opts.bgmVolume + dir * 10));
    else if (idx === 3) opts.sfxVolume = Math.max(0, Math.min(100, opts.sfxVolume + dir * 10));
    else if (idx === 4) opts.showHitboxAlways = !opts.showHitboxAlways;
    else if (idx === 5) opts.pixelSmooth = !opts.pixelSmooth;
    this.audio.playSfx('se_select00', 0.65, 35);
    this.onApplyOptions();
    this.onSave();
  }

  updateResult(input: InputManager, onBack: () => void): void {
    if (input.menuRepeat('left') || input.menuRepeat('right')) {
      this.resTab = 1 - this.resTab;
      this.resScroll = 0;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (this.resTab === 1) {
      const total = Object.keys(this.save.spellRecords).length;
      if (input.menuRepeat('up')) this.resScroll = Math.max(0, this.resScroll - 1);
      if (input.menuRepeat('down')) this.resScroll = Math.min(Math.max(0, total - 11), this.resScroll + 1);
    }
    if (input.justPressed('bomb') || input.justPressed('pause')) {
      this.audio.playSfx('se_cancel00', 0.75, 50);
      onBack();
    }
  }

  renderResult(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer): void {
    const ok = sprites.drawImageCover(ctx, './assets/img/result.jpg', 0, 0, SCREEN_W, SCREEN_H);
    if (!ok) {
      ctx.fillStyle = '#090516';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }
    ctx.save();
    ctx.fillStyle = 'rgba(8, 4, 22, 0.76)';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    ctx.textAlign = 'center';
    ctx.font = 'bold 22px "PingFang SC", "Microsoft YaHei", serif';
    ctx.fillStyle = '#fde68a';
    ctx.fillText(
      this.resTab === 0 ? '成绩记录 — 最高分榜' : '成绩记录 — 御札战历（符卡收取率）',
      SCREEN_W / 2,
      44,
    );

    if (this.resTab === 0) {
      const cols: Difficulty[] = [0, 1, 2, 3, 4];
      ctx.font = 'bold 12px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#c4b5fd';
      ctx.textAlign = 'left';
      ctx.fillText('自机组合', 36, 86);
      cols.forEach((d, i) => {
        ctx.textAlign = 'right';
        ctx.fillText(DIFFICULTY_SHORT[d], 245 + i * 94, 86);
      });

      TEAMS.forEach((t, r) => {
        const y = 114 + r * 68;
        ctx.fillStyle = 'rgba(22, 12, 46, 0.72)';
        ctx.fillRect(32, y - 18, SCREEN_W - 64, 52);
        ctx.strokeStyle = 'rgba(196, 181, 253, 0.25)';
        ctx.strokeRect(32, y - 18, SCREEN_W - 64, 52);

        ctx.textAlign = 'left';
        ctx.font = 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = t.accentColor;
        ctx.fillText(t.teamNameJa, 42, y + 2);
        ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(`${t.humanNameJa} & ${t.youkaiNameJa}`, 42, y + 20);

        ctx.font = '12px monospace';
        cols.forEach((d, c) => {
          const val = this.save.highScores[`${t.id}_${d}`] ?? 0;
          ctx.textAlign = 'right';
          ctx.fillStyle = val > 0 ? '#fde047' : '#64748b';
          ctx.fillText(val > 0 ? val.toLocaleString() : '---', 245 + c * 94, y + 10);
        });
      });
    } else {
      const entries = Object.entries(this.save.spellRecords);
      if (entries.length === 0) {
        ctx.font = '15px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText('尚无遭遇过的符卡记录，快去挑战吧！', SCREEN_W / 2, 220);
      } else {
        const slice = entries.slice(this.resScroll, this.resScroll + 11);
        slice.forEach(([key, rec], i) => {
          const y = 78 + i * 32;
          const [stg, name] = key.split(':');
          ctx.fillStyle = 'rgba(18, 10, 38, 0.75)';
          ctx.fillRect(36, y, SCREEN_W - 72, 27);
          ctx.textAlign = 'left';
          ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
          ctx.fillStyle = rec.captured > 0 ? '#fde047' : '#e2e8f0';
          ctx.fillText(`[${stg.toUpperCase()}面] ${name}`, 46, y + 18, 370);
          ctx.textAlign = 'right';
          ctx.font = '12px monospace';
          ctx.fillStyle = rec.captured > 0 ? '#4ade80' : '#f87171';
          ctx.fillText(`收取 ${rec.captured} / ${rec.seen}`, SCREEN_W - 46, y + 18);
        });
      }
    }

    ctx.textAlign = 'center';
    ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(220, 205, 255, 0.82)';
    ctx.fillText('←→ / 点击顶部切换页签（最高分 / 御札战历）· X / 返回标题', SCREEN_W / 2, SCREEN_H - 16);
    ctx.restore();
  }

  updateOption(input: InputManager, onBack: () => void): void {
    const rows = 7;
    if (input.menuRepeat('up')) {
      this.optCursor = (this.optCursor + rows - 1) % rows;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.menuRepeat('down')) {
      this.optCursor = (this.optCursor + 1) % rows;
      this.audio.playSfx('se_select00', 0.7, 40);
    }

    const left = input.menuRepeat('left');
    const right = input.menuRepeat('right');
    const confirm = input.justPressed('shot');

    if (left || right || confirm) {
      if (this.optCursor === 6 && confirm) {
        this.audio.playSfx('se_ok00', 0.8, 50);
        onBack();
        return;
      }
      if (this.optCursor < 6 && (left || right || this.optCursor >= 4)) {
        this.adjustOption(this.optCursor, left ? -1 : 1);
      }
    }

    if (input.justPressed('bomb') || input.justPressed('pause')) {
      this.audio.playSfx('se_cancel00', 0.75, 50);
      onBack();
    }
  }

  renderOption(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer): void {
    const ok = sprites.drawImageCover(ctx, './assets/img/select00.png', 0, 0, SCREEN_W, SCREEN_H);
    if (!ok) {
      ctx.fillStyle = '#090516';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }
    ctx.save();
    ctx.fillStyle = 'rgba(8, 4, 22, 0.74)';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    ctx.textAlign = 'center';
    ctx.font = 'bold 24px "PingFang SC", "Microsoft YaHei", serif';
    ctx.fillStyle = '#f5d0fe';
    ctx.fillText('环境设置', SCREEN_W / 2, 54);

    const o = this.save.options;
    const rows: [string, string][] = [
      ['初始残机数（Player）', `${o.startingLives}`],
      ['初始符卡数（Spell）', `${o.startingBombs}`],
      ['背景音乐音量（BGM）', `${o.bgmVolume}%`],
      ['游戏音效音量（SE）', `${o.sfxVolume}%`],
      ['常驻显示中弹判定点', o.showHitboxAlways ? '开启' : '关闭'],
      ['画面平滑插值渲染', o.pixelSmooth ? '开启' : '关闭'],
      ['返回标题画面', ''],
    ];

    rows.forEach(([label, val], i) => {
      const sel = i === this.optCursor;
      const y = 96 + i * 48;
      ctx.fillStyle = sel ? 'rgba(109, 40, 217, 0.55)' : 'rgba(16, 8, 32, 0.72)';
      ctx.fillRect(86, y, SCREEN_W - 172, 38);
      ctx.strokeStyle = sel ? '#fde047' : 'rgba(196, 181, 253, 0.25)';
      ctx.strokeRect(86, y, SCREEN_W - 172, 38);

      ctx.textAlign = 'left';
      ctx.font = sel ? 'bold 14px "PingFang SC", "Microsoft YaHei", sans-serif' : '14px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = sel ? '#fde047' : '#e2e8f0';
      ctx.fillText(label, 106, y + 24);

      if (val) {
        ctx.textAlign = 'right';
        ctx.font = 'bold 14px "PingFang SC", "Microsoft YaHei", monospace';
        ctx.fillStyle = sel ? '#ffffff' : '#93c5fd';
        ctx.fillText(`◀  ${val}  ▶`, SCREEN_W - 106, y + 24);
      }
    });

    ctx.textAlign = 'center';
    ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(220, 205, 255, 0.82)';
    ctx.fillText('↑↓ 选择 · ←→ / 点条目左右调整数值 · X / 返回标题', SCREEN_W / 2, SCREEN_H - 16);
    ctx.restore();
  }

  enterEnding(route: '6a' | '6b' | 'ex', team: TeamId, score: number): void {
    this.endingRoute = route;
    this.endingTeam = team;
    this.endingScore = score;
    this.endingTick = 0;
    void this.audio.playBgm(route === '6b' || route === 'ex' ? 'th08_17' : 'th08_16', true);
  }

  updateEnding(input: InputManager, onDone: () => void): void {
    this.endingTick++;
    if (this.endingTick > 60 && (input.justPressed('shot') || input.justPressed('pause') || input.justPressed('bomb'))) {
      this.audio.playSfx('se_ok00', 0.8, 50);
      onDone();
    }
  }

  renderEnding(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer): void {
    const cg =
      this.endingRoute === '6b'
        ? `./assets/img/end0${this.endingTeam}c0.jpg`
        : `./assets/img/end0${this.endingTeam}.jpg`;
    const ok =
      sprites.drawImageCover(ctx, cg, 0, 0, SCREEN_W, SCREEN_H) ||
      sprites.drawImageCover(ctx, './assets/img/staff00.jpg', 0, 0, SCREEN_W, SCREEN_H);
    if (!ok) {
      ctx.fillStyle = '#070412';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }

    ctx.save();
    ctx.fillStyle = 'rgba(6, 3, 18, 0.62)';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    const team = TEAMS[this.endingTeam];
    ctx.textAlign = 'center';
    ctx.font = 'bold 26px "PingFang SC", "Microsoft YaHei", serif';
    ctx.fillStyle = '#fde68a';
    const title =
      this.endingRoute === '6b'
        ? '真结局 — 真正满月之夜'
        : this.endingRoute === 'ex'
          ? '附加面通关 — 蓬莱的不死鸟'
          : '普通结局 — 越过虚假之月';
    ctx.fillText(title, SCREEN_W / 2, 120);

    ctx.font = '15px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(`通关组合：${team.teamNameJa}（${team.humanNameJa} & ${team.youkaiNameJa}）`, SCREEN_W / 2, 180);

    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = '#f0abfc';
    ctx.fillText(`最终得分：${this.endingScore.toLocaleString()}`, SCREEN_W / 2, 232);

    ctx.font = '13px "PingFang SC", "Microsoft YaHei", serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('漫长的永夜终于迎来黎明，宁静的满月再次照耀幻想乡。', SCREEN_W / 2, 295);
    ctx.fillText('东方永夜抄 ～ Imperishable Night.', SCREEN_W / 2, 330);
    ctx.fillText('原作与美术音乐版权归属：上海爱丽丝幻乐团 (ZUN)', SCREEN_W / 2, 358);

    ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.fillText('按 Z / Esc 或点击屏幕返回标题画面', SCREEN_W / 2, SCREEN_H - 34);
    ctx.restore();
  }
}
