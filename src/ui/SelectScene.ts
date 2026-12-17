import type { AssetManager } from '../assets/AssetManager';
import type { AudioEngine } from '../assets/AudioEngine';
import type { SpriteRenderer } from '../assets/SpriteRenderer';
import type { InputManager } from '../engine/InputManager';
import {
  DIFFICULTY_COLORS,
  DIFFICULTY_SHORT,
  SCREEN_H,
  SCREEN_W,
  STAGES,
  TEAMS,
  type Difficulty,
  type SaveData,
  type SpellCardMeta,
  type StageKey,
  type TeamId,
} from '../types';

const DIFF_DESCS: Record<number, { title: string; sub: string }> = {
  0: { title: '简单 (Easy) — 初学者推荐', sub: '适合不擅长弹幕射击的玩家，刻符目标也较为宽松。' },
  1: { title: '普通 (Normal) — 标准难度', sub: '适合大多数玩家的标准永夜抄体验，节奏与密度均衡。' },
  2: { title: '困难 (Hard) — 高手进阶', sub: '街机级高密度弹幕，道中中 Boss 也会发动强力符卡。' },
  3: { title: '疯狂 (Lunatic) — 终极挑战', sub: '突破常识的狂暴弹幕风暴，体验幻想乡最深邃的永夜。' },
  4: { title: '附加 (Extra) — 蓬莱的不死鸟', sub: '高难度附加关卡与藤原妹红专属符卡挑战。' },
};

export type SpellDiffFilter = -1 | Difficulty; // -1 = All

export class SelectScene {
  diffCursor: Difficulty = 1;
  teamCursor: TeamId = 0;
  stageCursor = 0;
  spellCursor = 0;
  spellDiffFilter: SpellDiffFilter = -1;
  private spellScroll = 0;
  private tick = 0;
  private allSpells: SpellCardMeta[] = [];
  private filteredSpells: SpellCardMeta[] = [];

  constructor(
    private assets: AssetManager,
    private audio: AudioEngine,
    private save: SaveData,
  ) {}

