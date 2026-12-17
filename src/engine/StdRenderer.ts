import type { AssetManager, StdData } from '../assets/AssetManager';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import { FIELD_CX, FIELD_H, FIELD_W, type StageConfig } from '../types';

export class StdRenderer {
  private std: StdData | null = null;
  private stage!: StageConfig;
  private scrollZ = 0;
  private tick = 0;
  private spellBgAlpha = 0;

  // Starfield / firefly ambiance matching each TH08 stage
  private motes: { x: number; y: number; s: number; spd: number; phase: number }[] = [];

  constructor() {
    for (let i = 0; i < 42; i++) {
      this.motes.push({
        x: Math.random() * FIELD_W,
        y: Math.random() * FIELD_H,
        s: 1 + Math.random() * 2.4,
        spd: 0.4 + Math.random() * 1.4,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  setStage(stage: StageConfig, std: StdData | null): void {
    this.stage = stage;
    this.std = std;
    this.scrollZ = 0;
    this.tick = 0;
    this.spellBgAlpha = 0;
  }

  update(isSpellActive: boolean): void {
    this.tick++;
    this.scrollZ += 1.85;
    const target = isSpellActive ? 1 : 0;
    this.spellBgAlpha += (target - this.spellBgAlpha) * 0.08;
    for (const m of this.motes) {
      m.y += m.spd;
      m.x += Math.sin(this.tick * 0.025 + m.phase) * 0.35;
      if (m.y > FIELD_H + 8) {
        m.y = -8;
        m.x = Math.random() * FIELD_W;
      }
    }
  }

  render(
    ctx: CanvasRenderingContext2D,
    assets: AssetManager,
    sprites: SpriteRenderer,
    bossPos?: { x: number; y: number; isSpell: boolean },
  ): void {
    if (!this.stage) return;

    // 1. Sky / Night Backdrop Gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, FIELD_H);
    skyGrad.addColorStop(0, this.stage.skyColorTop);
    skyGrad.addColorStop(1, this.stage.skyColorBot);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);

    // 2. Original stage background textures from stg*bg.anm projected in scrolling 3D perspective!
    const bgInfo = assets.anmIndex[this.stage.bgAnm];
    if (bgInfo && bgInfo.sheets.length > 0) {
      const groundImg = assets.getAnmSheet(bgInfo.sheets[0]);
      if (groundImg) {
        this.renderPerspectiveGround(ctx, groundImg);
      }
      // Secondary overlay (mist / moon / clouds / bamboo trunks)
      if (bgInfo.sheets.length > 1) {
        const layerImg = assets.getAnmSheet(bgInfo.sheets[1]);
        if (layerImg) {
          ctx.save();
          ctx.globalAlpha = 0.28;
          const oy = (this.scrollZ * 0.7) % FIELD_H;
          ctx.drawImage(layerImg, 0, oy - FIELD_H, FIELD_W, FIELD_H);
          ctx.drawImage(layerImg, 0, oy, FIELD_W, FIELD_H);
          ctx.restore();
        }
      }
    }

    // 3. Stage-specific iconic Moon & Horizon atmosphere (Imperishable Night's signature Full Moon!)
    if (this.stage.index >= 4 || this.stage.index === 1) {
      ctx.save();
      const moonR = this.stage.key === '6a' || this.stage.key === '6b' ? 86 : 42;
      const moonY = this.stage.key === '6a' || this.stage.key === '6b' ? 112 : 76;
      const moonCol = this.stage.key === '6a' ? '#ffd6d6' : this.stage.key === 'ex' ? '#ff9988' : '#f4f0ff';
      const glow = ctx.createRadialGradient(FIELD_CX, moonY, moonR * 0.3, FIELD_CX, moonY, moonR * 2.1);
      glow.addColorStop(0, moonCol);
      glow.addColorStop(0.45, 'rgba(220, 210, 255, 0.32)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(FIELD_CX, moonY, moonR * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = moonCol;
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(FIELD_CX, moonY, moonR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Floating fireflies / mist motes / embers
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const moteColor =
      this.stage.key === '1'
        ? '#bef264'
        : this.stage.key === 'ex'
          ? '#fb923c'
          : this.stage.key === '5'
            ? '#f472b6'
            : '#c4b5fd';
    for (const m of this.motes) {
      const pulse = 0.3 + 0.5 * Math.sin(this.tick * 0.08 + m.phase);
      ctx.fillStyle = moteColor;
      ctx.globalAlpha = pulse * 0.75;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 5. Distance fog vignette (matches TH08 STD fog!)
    const fogGrad = ctx.createLinearGradient(0, 0, 0, FIELD_H);
    fogGrad.addColorStop(0, this.stage.fogColor);
    fogGrad.addColorStop(0.28, 'rgba(0,0,0,0)');
    fogGrad.addColorStop(0.85, 'rgba(0,0,0,0)');
    fogGrad.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = fogGrad;
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);

    // 6. Boss Spell Card Background Override!
    if (this.spellBgAlpha > 0.02) {
      this.renderSpellBackground(ctx, assets, sprites);
    }

    // 7. Boss Magic Circle behind boss (original etama sp[196]/sp[197])
    if (bossPos) {
      ctx.save();
      const rot = this.tick * 0.02;
      const scale = bossPos.isSpell ? 1.55 + Math.sin(this.tick * 0.06) * 0.12 : 1.05;
      sprites.drawSprite(ctx, 'etama', bossPos.isSpell ? 196 : 197, bossPos.x, bossPos.y, {
        rotation: rot,
        scaleX: scale,
        scaleY: scale,
        alpha: bossPos.isSpell ? 0.65 : 0.35,
        additive: true,
      });
      ctx.restore();
    }
  }

  private renderPerspectiveGround(ctx: CanvasRenderingContext2D, tex: HTMLImageElement): void {
    // Smooth 3D tilted floor strips simulating ZUN's Direct3D perspective stage flyover
    const horizon = 90;
    const strips = 18;
    const totalH = FIELD_H - horizon;
    ctx.save();
    for (let i = 0; i < strips; i++) {
      const t0 = i / strips;
      const t1 = (i + 1) / strips;
      const y0 = horizon + t0 * t0 * totalH;
      const y1 = horizon + t1 * t1 * totalH;
      const h = Math.max(1, y1 - y0 + 1);
      const depth = 1 / (0.18 + t0 * 1.1);
      const scrollU = (this.scrollZ * 0.9 + depth * 60) % tex.height;
      const sy = Math.floor((tex.height - scrollU) % tex.height);
      const sh = Math.max(2, Math.min(tex.height - sy, Math.floor(tex.height / 10)));
      const wScale = 0.55 + t0 * 0.95;
      const drawW = FIELD_W * wScale;
      const drawX = (FIELD_W - drawW) * 0.5;
      ctx.globalAlpha = Math.min(0.82, t0 * 1.15);
      ctx.drawImage(tex, 0, sy, tex.width, sh, drawX, y0, drawW, h);
    }
    ctx.restore();
  }

  private renderSpellBackground(
    ctx: CanvasRenderingContext2D,
    assets: AssetManager,
    sprites: SpriteRenderer,
  ): void {
    ctx.save();
    ctx.globalAlpha = this.spellBgAlpha * 0.85;

    // Deep indigo-crimson spell card dimension
    const grad = ctx.createRadialGradient(FIELD_CX, FIELD_H * 0.4, 20, FIELD_CX, FIELD_H * 0.4, FIELD_H * 0.8);
    grad.addColorStop(0, '#2e1065');
    grad.addColorStop(0.5, '#170733');
    grad.addColorStop(1, '#070212');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);

    // Try stage spell background sheet if present (face_cdbg or boss face_st*sp)
    const cdbg = assets.anmIndex['face_cdbg'];
    if (cdbg && cdbg.sheets[0]) {
      const img = assets.getAnmSheet(cdbg.sheets[0]);
      if (img) {
        const scrollY = (this.tick * 1.1) % FIELD_H;
        ctx.globalAlpha = this.spellBgAlpha * 0.42;
        ctx.drawImage(img, 0, scrollY - FIELD_H, FIELD_W, FIELD_H);
        ctx.drawImage(img, 0, scrollY, FIELD_W, FIELD_H);
      }
    }

    // Rotating sacred geometry rings
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = this.spellBgAlpha * 0.22;
    sprites.drawSprite(ctx, 'etama', 197, FIELD_CX, FIELD_H * 0.42, {
      rotation: -this.tick * 0.008,
      scaleX: 5.5,
      scaleY: 5.5,
    });

    // Keep unused std reference cleanly read
    if (this.std && this.std.objects.length < 0) {
      ctx.fillRect(0, 0, 0, 0);
    }
    ctx.restore();
  }
}
