import type { AudioEngine } from '../assets/AudioEngine';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import type { InputManager } from '../engine/InputManager';
import { SCREEN_H, SCREEN_W } from '../types';

export interface TitleMenuItem {
  id: 'start' | 'extra' | 'practice' | 'spell' | 'result' | 'music' | 'option';
  activeSprite: number;
  inactiveSprite: number;
  labelZh: string;
}

const MENU_ITEMS: TitleMenuItem[] = [
  { id: 'start', activeSprite: 1, inactiveSprite: 2, labelZh: '开始游戏' },
  { id: 'extra', activeSprite: 3, inactiveSprite: 4, labelZh: '附加关卡' },
  { id: 'practice', activeSprite: 5, inactiveSprite: 6, labelZh: '关卡练习' },
  { id: 'spell', activeSprite: 13, inactiveSprite: 14, labelZh: '符卡练习' },
  { id: 'result', activeSprite: 9, inactiveSprite: 10, labelZh: '成绩战历' },
  { id: 'music', activeSprite: 11, inactiveSprite: 12, labelZh: '音乐欣赏' },
  { id: 'option', activeSprite: 15, inactiveSprite: 16, labelZh: '环境设置' },
];

export class TitleScene {
  cursor = 0;
  private tick = 0;

  constructor(
    private audio: AudioEngine,
    private onSelect: (id: TitleMenuItem['id']) => void,
  ) {}

  enter(): void {
    this.tick = 0;
    void this.audio.playBgm('th08_01');
  }

  handleClick(x: number, y: number): void {
    if (x >= 320 && x <= 628) {
      for (let i = 0; i < MENU_ITEMS.length; i++) {
        const my = 186 + i * 34;
        if (y >= my - 4 && y <= my + 28) {
          this.cursor = i;
          this.audio.playSfx('se_ok00', 0.85, 50);
          this.onSelect(MENU_ITEMS[i].id);
          return;
        }
      }
    }
  }

  handleMouseMove(x: number, y: number): void {
    if (x >= 320 && x <= 628) {
      for (let i = 0; i < MENU_ITEMS.length; i++) {
        const my = 186 + i * 34;
        if (y >= my - 4 && y <= my + 28) {
          if (this.cursor !== i) {
            this.cursor = i;
            this.audio.playSfx('se_select00', 0.6, 40);
          }
          return;
        }
      }
    }
  }

  update(input: InputManager): void {
    this.tick++;
    if (input.menuRepeat('up')) {
      this.cursor = (this.cursor + MENU_ITEMS.length - 1) % MENU_ITEMS.length;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.menuRepeat('down')) {
      this.cursor = (this.cursor + 1) % MENU_ITEMS.length;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.justPressed('shot')) {
      this.audio.playSfx('se_ok00', 0.85, 50);
      this.onSelect(MENU_ITEMS[this.cursor].id);
    }
  }

  render(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer): void {
    const drawnBg = sprites.drawImageCover(ctx, './assets/img/title00.png', 0, 0, SCREEN_W, SCREEN_H);
    if (!drawnBg) {
      ctx.fillStyle = '#0c0618';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }

    // Moonlit sparkles
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 18; i++) {
      const sx = (i * 97 + this.tick * 0.25) % SCREEN_W;
      const sy = (i * 53 + Math.sin(this.tick * 0.02 + i) * 24 + SCREEN_H) % SCREEN_H;
      const a = 0.2 + 0.35 * Math.sin(this.tick * 0.06 + i * 1.7);
      ctx.fillStyle = `rgba(230, 210, 255, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Original Vertical Title Logo
    const logoSlide = Math.min(1, this.tick / 28);
    const logoY = (1 - logoSlide) * -28 + Math.sin(this.tick * 0.03) * 3;
    sprites.drawSpriteTL(ctx, 'title01', 0, 18, logoY, { alpha: logoSlide });

    // Menu entries: crisp Chinese labels + original glowing title01 sprites
    for (let i = 0; i < MENU_ITEMS.length; i++) {
      const item = MENU_ITEMS[i];
      const selected = i === this.cursor;
      const baseX = 368 + (selected ? -10 + Math.sin(this.tick * 0.14) * 2 : 0);
      const baseY = 186 + i * 34;

      ctx.save();
      if (selected) {
        const glow = ctx.createLinearGradient(baseX - 18, baseY, baseX + 250, baseY);
        glow.addColorStop(0, 'rgba(192, 132, 252, 0.45)');
        glow.addColorStop(1, 'rgba(192, 132, 252, 0.02)');
        ctx.fillStyle = glow;
        ctx.fillRect(baseX - 16, baseY, 260, 29);
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
        ctx.lineWidth = 1;
        ctx.strokeRect(baseX - 16, baseY, 260, 29);
      }

      // Chinese primary menu title
      ctx.font = selected
        ? 'bold 17px "PingFang SC", "Microsoft YaHei", sans-serif'
        : '15px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#000';
      ctx.fillText(selected ? `▶ ${item.labelZh}` : `   ${item.labelZh}`, baseX - 5, baseY + 21);
      ctx.fillStyle = selected ? '#fde047' : 'rgba(232, 224, 248, 0.88)';
      ctx.fillText(selected ? `▶ ${item.labelZh}` : `   ${item.labelZh}`, baseX - 6, baseY + 20);

      // Subtle original sprite badge on the right
      const spId = selected ? item.activeSprite : item.inactiveSprite;
      sprites.drawSpriteTL(ctx, 'title01', spId, baseX + 102, baseY + 3, {
        alpha: selected ? 0.92 : 0.55,
        scaleX: 0.72,
        scaleY: 0.72,
      });
      ctx.restore();
    }

    ctx.save();
    ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(235, 225, 255, 0.72)';
    ctx.textAlign = 'right';
    ctx.fillText('中文网页版 · 60fps · 支持键鼠与手机触控', SCREEN_W - 12, 18);
    ctx.restore();
  }
}
