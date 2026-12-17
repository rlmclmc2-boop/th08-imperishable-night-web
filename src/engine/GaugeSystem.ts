export class GaugeSystem {
  // -100 (Full Human / 人間 100%) to +100 (Full Youkai / 妖怪 100%)
  value = 0;
  timeOrbs = 0;
  stageTimeOrbs = 0;
  stageQuota = 200;
  // Night clock starts at 11:00 PM (23 * 60 = 1380 min); 5:00 AM is 29 * 60 = 1740 min
  nightMinutes = 23 * 60;

  resetRun(): void {
    this.value = 0;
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

  get absPercent(): number {
    return Math.min(100, Math.round(Math.abs(this.value)));
  }

  shiftToward(isYoukai: boolean, amount: number): void {
    if (isYoukai) {
      this.value = Math.min(100, this.value + amount);
    } else {
      this.value = Math.max(-100, this.value - amount);
    }
  }

  addTimeOrb(count = 1): void {
    this.timeOrbs += count;
    this.stageTimeOrbs += count;
  }

  onMiss(): void {
    // TH08 gently pulls gauge slightly toward center on miss
    this.value *= 0.5;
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
