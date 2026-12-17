import type { BgmTrackMeta } from '../types';

const CORE_SFX = [
  'se_select00',
  'se_ok00',
  'se_cancel00',
  'se_pause',
  'se_invalid',
  'se_plst00',
  'se_tan00',
  'se_tan01',
  'se_tan02',
  'se_kira00',
  'se_kira01',
  'se_kira02',
  'se_graze',
  'se_damage00',
  'se_damage01',
  'se_enep00',
  'se_enep01',
  'se_pldead00',
  'se_item00',
  'se_item01',
  'se_powerup',
  'se_extend',
  'se_cat00',
  'se_nep00',
  'se_cardget',
  'se_bonus',
  'se_bonus2',
  'se_border',
  'se_lazer00',
  'se_lazer01',
  'se_timeout',
  'se_timeout2',
  'se_slash',
  'se_gun00',
  'se_power0',
  'se_power1',
  'se_option',
  'se_opshow',
  'se_ophide',
];

// Map TH08 ECL sound IDs (opcode 124 playSound) to original WAV filenames
export const TH08_SFX_BY_ID: Record<number, string> = {
  0: 'se_plst00',
  1: 'se_pldead00',
  2: 'se_enep00',
  3: 'se_enep01',
  4: 'se_damage00',
  5: 'se_damage01',
  6: 'se_tan00',
  7: 'se_tan01',
  8: 'se_tan02',
  9: 'se_lazer00',
  10: 'se_lazer01',
  11: 'se_kira00',
  12: 'se_kira01',
  13: 'se_kira02',
  14: 'se_cat00',
  15: 'se_nep00',
  16: 'se_gun00',
  17: 'se_slash',
  18: 'se_power0',
  19: 'se_power1',
  20: 'se_graze',
  21: 'se_item00',
  22: 'se_item01',
  23: 'se_powerup',
  24: 'se_extend',
  25: 'se_cardget',
  26: 'se_bonus',
  27: 'se_bonus2',
  28: 'se_border',
  29: 'se_timeout',
  30: 'se_timeout2',
  31: 'se_ok00',
  32: 'se_cancel00',
  33: 'se_select00',
  34: 'se_pause',
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmBuffers = new Map<string, AudioBuffer>();
  private bgmLoading = new Map<string, Promise<AudioBuffer | null>>();
  private sfxBuffers = new Map<string, AudioBuffer>();
  private lastSfxTime = new Map<string, number>();

  private currentBgmSource: AudioBufferSourceNode | null = null;
  private currentBgmKey: string | null = null;
  private currentBgmStartTime = 0;
  private currentTrackMeta: BgmTrackMeta | null = null;
  private pendingBgmKey: string | null = null;

  private bgmMap = new Map<string, BgmTrackMeta>();
  bgmVolume = 0.7;
  sfxVolume = 0.65;
  private unlocked = false;

  setManifest(tracks: BgmTrackMeta[]): void {
    this.bgmMap.clear();
    for (const t of tracks) {
      this.bgmMap.set(t.key, t);
    }
  }

  unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.bgmGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.bgmVolume;
      this.sfxGain.gain.value = this.sfxVolume;
      this.bgmGain.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
      void this.preloadSfx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
    if (this.pendingBgmKey && this.pendingBgmKey !== this.currentBgmKey) {
      const key = this.pendingBgmKey;
      this.pendingBgmKey = null;
      void this.playBgm(key);
    }
  }

  setBgmVolume(vol0to100: number): void {
    this.bgmVolume = Math.max(0, Math.min(1, vol0to100 / 100));
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(this.bgmVolume, this.ctx.currentTime, 0.03);
    }
  }

  setSfxVolume(vol0to100: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol0to100 / 100));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.03);
    }
  }

  private async preloadSfx(): Promise<void> {
    if (!this.ctx) return;
    await Promise.all(
      CORE_SFX.map(async (name) => {
        try {
          const resp = await fetch(`./assets/sfx/${name}.wav`);
          const arr = await resp.arrayBuffer();
          if (this.ctx) {
            const buf = await this.ctx.decodeAudioData(arr);
            this.sfxBuffers.set(name, buf);
          }
        } catch {
          // ignore missing
        }
      }),
    );
  }

  playSfx(name: string, gainMul = 1.0, cooldownMs = 35): void {
    if (!this.unlocked || !this.ctx || !this.sfxGain || this.sfxVolume <= 0.001) return;
    const now = performance.now();
    const last = this.lastSfxTime.get(name) ?? 0;
    if (now - last < cooldownMs) return;
    this.lastSfxTime.set(name, now);

    const buf = this.sfxBuffers.get(name);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    if (gainMul !== 1.0) {
      const g = this.ctx.createGain();
      g.gain.value = gainMul;
      src.connect(g);
      g.connect(this.sfxGain);
    } else {
      src.connect(this.sfxGain);
    }
    src.start();
  }

  playSfxById(id: number): void {
    const name = TH08_SFX_BY_ID[id] ?? 'se_tan00';
    this.playSfx(name, 0.8, 45);
  }

  private async loadBgmBuffer(track: BgmTrackMeta): Promise<AudioBuffer | null> {
    const cached = this.bgmBuffers.get(track.key);
    if (cached) return cached;
    const inflight = this.bgmLoading.get(track.key);
    if (inflight) return inflight;
    if (!this.ctx) return null;

    const p = (async () => {
      try {
        const resp = await fetch(`./${track.file}`);
        const arr = await resp.arrayBuffer();
        if (!this.ctx) return null;
        const decoded = await this.ctx.decodeAudioData(arr);
        this.bgmBuffers.set(track.key, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.bgmLoading.delete(track.key);
      }
    })();
    this.bgmLoading.set(track.key, p);
    return p;
  }

  async playBgm(key: string, forceRestart = false): Promise<void> {
    const track = this.bgmMap.get(key);
    if (!track) return;
    if (!this.unlocked || !this.ctx || !this.bgmGain) {
      this.pendingBgmKey = key;
      return;
    }
    if (!forceRestart && this.currentBgmKey === key && this.currentBgmSource) return;

    this.currentBgmKey = key;
    const buf = await this.loadBgmBuffer(track);
    if (!buf || this.currentBgmKey !== key || !this.ctx || !this.bgmGain) return;

    this.stopBgm(false);
    this.currentBgmKey = key;
    this.currentTrackMeta = track;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    // Exact TH08 thbgm.fmt sample-accurate seamless looping!
    src.loop = true;
    const loopEnd = Math.min(buf.duration, track.totalSec);
    const loopStart = Math.min(loopEnd - 0.1, track.introSec);
    src.loopStart = Math.max(0, loopStart);
    src.loopEnd = Math.max(src.loopStart + 0.1, loopEnd);
    src.connect(this.bgmGain);
    src.start(0);
    this.currentBgmSource = src;
    this.currentBgmStartTime = this.ctx.currentTime;
  }

  stopBgm(clearKey = true): void {
    if (this.currentBgmSource) {
      try {
        this.currentBgmSource.stop();
        this.currentBgmSource.disconnect();
      } catch {
        // already stopped
      }
      this.currentBgmSource = null;
    }
    if (clearKey) {
      this.currentBgmKey = null;
      this.currentTrackMeta = null;
    }
  }

  getCurrentTrack(): BgmTrackMeta | null {
    return this.currentTrackMeta;
  }

  getCurrentPlaybackPos(): { elapsed: number; total: number; intro: number } {
    if (!this.ctx || !this.currentTrackMeta || !this.currentBgmSource) {
      return { elapsed: 0, total: 1, intro: 0 };
    }
    const raw = Math.max(0, this.ctx.currentTime - this.currentBgmStartTime);
    const intro = this.currentTrackMeta.introSec;
    const total = this.currentTrackMeta.totalSec;
    const loopLen = Math.max(1, total - intro);
    const pos = raw < total ? raw : intro + ((raw - intro) % loopLen);
    return { elapsed: pos, total, intro };
  }
}
