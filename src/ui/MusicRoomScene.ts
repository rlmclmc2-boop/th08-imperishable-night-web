import type { AssetManager } from '../assets/AssetManager';
import type { AudioEngine } from '../assets/AudioEngine';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import type { InputManager } from '../engine/InputManager';
import { SCREEN_H, SCREEN_W } from '../types';

export class MusicRoomScene {
  cursor = 0;
  private scroll = 0;
  private playingIdx = 0;

  constructor(
    private assets: AssetManager,
    private audio: AudioEngine,
  ) {}

  enter(): void {
    const cur = this.audio.getCurrentTrack();
    if (cur) {
      this.cursor = cur.id;
      this.playingIdx = cur.id;
    }
  }

  handleTap(x: number, y: number): void {
    const tracks = this.assets.bgmManifest;
    const n = tracks.length;
    if (n === 0) return;

    // Track rows (y=54..270)
    const visible = 9;
    for (let r = 0; r < visible; r++) {
      const ty = 54 + r * 24;
      if (x >= 30 && x <= SCREEN_W - 30 && y >= ty && y <= ty + 22) {
        const idx = this.scroll + r;
        if (idx < n) {
          this.cursor = idx;
          this.playingIdx = idx;
          this.audio.playSfx('se_ok00', 0.75, 50);
          void this.audio.playBgm(tracks[idx].key, true);
        }
        return;
      }
    }

    // Bottom comment area tap scrolls track list down/up
    if (y > 294 && y < 452) {
      if (x < SCREEN_W / 2) {
        this.cursor = Math.max(0, this.cursor - 4);
      } else {
        this.cursor = Math.min(n - 1, this.cursor + 4);
      }
      this.syncScroll();
      this.audio.playSfx('se_select00', 0.6, 35);
    }
  }

  private syncScroll(): void {
    const visible = 9;
    if (this.cursor < this.scroll) this.scroll = this.cursor;
    if (this.cursor >= this.scroll + visible) this.scroll = this.cursor - visible + 1;
  }

  update(input: InputManager, onBack: () => void): void {
    const tracks = this.assets.bgmManifest;
    const n = tracks.length;
    if (n === 0) {
      if (input.justPressed('bomb') || input.justPressed('pause')) onBack();
      return;
    }

    if (input.menuRepeat('up')) {
      this.cursor = (this.cursor + n - 1) % n;
      this.audio.playSfx('se_select00', 0.7, 35);
    }
    if (input.menuRepeat('down')) {
      this.cursor = (this.cursor + 1) % n;
      this.audio.playSfx('se_select00', 0.7, 35);
    }
    this.syncScroll();

    if (input.justPressed('shot')) {
      this.playingIdx = this.cursor;
      this.audio.playSfx('se_ok00', 0.75, 50);
      void this.audio.playBgm(tracks[this.cursor].key, true);
    }
    if (input.justPressed('bomb') || input.justPressed('pause')) {
      this.audio.playSfx('se_cancel00', 0.75, 50);
      onBack();
    }
  }

  render(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer): void {
    const ok = sprites.drawImageCover(ctx, './assets/img/music.jpg', 0, 0, SCREEN_W, SCREEN_H);
    if (!ok) {
      ctx.fillStyle = '#090516';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }
    ctx.save();
    ctx.fillStyle = 'rgba(8, 4, 20, 0.74)';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    ctx.textAlign = 'center';
    ctx.font = 'bold 21px "PingFang SC", "Microsoft YaHei", serif';
    ctx.fillStyle = '#fde68a';
    ctx.fillText('音乐室 — 全 21 首原版无损循环配乐', SCREEN_W / 2, 38);

    const tracks = this.assets.bgmManifest;
    const visible = 9;
    const lx = 34;
    const lw = SCREEN_W - 68;
    for (let r = 0; r < visible; r++) {
      const idx = this.scroll + r;
      if (idx >= tracks.length) break;
      const t = tracks[idx];
      const sel = idx === this.cursor;
      const playing = idx === this.playingIdx;
      const y = 54 + r * 24;

      if (sel) {
        ctx.fillStyle = 'rgba(124, 58, 237, 0.48)';
        ctx.fillRect(lx, y, lw, 22);
        ctx.strokeStyle = '#fde047';
        ctx.strokeRect(lx, y, lw, 22);
      }

      ctx.textAlign = 'left';
      ctx.font = sel ? 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif' : '12px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = playing ? '#4ade80' : sel ? '#fde047' : '#e2e8f0';
      const prefix = playing ? '♪ ' : '   ';
      ctx.fillText(`${prefix}No.${String(idx + 1).padStart(2, '0')}  ${t.title}`, lx + 8, y + 15, lw - 16);
    }

    // Playback progress & loop point indicator
    const pos = this.audio.getCurrentPlaybackPos();
    const barX = 34;
    const barY = 278;
    const barW = SCREEN_W - 68;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(barX, barY, barW, 6);
    const prog = Math.min(1, pos.elapsed / Math.max(1, pos.total));
    ctx.fillStyle = '#c084fc';
    ctx.fillRect(barX, barY, barW * prog, 6);
    const loopX = barX + barW * (pos.intro / Math.max(1, pos.total));
    ctx.fillStyle = '#fde047';
    ctx.fillRect(loopX, barY - 2, 2, 10);

    // ZUN Commentary Box (Chinese translated!)
    const activeTrack = tracks[this.cursor];
    if (activeTrack) {
      ctx.fillStyle = 'rgba(12, 6, 28, 0.86)';
      ctx.fillRect(34, 294, SCREEN_W - 68, 152);
      ctx.strokeStyle = 'rgba(196, 181, 253, 0.4)';
      ctx.strokeRect(34, 294, SCREEN_W - 68, 152);

      ctx.textAlign = 'left';
      ctx.font = 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#f5d0fe';
      ctx.fillText(activeTrack.subtitle || activeTrack.title, 46, 314, SCREEN_W - 92);

      ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#e2e8f0';
      const paragraphs = activeTrack.comment.split('\n');
      let cy = 335;
      const maxW = SCREEN_W - 92;
      for (const p of paragraphs) {
        let line = '';
        for (const ch of p) {
          if (ctx.measureText(line + ch).width > maxW) {
            if (cy <= 436) ctx.fillText(line, 46, cy);
            cy += 17;
            line = ch;
          } else {
            line += ch;
          }
        }
        if (line && cy <= 436) {
          ctx.fillText(line, 46, cy);
          cy += 17;
        }
      }
    }

    ctx.textAlign = 'center';
    ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(220, 205, 255, 0.82)';
    ctx.fillText('↑↓ / 点下方左右翻页 · Z / 点曲目播放 · X / 返回标题', SCREEN_W / 2, SCREEN_H - 12);
    ctx.restore();
  }
}