  initSpellList(): void {
    const seen = new Set<string>();
    const list: SpellCardMeta[] = [];
    for (const sc of this.assets.spellCards) {
      if (!sc.ecl.endsWith('sp')) continue;
      const key = `${sc.ecl}:${sc.sub}:${sc.diff ?? 0}:${sc.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(sc);
    }
    this.allSpells = list;
    this.setSpellFilter(-1);
  }

  setSpellFilter(filter: SpellDiffFilter): void {
    this.spellDiffFilter = filter;
    if (filter === -1) {
      this.filteredSpells = this.allSpells;
    } else {
      const bit = filter === 4 ? 16 : 1 << filter;
      this.filteredSpells = this.allSpells.filter((sc) => {
        if (sc.diffMask !== undefined) return (sc.diffMask & bit) !== 0;
        return (sc.diff ?? 1) === filter;
      });
    }
    this.spellCursor = 0;
    this.spellScroll = 0;
  }

  getStageKeyForSpell(sc: SpellCardMeta): StageKey {
    if (sc.ecl.startsWith('ecldata1')) return '1';
    if (sc.ecl.startsWith('ecldata2')) return '2';
    if (sc.ecl.startsWith('ecldata3')) return '3';
    if (sc.ecl.startsWith('ecldata4a')) return '4a';
    if (sc.ecl.startsWith('ecldata4b')) return '4b';
    if (sc.ecl.startsWith('ecldata5')) return '5';
    if (sc.ecl.startsWith('ecldata6')) return '6a';
    if (sc.ecl.startsWith('ecldata7')) return '6b';
    return 'ex';
  }

  // Mobile/Mouse Tap Handlers
  handleDifficultyTap(x: number, y: number, allowExtra: boolean, onConfirm: (d: Difficulty) => void): void {
    const count = allowExtra ? 5 : 4;
    const step = allowExtra ? 72 : 86;
    const startY = allowExtra ? 78 : 92;
    const bh = allowExtra ? 60 : 70;
    for (let i = 0; i < count; i++) {
      const by = startY + i * step;
      if (x >= 90 && x <= 550 && y >= by && y <= by + bh) {
        this.diffCursor = i as Difficulty;
        this.audio.playSfx('se_ok00', 0.85, 50);
        onConfirm(this.diffCursor);
        return;
      }
    }
  }

  handleCharacterTap(x: number, y: number, onConfirm: (t: TeamId) => void): void {
    if (y >= 365 && y <= 425 && x >= 285 && x <= 617) {
      for (let i = 0; i < 4; i++) {
        const tx = 305 + i * 76;
        if (x >= tx - 6 && x <= tx + 68) {
          this.teamCursor = i as TeamId;
          this.audio.playSfx('se_select00', 0.7, 40);
          return;
        }
      }
    }
    if (x < 90 && y > 120 && y < 380) {
      this.teamCursor = (((this.teamCursor as number) + 3) % 4) as TeamId;
      this.audio.playSfx('se_select00', 0.7, 40);
      return;
    }
    if (x >= 285 && x <= 617 && y >= 74 && y <= 364) {
      this.audio.playSfx('se_ok00', 0.85, 50);
      onConfirm(this.teamCursor);
      return;
    }
    if (x >= 90 && x < 285 && y > 100 && y < 420) {
      this.teamCursor = (((this.teamCursor as number) + 1) % 4) as TeamId;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
  }

  handleStagePracticeTap(
    x: number,
    y: number,
    onChangeDiff: (d: Difficulty) => void,
    onConfirm: (stg: StageKey) => void,
  ): void {
    // Top difficulty bar (y=48..74)
    if (y >= 46 && y <= 76) {
      for (let d = 0; d < 4; d++) {
        const tx = 120 + d * 102;
        if (x >= tx && x <= tx + 92) {
          this.diffCursor = d as Difficulty;
          onChangeDiff(this.diffCursor);
          this.audio.playSfx('se_select00', 0.7, 40);
          return;
        }
      }
    }
    for (let i = 0; i < STAGES.length; i++) {
      const by = 82 + i * 39;
      if (x >= 50 && x <= SCREEN_W - 50 && y >= by && y <= by + 33) {
        this.stageCursor = i;
        this.audio.playSfx('se_ok00', 0.85, 50);
        onConfirm(STAGES[i].key);
        return;
      }
    }
  }

  handleSpellPracticeTap(x: number, y: number, onConfirm: (sc: SpellCardMeta) => void): void {
    // Top difficulty filter pills (y=46..72): All(-1), 0, 1, 2, 3, 4
    if (y >= 44 && y <= 74) {
      const filters: SpellDiffFilter[] = [-1, 0, 1, 2, 3, 4];
      for (let i = 0; i < filters.length; i++) {
        const tx = 36 + i * 95;
        if (x >= tx && x <= tx + 88) {
          this.setSpellFilter(filters[i]);
          this.audio.playSfx('se_select00', 0.7, 40);
          return;
        }
      }
    }

    const n = this.filteredSpells.length;
    if (n === 0) return;
    if (y >= 428) {
      if (x < SCREEN_W / 2) {
        this.spellCursor = Math.max(0, this.spellCursor - 10);
      } else {
        this.spellCursor = Math.min(n - 1, this.spellCursor + 10);
      }
      this.syncSpellScroll();
      this.audio.playSfx('se_select00', 0.65, 35);
      return;
    }
    const visibleRows = 11;
    for (let row = 0; row < visibleRows; row++) {
      const by = 80 + row * 31;
      if (x >= 30 && x <= SCREEN_W - 30 && y >= by && y <= by + 27) {
        const idx = this.spellScroll + row;
        if (idx < n) {
          this.spellCursor = idx;
          this.audio.playSfx('se_ok00', 0.85, 50);
          onConfirm(this.filteredSpells[idx]);
        }
        return;
      }
    }
  }

  private syncSpellScroll(): void {
    const visibleRows = 11;
    if (this.spellCursor < this.spellScroll) this.spellScroll = this.spellCursor;
    if (this.spellCursor >= this.spellScroll + visibleRows) this.spellScroll = this.spellCursor - visibleRows + 1;
  }

  updateDifficulty(
    input: InputManager,
    allowExtra: boolean,
    onConfirm: (d: Difficulty) => void,
    onBack: () => void,
  ): void {
    this.tick++;
    const count = allowExtra ? 5 : 4;
    if (!allowExtra && this.diffCursor > 3) this.diffCursor = 1;
    if (input.menuRepeat('up')) {
      this.diffCursor = (((this.diffCursor as number) + count - 1) % count) as Difficulty;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.menuRepeat('down')) {
      this.diffCursor = (((this.diffCursor as number) + 1) % count) as Difficulty;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.justPressed('shot')) {
      this.audio.playSfx('se_ok00', 0.85, 50);
      onConfirm(this.diffCursor);
    }
    if (input.justPressed('bomb') || input.justPressed('pause')) {
      this.audio.playSfx('se_cancel00', 0.75, 50);
      onBack();
    }
  }

  updateCharacter(input: InputManager, onConfirm: (t: TeamId) => void, onBack: () => void): void {
    this.tick++;
    if (input.menuRepeat('left') || input.menuRepeat('up')) {
      this.teamCursor = (((this.teamCursor as number) + 3) % 4) as TeamId;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.menuRepeat('right') || input.menuRepeat('down')) {
      this.teamCursor = (((this.teamCursor as number) + 1) % 4) as TeamId;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.justPressed('shot')) {
      this.audio.playSfx('se_ok00', 0.85, 50);
      onConfirm(this.teamCursor);
    }
    if (input.justPressed('bomb') || input.justPressed('pause')) {
      this.audio.playSfx('se_cancel00', 0.75, 50);
      onBack();
    }
  }

  updateStagePractice(
    input: InputManager,
    onChangeDiff: (d: Difficulty) => void,
    onConfirm: (stg: StageKey) => void,
    onBack: () => void,
  ): void {
    this.tick++;
    if (input.menuRepeat('left')) {
      this.diffCursor = (((this.diffCursor as number) + 3) % 4) as Difficulty;
      onChangeDiff(this.diffCursor);
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.menuRepeat('right')) {
      this.diffCursor = (((this.diffCursor as number) + 1) % 4) as Difficulty;
      onChangeDiff(this.diffCursor);
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.menuRepeat('up')) {
      this.stageCursor = (this.stageCursor + STAGES.length - 1) % STAGES.length;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.menuRepeat('down')) {
      this.stageCursor = (this.stageCursor + 1) % STAGES.length;
      this.audio.playSfx('se_select00', 0.7, 40);
    }
    if (input.justPressed('shot')) {
      this.audio.playSfx('se_ok00', 0.85, 50);
      onConfirm(STAGES[this.stageCursor].key);
    }
    if (input.justPressed('bomb') || input.justPressed('pause')) {
      this.audio.playSfx('se_cancel00', 0.75, 50);
      onBack();
    }
  }

  updateSpellPractice(input: InputManager, onConfirm: (sc: SpellCardMeta) => void, onBack: () => void): void {
    this.tick++;
    const n = this.filteredSpells.length;
    if (input.menuRepeat('left')) {
      const filters: SpellDiffFilter[] = [-1, 0, 1, 2, 3, 4];
      const idx = (filters.indexOf(this.spellDiffFilter) + filters.length - 1) % filters.length;
      this.setSpellFilter(filters[idx]);
      this.audio.playSfx('se_select00', 0.7, 40);
      return;
    }
    if (input.menuRepeat('right')) {
      const filters: SpellDiffFilter[] = [-1, 0, 1, 2, 3, 4];
      const idx = (filters.indexOf(this.spellDiffFilter) + 1) % filters.length;
      this.setSpellFilter(filters[idx]);
      this.audio.playSfx('se_select00', 0.7, 40);
      return;
    }
    if (n === 0) {
      if (input.justPressed('bomb') || input.justPressed('pause')) onBack();
      return;
    }
    if (input.menuRepeat('up')) {
      this.spellCursor = (this.spellCursor + n - 1) % n;
      this.audio.playSfx('se_select00', 0.7, 35);
    }
    if (input.menuRepeat('down')) {
      this.spellCursor = (this.spellCursor + 1) % n;
      this.audio.playSfx('se_select00', 0.7, 35);
    }
    this.syncSpellScroll();

    if (input.justPressed('shot')) {
      this.audio.playSfx('se_ok00', 0.85, 50);
      onConfirm(this.filteredSpells[this.spellCursor]);
    }
    if (input.justPressed('bomb') || input.justPressed('pause')) {
      this.audio.playSfx('se_cancel00', 0.75, 50);
      onBack();
    }
  }

  renderDifficulty(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer, allowExtra: boolean, modeTitle: string): void {
    this.drawBackdrop(ctx, sprites);
    const count = allowExtra ? 5 : 4;
    const step = allowExtra ? 72 : 86;
    const startY = allowExtra ? 78 : 92;
    const bh = allowExtra ? 60 : 70;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 23px "PingFang SC", "Microsoft YaHei", serif';
    ctx.fillStyle = '#f5d0fe';
    ctx.fillText(`${modeTitle} — 难度选择`, SCREEN_W / 2, 50);

    for (let i = 0; i < count; i++) {
      const sel = i === this.diffCursor;
      const bx = 100 + (sel ? -8 : 0);
      const by = startY + i * step;
      const bw = 440;

      ctx.fillStyle = sel ? 'rgba(55, 22, 95, 0.85)' : 'rgba(16, 8, 32, 0.72)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = sel ? DIFFICULTY_COLORS[i as Difficulty] : 'rgba(180, 150, 230, 0.3)';
      ctx.lineWidth = sel ? 2.2 : 1;
      ctx.strokeRect(bx, by, bw, bh);

      ctx.textAlign = 'left';
      ctx.font = sel ? 'bold 17px "PingFang SC", "Microsoft YaHei", sans-serif' : 'bold 15px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = DIFFICULTY_COLORS[i as Difficulty];
      ctx.fillText(DIFF_DESCS[i].title, bx + 18, by + (allowExtra ? 26 : 30));

      ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = sel ? '#e2e8f0' : '#94a3b8';
      ctx.fillText(DIFF_DESCS[i].sub, bx + 18, by + (allowExtra ? 47 : 54));
    }

    this.drawFooterHint(ctx, '↑↓ / 点击卡片选择难度 · Z 确认 · X / Esc 返回');
    ctx.restore();
  }

  renderCharacter(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer, diffLabel: string): void {
    this.drawBackdrop(ctx, sprites);
    const team = TEAMS[this.teamCursor];

    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 22px "PingFang SC", "Microsoft YaHei", serif';
    ctx.fillStyle = '#f5d0fe';
    ctx.fillText(`自机组合选择（${diffLabel}）`, SCREEN_W / 2, 42);

    const bob = Math.sin(this.tick * 0.05) * 4;
    sprites.drawSprite(ctx, team.youkaiFaceAnm, 0, 198, 272 - bob, {
      scaleX: 0.8,
      scaleY: 0.8,
      alpha: 0.94,
    });
    sprites.drawSprite(ctx, team.humanFaceAnm, 0, 108, 294 + bob, {
      scaleX: 0.8,
      scaleY: 0.8,
    });

    const rx = 285;
    const ry = 74;
    const rw = 332;
    const rh = 342;
    ctx.fillStyle = 'rgba(14, 8, 28, 0.85)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = team.accentColor;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(rx, ry, rw, rh);

    ctx.textAlign = 'left';
    ctx.font = 'bold 19px "PingFang SC", "Microsoft YaHei", serif';
    ctx.fillStyle = '#fde68a';
    ctx.fillText(team.teamNameJa, rx + 16, ry + 32);
    ctx.font = '11px sans-serif';
    ctx.fillStyle = '#c4b5fd';
    ctx.fillText('点击此信息卡或按 Z 立即出击 ▶', rx + 16, ry + 50);

    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(rx + 12, ry + 62, rw - 24, 78);
    ctx.font = 'bold 14px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = team.accentColor;
    ctx.fillText(`人类（高速）：${team.humanNameJa}`, rx + 20, ry + 82);
    ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`符卡：${team.humanBombName}`, rx + 20, ry + 104);
    ctx.fillStyle = '#fde047';
    ctx.fillText(`决死符卡：${team.lastSpellHuman}`, rx + 20, ry + 124);

    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(rx + 12, ry + 148, rw - 24, 78);
    ctx.font = 'bold 14px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = team.youkaiColor;
    ctx.fillText(`妖怪（低速 Shift）：${team.youkaiNameJa}`, rx + 20, ry + 168);
    ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(`符卡：${team.youkaiBombName}`, rx + 20, ry + 190);
    ctx.fillStyle = '#f0abfc';
    ctx.fillText(`决死符卡：${team.lastSpellYoukai}`, rx + 20, ry + 210);

    ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#e2e8f0';
    this.drawWrappedText(ctx, team.descJa, rx + 16, ry + 248, rw - 32, 18);

    const shortNames = ['结界组', '咏唱组', '红魔组', '幽冥组'];
    for (let i = 0; i < 4; i++) {
      const sel = i === this.teamCursor;
      const tx = rx + 16 + i * 76;
      const ty = ry + rh - 34;
      ctx.fillStyle = sel ? TEAMS[i].accentColor : 'rgba(255,255,255,0.12)';
      ctx.fillRect(tx, ty, 68, 22);
      ctx.textAlign = 'center';
      ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = sel ? '#090412' : '#e2e8f0';
      ctx.fillText(shortNames[i], tx + 34, ty + 15);
    }

    this.drawFooterHint(ctx, '←→ / 点下方标签切换组合 · Z / 点右侧卡片出击 · X 返回');
    ctx.restore();
  }

  renderStagePractice(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer, currentDiff: Difficulty): void {
    this.drawBackdrop(ctx, sprites);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 20px "PingFang SC", "Microsoft YaHei", serif';
    ctx.fillStyle = '#93c5fd';
    ctx.fillText('关卡练习 — 选择难度与关卡', SCREEN_W / 2, 34);

    // Interactive Difficulty Switcher Bar!
    const labels = ['简单 Easy', '普通 Normal', '困难 Hard', '疯狂 Lunatic'];
    for (let d = 0; d < 4; d++) {
      const sel = d === currentDiff;
      const tx = 120 + d * 102;
      ctx.fillStyle = sel ? 'rgba(91, 33, 182, 0.85)' : 'rgba(18, 10, 36, 0.78)';
      ctx.fillRect(tx, 48, 92, 24);
      ctx.strokeStyle = sel ? DIFFICULTY_COLORS[d as Difficulty] : 'rgba(180,150,230,0.3)';
      ctx.lineWidth = sel ? 1.8 : 1;
      ctx.strokeRect(tx, 48, 92, 24);
      ctx.font = sel ? 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif' : '11px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = sel ? DIFFICULTY_COLORS[d as Difficulty] : '#cbd5e1';
      ctx.fillText(labels[d], tx + 46, 64);
    }

    for (let i = 0; i < STAGES.length; i++) {
      const stg = STAGES[i];
      const sel = i === this.stageCursor;
      const bx = 56;
      const by = 82 + i * 39;
      const bw = SCREEN_W - 112;

      ctx.fillStyle = sel ? 'rgba(59, 26, 108, 0.88)' : 'rgba(14, 8, 28, 0.72)';
      ctx.fillRect(bx, by, bw, 33);
      ctx.strokeStyle = sel ? '#fde047' : 'rgba(165, 140, 220, 0.25)';
      ctx.strokeRect(bx, by, bw, 33);

      ctx.textAlign = 'left';
      ctx.font = sel ? 'bold 14px "PingFang SC", "Microsoft YaHei", sans-serif' : '13px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = sel ? '#fde047' : '#e2e8f0';
      ctx.fillText(stg.titleJa, bx + 14, by + 21);

      ctx.textAlign = 'right';
      ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = sel ? '#f5d0fe' : '#94a3b8';
      ctx.fillText(`首领：${stg.bossNameJa}`, bx + bw - 14, by + 21);
    }

    this.drawFooterHint(ctx, '←→ / 点上方按钮随时切换难度 · ↑↓ / 点关卡开始练习 · X 返回');
    ctx.restore();
  }

  renderSpellPractice(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer): void {
    this.drawBackdrop(ctx, sprites);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 20px "PingFang SC", "Microsoft YaHei", serif';
    ctx.fillStyle = '#fde047';
    ctx.fillText(`符卡练习（当前筛选 ${this.filteredSpells.length} 张）`, SCREEN_W / 2, 34);

    // Top Difficulty Filter Bar!
    const filters: { val: SpellDiffFilter; label: string; color: string }[] = [
      { val: -1, label: '全部难度', color: '#e2e8f0' },
      { val: 0, label: '简单', color: DIFFICULTY_COLORS[0] },
      { val: 1, label: '普通', color: DIFFICULTY_COLORS[1] },
      { val: 2, label: '困难', color: DIFFICULTY_COLORS[2] },
      { val: 3, label: '疯狂', color: DIFFICULTY_COLORS[3] },
      { val: 4, label: '附加', color: DIFFICULTY_COLORS[4] },
    ];
    for (let i = 0; i < filters.length; i++) {
      const f = filters[i];
      const sel = this.spellDiffFilter === f.val;
      const tx = 36 + i * 95;
      ctx.fillStyle = sel ? 'rgba(91, 33, 182, 0.88)' : 'rgba(18, 10, 36, 0.78)';
      ctx.fillRect(tx, 46, 88, 24);
      ctx.strokeStyle = sel ? f.color : 'rgba(180,150,230,0.28)';
      ctx.lineWidth = sel ? 1.8 : 1;
      ctx.strokeRect(tx, 46, 88, 24);
      ctx.font = sel ? 'bold 12px "PingFang SC", "Microsoft YaHei", sans-serif' : '11px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = sel ? f.color : '#cbd5e1';
      ctx.fillText(f.label, tx + 44, 62);
    }

    const visibleRows = 11;
    const bx = 32;
    const bw = SCREEN_W - 64;
    for (let row = 0; row < visibleRows; row++) {
      const idx = this.spellScroll + row;
      if (idx >= this.filteredSpells.length) break;
      const sc = this.filteredSpells[idx];
      const sel = idx === this.spellCursor;
      const by = 80 + row * 31;
      const stgKey = this.getStageKeyForSpell(sc);
      const rec = this.save.spellRecords[`${stgKey}:${sc.name}`];
      const d: Difficulty = sc.diff ?? 1;

      ctx.fillStyle = sel ? 'rgba(91, 33, 182, 0.85)' : 'rgba(14, 8, 28, 0.72)';
      ctx.fillRect(bx, by, bw, 27);
      if (sel) {
        ctx.strokeStyle = '#fde047';
        ctx.strokeRect(bx, by, bw, 27);
      }

      // Difficulty pill tag
      ctx.textAlign = 'left';
      ctx.font = 'bold 11px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = DIFFICULTY_COLORS[d];
      ctx.fillText(`[${DIFFICULTY_SHORT[d]}]`, bx + 8, by + 18);

      ctx.font = sel ? 'bold 13px "PingFang SC", "Microsoft YaHei", sans-serif' : '13px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = sel ? '#fde047' : '#f1f5f9';
      ctx.fillText(sc.name, bx + 56, by + 18, bw - 180);

      ctx.textAlign = 'right';
      ctx.font = '11px monospace';
      ctx.fillStyle = rec && rec.captured > 0 ? '#4ade80' : '#94a3b8';
      const capStr = rec ? `收 ${rec.captured}/${rec.seen}` : '收 0/0';
      ctx.fillText(`[${stgKey.toUpperCase()}面] ${capStr}`, bx + bw - 10, by + 18);
    }

    ctx.fillStyle = 'rgba(20, 12, 42, 0.82)';
    ctx.fillRect(32, 430, SCREEN_W - 64, 24);
    ctx.strokeStyle = 'rgba(196, 181, 253, 0.35)';
    ctx.strokeRect(32, 430, SCREEN_W - 64, 24);
    ctx.font = '12px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'left';
    ctx.fillText('◀ 上 10 张', 46, 446);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`${this.filteredSpells.length ? this.spellCursor + 1 : 0} / ${this.filteredSpells.length} · 点击符卡直接挑战`, SCREEN_W / 2, 446);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fde047';
    ctx.fillText('下 10 张 ▶', SCREEN_W - 46, 446);

    this.drawFooterHint(ctx, '←→ / 点顶部切换难度 · ↑↓ 选卡 · Z / 点条目挑战 · X 返回');
    ctx.restore();
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, sprites: SpriteRenderer): void {
    const ok = sprites.drawImageCover(ctx, './assets/img/select00.png', 0, 0, SCREEN_W, SCREEN_H);
    if (!ok) {
      ctx.fillStyle = '#0d061c';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }
    ctx.fillStyle = 'rgba(8, 4, 20, 0.52)';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  }

  private drawFooterHint(ctx: CanvasRenderingContext2D, text: string): void {
    ctx.textAlign = 'center';
    ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(220, 205, 255, 0.82)';
    ctx.fillText(text, SCREEN_W / 2, SCREEN_H - 8);
  }

  private drawWrappedText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, lineH: number): void {
    let line = '';
    let cy = y;
    for (const ch of text) {
      if (ctx.measureText(line + ch).width > maxW) {
        ctx.fillText(line, x, cy);
        line = ch;
        cy += lineH;
      } else {
        line += ch;
      }
    }
    if (line) ctx.fillText(line, x, cy);
  }
}
