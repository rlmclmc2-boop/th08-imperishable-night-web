import type { AssetManager } from './AssetManager';

export interface DrawOpts {
  alpha?: number;
  scaleX?: number;
  scaleY?: number;
  rotation?: number; // radians
  additive?: boolean;
  anchorX?: number; // 0.5 = center
  anchorY?: number;
}

export class SpriteRenderer {
  constructor(private assets: AssetManager) {}

  drawSprite(
    ctx: CanvasRenderingContext2D,
    anmKey: string,
    spriteId: number,
    x: number,
    y: number,
    opts?: DrawOpts,
  ): boolean {
    const sp = this.assets.getSprite(anmKey, spriteId);
    if (!sp) return false;
    const { img, rect } = sp;
    const ax = opts?.anchorX ?? 0.5;
    const ay = opts?.anchorY ?? 0.5;
    const sx = opts?.scaleX ?? 1;
    const sy = opts?.scaleY ?? 1;
    const rot = opts?.rotation ?? 0;
    const alpha = opts?.alpha ?? 1;
    const additive = opts?.additive ?? false;

    const needsTransform = rot !== 0 || sx !== 1 || sy !== 1;
    if (needsTransform || alpha !== 1 || additive) {
      ctx.save();
      if (alpha !== 1) ctx.globalAlpha *= alpha;
      if (additive) ctx.globalCompositeOperation = 'lighter';
      ctx.translate(x, y);
      if (rot !== 0) ctx.rotate(rot);
      if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
      ctx.drawImage(
        img,
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        -rect.w * ax,
        -rect.h * ay,
        rect.w,
        rect.h,
      );
      ctx.restore();
    } else {
      ctx.drawImage(
        img,
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        Math.round(x - rect.w * ax),
        Math.round(y - rect.h * ay),
        rect.w,
        rect.h,
      );
    }
    return true;
  }

  drawSpriteTL(
    ctx: CanvasRenderingContext2D,
    anmKey: string,
    spriteId: number,
    x: number,
    y: number,
    opts?: DrawOpts,
  ): boolean {
    return this.drawSprite(ctx, anmKey, spriteId, x, y, {
      ...opts,
      anchorX: 0,
      anchorY: 0,
    });
  }

  drawScriptFrame(
    ctx: CanvasRenderingContext2D,
    anmKey: string,
    scriptIdx: number,
    frameTick: number,
    x: number,
    y: number,
    opts?: DrawOpts,
  ): boolean {
    const info = this.assets.anmIndex[anmKey];
    if (!info) return false;
    const sc = info.scripts[String(scriptIdx)];
    if (!sc || sc.frames.length === 0) return false;
    const idx = Math.floor(frameTick / 5) % sc.frames.length;
    const spId = sc.frames[idx][1];
    return this.drawSprite(ctx, anmKey, spId, x, y, opts);
  }

  drawImageCover(ctx: CanvasRenderingContext2D, url: string, x: number, y: number, w: number, h: number, alpha = 1): boolean {
    const img = this.assets.getImage(url);
    if (!img) return false;
    if (alpha !== 1) {
      ctx.save();
      ctx.globalAlpha *= alpha;
      ctx.drawImage(img, x, y, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(img, x, y, w, h);
    }
    return true;
  }
}
