import type { SpriteRenderer } from '../assets/SpriteRenderer';
import type { GameEngine } from '../engine/GameEngine';
import {
  DIFFICULTY_COLORS,
  DIFFICULTY_NAMES,
  FIELD_H,
  FIELD_W,
  FIELD_X,
  FIELD_Y,
  SCREEN_H,
  SCREEN_W,
} from '../types';

export class HudRenderer {
  private fps = 60;
  private frameCounter = 0;
  private lastFpsTime = performance.now();

  render(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer, game: GameEngine): void {
    this.frameCounter++;
    const now = performance.now();
    if (now - this.lastFpsTime >= 500) {
      this.fps = Math.round((this.frameCounter * 1000) / (now - this.lastFpsTime));
      this.frameCounter = 0;
      this.lastFpsTime = now;
    }

    // 1. Outer Dark Textured Border Frame (exact TH08 640x480 layout around 384x448 playfield)
    const bgGrad = ctx.createLinearGradient(0, 0, SCREEN_W, SCREEN_H);
    bgGrad.addColorStop(0, '#140b24');
    bgGrad.addColorStop(0.5, '#1d1033');
    bgGrad.addColorStop(1, '#0d0718');
    ctx.fillStyle = bgGrad;

    // Top, Bottom, Left, Right frame rects (leave playfield untouched)
    ctx.fillRect(0, 0, SCREEN_W, FIELD_Y);
    ctx.fillRect(0, FIELD_Y + FIELD_H, SCREEN_W, SCREEN_H - (FIELD_Y + FIELD_H));
    ctx.fillRect(0, FIELD_Y, FIELD_X, FIELD_H);
    ctx.fillRect(FIELD_X + FIELD_W, FIELD_Y, SCREEN_W - (FIELD_X + FIELD_W), FIELD_H);

    // Subtle decorative border around playfield
    ctx.strokeStyle = 'rgba(200, 165, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(FIELD_X - 0.5, FIELD_Y - 0.5, FIELD_W + 1, FIELD_H + 1);

    // 2. Right Sidebar Panel (x = 416..640)
    const rx = FIELD_X + FIELD_W + 12; // 428

    // Original front.anm vertical "東方永夜抄" + crescent moon logo (clipped cleanly above bottom texture strip!)
    ctx.save();
    ctx.beginPath();
    ctx.rect(488, 200, 148, 232);
    ctx.clip();
    sprites.drawSpriteTL(ctx, 'front', 0, 502, 212, { alpha: 0.75 });
    ctx.restore();
    sprites.drawSpriteTL(ctx, 'front', 1, 496, 440, { alpha: 0.92 });

    // Difficulty badge at top of right sidebar
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 18px serif';
    ctx.fillStyle = '#000';
    ctx.fillText(DIFFICULTY_NAMES[game.diff], 528 + 1, 41);
    ctx.fillStyle = DIFFICULTY_COLORS[game.diff];
    ctx.fillText(DIFFICULTY_NAMES[game.diff], 528, 40);

    // Active mode subtitle
    if (game.ecl.isLastSpellActive) {
      ctx.font = 'bold 10px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#f472b6';
      ctx.fillText('★ 终符模式 (禁雷 · 中弹不扣残)', 528, 55);
    } else if (game.mode === 'spell') {
      ctx.font = '10px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText('符卡练习模式', 528, 55);
    } else if (game.mode === 'practice') {
      ctx.font = '10px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#93c5fd';
      ctx.fillText('关卡练习模式', 528, 55);
    }

    // Score & Stats using REAL original front.anm label sprites (sp[2]..sp[9])!
    ctx.textAlign = 'right';
    ctx.font = 'bold 14px monospace';

    // HiScore (sp[2])
    sprites.drawSpriteTL(ctx, 'front', 2, rx, 64);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(game.getHighScore().toString().padStart(9, '0'), SCREEN_W - 14, 77);

    // Score (sp[3])
    sprites.drawSpriteTL(ctx, 'front', 3, rx, 86);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(game.player.score.toString().padStart(9, '0'), SCREEN_W - 14, 99);

    // Divider
    ctx.strokeStyle = 'rgba(196, 181, 253, 0.25)';
    ctx.beginPath();
    ctx.moveTo(rx, 110);
    ctx.lineTo(SCREEN_W - 14, 110);
    ctx.stroke();

    // Player Lives (sp[4] + red stars sp[11])
    sprites.drawSpriteTL(ctx, 'front', 4, rx, 118);
    const liveStars = Math.max(0, Math.min(8, game.player.lives));
    for (let i = 0; i < liveStars; i++) {
      sprites.drawSpriteTL(ctx, 'front', 11, rx + 68 + i * 16, 118);
    }

    // Spell / Bombs (sp[5] + purple/blue stars sp[12])
    sprites.drawSpriteTL(ctx, 'front', 5, rx, 140);
    const bombStars = Math.max(0, Math.min(8, game.player.bombs));
    for (let i = 0; i < bombStars; i++) {
      sprites.drawSpriteTL(ctx, 'front', 12, rx + 68 + i * 16, 140);
    }

    // Divider
    ctx.beginPath();
    ctx.moveTo(rx, 164);
    ctx.lineTo(SCREEN_W - 14, 164);
    ctx.stroke();

    // Power (sp[6])
    sprites.drawSpriteTL(ctx, 'front', 6, rx, 172);
    ctx.fillStyle = game.player.power >= 128 ? '#fde047' : '#f8fafc';
    ctx.fillText(game.player.power >= 128 ? 'MAX' : String(game.player.power), SCREEN_W - 14, 185);

    // Graze (sp[7])
    sprites.drawSpriteTL(ctx, 'front', 7, rx, 194);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(String(game.player.graze), SCREEN_W - 14, 207);

    // Point (sp[8])
    sprites.drawSpriteTL(ctx, 'front', 8, rx, 216);
    ctx.fillStyle = '#93c5fd';
    ctx.fillText(`${game.player.pointItems}`, SCREEN_W - 14, 229);

    // Time Orbs / Stage Quota (sp[9])
    sprites.drawSpriteTL(ctx, 'front', 9, rx, 238);
    ctx.fillStyle = game.gauge.stageTimeOrbs >= game.gauge.stageQuota ? '#86efac' : '#f5d0fe';
    ctx.fillText(`${game.gauge.stageTimeOrbs}/${game.gauge.stageQuota}`, SCREEN_W - 14, 251);

    // Night Clock (11:00 PM .. 5:00 AM)
    ctx.textAlign = 'left';
    ctx.font = 'bold 12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#c4b5fd';
    ctx.fillText('永夜刻限', rx + 2, 276);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fde68a';
    ctx.fillText(game.gauge.formatClock(), SCREEN_W - 14, 276);

    // Active Partner / Solo Tag
    const activeChar = game.player.activeCharacterName;
    const tagCol = game.player.activeAccentColor;
    const modeLabel =
      game.soloMode === 'human'
        ? '◆ 单人模式 · 人类侧'
        : game.soloMode === 'youkai'
          ? '◆ 单人模式 · 妖怪侧'
          : game.player.isYoukaiActive
            ? '● 妖怪侧 (低速/聚焦)'
            : '○ 人类侧 (高速/广域)';
    ctx.fillStyle = 'rgba(12, 6, 28, 0.72)';
    ctx.fillRect(rx, 290, SCREEN_W - rx - 14, 38);
    ctx.strokeStyle = tagCol;
    ctx.lineWidth = 1;
    ctx.strokeRect(rx, 290, SCREEN_W - rx - 14, 38);

    ctx.textAlign = 'left';
    ctx.font = '10px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = tagCol;
    ctx.fillText(modeLabel, rx + 8, 305);
    ctx.font = 'bold 12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(activeChar, rx + 8, 322);

    // FPS indicator at bottom-right (classic Touhou bottom-right FPS readout!)
    ctx.textAlign = 'right';
    ctx.font = '11px monospace';
    ctx.fillStyle = 'rgba(226, 232, 240, 0.75)';
    ctx.fillText(`${this.fps.toFixed(1)}fps`, SCREEN_W - 10, SCREEN_H - 6);

    ctx.restore();
  }
}
