import type { SoloMode } from '../types';

export class GaugeSystem {
  // -100 (Full Human / 人类 100%) to +100 (Full Youkai / 妖怪 100%)
  soloMode: SoloMode = 'pair';
  value = 0;
  timeOrbs = 0;
  stageTimeOrbs = 0;
  stageQuota = 200;
  // Night clock starts at 11:00 PM (23 * 60 = 1380 min); 5:00 AM is 29 * 60 = 1740 min
  nightMinutes = 23 * 60;

  resetRun(soloMode: SoloMode = 'pair'): void {
    this.soloMode = soloMode;
    this.value = soloMode === 'human' ? -80 : soloMode === 'youkai' ? 80 : 0;
    this.timeOrbs = 0;
    this.stageTimeOrbs = 0;
    this.nightMinutes = 23 * 60;
  }

  startStage(quota: number): void {
    this.stageTimeOrbs = 0;
    this.stageQuota = quota;
  }

  get isHumanMax(): boolean {
    return this.value <= -80;
  }

  get isYoukaiMax(): boolean {
    return this.value >= 80;
  }

  get isDawn(): boolean {
    return this.nightMinutes >= 29 * 60;
  }

  get absPercent(): number {
    return Math.min(100, Math.round(Math.abs(this.value)));
  }

  private clampGauge(v: number): number {
    if (this.soloMode === 'human') return Math.max(-100, Math.min(0, v));
    if (this.soloMode === 'youkai') return Math.max(0, Math.min(100, v));
    return Math.max(-100, Math.min(100, v));
  }

  shiftByRaw(rawDelta: number, maxGauge = 8000): void {
    const pctDelta = (rawDelta / Math.max(1000, maxGauge)) * 100;
    this.value = this.clampGauge(this.value + pctDelta);
  }

  shiftToward(isYoukai: boolean, amount: number): void {
    this.value = this.clampGauge(this.value + (isYoukai ? amount : -amount));
  }

  onBomb(isYoukai: boolean): void {
    // Authentic TH08: firing a Spell Card shifts the phantom gauge 30% toward the active side!
    this.value = this.clampGauge(this.value + (isYoukai ? 30 : -30));
  }

  addTimeOrb(count = 1): void {
    this.timeOrbs += count;
    this.stageTimeOrbs += count;
  }

  onMiss(): void {
    // Authentic TH08: losing a life pulls the gauge halfway toward neutral (0%)
    this.value = this.clampGauge(this.value * 0.5);
  }

  onStageClear(): { quotaMet: boolean; timeAddedMin: number } {
    const quotaMet = this.stageTimeOrbs >= this.stageQuota;
    const added = quotaMet ? 30 : 60;
    this.nightMinutes += added;
    return { quotaMet, timeAddedMin: added };
  }

  onContinue(): void {
    this.nightMinutes += 30;
  }

  formatClock(): string {
    const totalMin = this.nightMinutes % (24 * 60);
    const h24 = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${m.toString().padStart(2, '0')} ${ampm}`;
  }
}
