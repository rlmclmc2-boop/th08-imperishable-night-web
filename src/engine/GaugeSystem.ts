import type { SoloMode, TeamId } from '../types';

export class GaugeSystem {
  teamId: TeamId = 0;
  soloMode: SoloMode = 'pair';
  // Authentic TH08 Phantom Gauge (-100..+100 standard; Ghost pair -50..+100; Solo Human -100..+20; Solo Youkai -20..+100; Solo Youmu -50..+50)
  value = 0;
  timeOrbs = 0;
  stageTimeOrbs = 0;
  stageQuota = 200;
  // Night clock starts at 11:00 PM (23 * 60 = 1380 min); 5:00 AM is 29 * 60 = 1740 min (max 12 half-hour steps!)
  nightMinutes = 23 * 60;

  resetRun(soloMode: SoloMode = 'pair', teamId: TeamId = 0): void {
    this.soloMode = soloMode;
    this.teamId = teamId;
    this.value = 0;
    this.timeOrbs = 0;
    this.stageTimeOrbs = 0;
    this.nightMinutes = 23 * 60;
  }

  startStage(quota: number): void {
    this.stageTimeOrbs = 0;
    this.stageQuota = quota;
  }

  get minBound(): number {
    if (this.soloMode === 'youkai') return -20;
    if (this.teamId === 3) return -50; // Ghost team & Solo Youmu human bound = -50%!
    return -100;
  }

  get maxBound(): number {
    if (this.soloMode === 'human') return this.teamId === 3 ? 50 : 20;
    return 100;
  }

  get humanMaxThreshold(): number {
    // Ghost team & Solo Youmu enter Human Full (逢魔) at -30%! Others at -80%.
    return this.teamId === 3 ? -30 : -80;
  }

  get youkaiMaxThreshold(): number {
    // Solo Youmu enters Youkai Full (逢魔) at +30%! Others at +80%.
    return this.teamId === 3 && this.soloMode === 'human' ? 30 : 80;
  }

  get isHumanMax(): boolean {
    return this.value <= this.humanMaxThreshold;
  }

  get isYoukaiMax(): boolean {
    return this.value >= this.youkaiMaxThreshold;
  }

  get isDawn(): boolean {
    return this.nightMinutes >= 29 * 60;
  }

  get absPercent(): number {
    return Math.min(100, Math.round(Math.abs(this.value)));
  }

  private clampGauge(v: number): number {
    return Math.max(this.minBound, Math.min(this.maxBound, v));
  }

  shiftByRaw(rawDelta: number, maxGauge = 8000): void {
    const pctDelta = (rawDelta / Math.max(1000, maxGauge)) * 100;
    this.value = this.clampGauge(this.value + pctDelta);
  }

  shiftToward(isYoukai: boolean, amount: number): void {
    this.value = this.clampGauge(this.value + (isYoukai ? amount : -amount));
  }

  // Authentic TH08: ceasefire gently drifts gauge back toward neutral (0)
  onCeasefireTick(): void {
    if (this.value > 0.12) this.value = Math.max(0, this.value - 0.12);
    else if (this.value < -0.12) this.value = Math.min(0, this.value + 0.12);
    else this.value = 0;
  }

  // Authentic TH08: directly killing a familiar nudges gauge toward neutral
  onFamiliarKilledByHuman(): void {
    if (this.value < 0) this.value = Math.min(0, this.value + 4);
  }

  // Authentic TH08: collecting a Time Orb nudges gauge toward active side
  onTimeOrbPickup(isYoukai: boolean): void {
    this.shiftToward(isYoukai, 0.8);
  }

  // Authentic TH08: casting a Bomb pushes gauge all the way to the corresponding extreme!
  onBomb(isYoukai: boolean): void {
    this.value = isYoukai ? this.maxBound : this.minBound;
  }

  addTimeOrb(count = 1): void {
    this.timeOrbs += count;
    this.stageTimeOrbs += count;
  }

  // Authentic TH08: deathbomb window drains 15 Time Orbs per frame!
  onDeathbombTick(): void {
    const lose = Math.min(15, this.stageTimeOrbs);
    this.stageTimeOrbs -= lose;
    this.timeOrbs = Math.max(0, this.timeOrbs - lose);
  }

  // Authentic TH08: confirmed Miss resets phantom gauge to 0 and deducts 10% Time Orbs!
  onMiss(): void {
    this.value = 0;
    const lostStage = Math.floor(this.stageTimeOrbs * 0.1);
    this.stageTimeOrbs = Math.max(0, this.stageTimeOrbs - lostStage);
    this.timeOrbs = Math.max(0, this.timeOrbs - lostStage);
  }

  addNightMinutes(minutes: number): void {
    // Authentic TH08: night clock caps at 5:00 AM (29 * 60 = 1740 min, 12 half-hour steps)
    this.nightMinutes = Math.min(29 * 60, this.nightMinutes + minutes);
  }

  onStageClear(): { quotaMet: boolean; timeAddedMin: number } {
    const quotaMet = this.stageQuota === 0 || this.stageTimeOrbs >= this.stageQuota;
    const added = quotaMet ? 30 : 60;
    this.addNightMinutes(added);
    return { quotaMet, timeAddedMin: added };
  }

  onContinue(): void {
    this.addNightMinutes(30);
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
