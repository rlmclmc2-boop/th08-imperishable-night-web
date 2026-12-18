import type { BgmTrackMeta, ShtDataMap, SpellCardMeta } from '../types';

export interface AnmSpriteRect {
  img: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AnmScriptInfo {
  id: number;
  frames: [number, number][];
  img: string | null;
}

export interface AnmArchiveInfo {
  sheets: string[];
  sprites: Record<string, AnmSpriteRect>;
  scripts: Record<string, AnmScriptInfo>;
}

export interface EclTimelineInstr {
  t: number;
  op: number;
  rank: number;
  a: (number | string)[];
}

export interface EclSubInstr {
  t: number;
  op: number;
  rm: number;
  pm: number;
  a: (number | string)[];
}

export interface EclData {
  timelines: EclTimelineInstr[][];
  subs: EclSubInstr[][];
}

export interface StdQuad {
  script: number;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
}

export interface StdObject {
  id: number;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  quads: StdQuad[];
}

export interface StdData {
  stageName: string;
  songs: string[];
  songPaths: string[];
  objects: StdObject[];
  instances: { id: number; x: number; y: number; z: number }[];
  script: { t: number; op: number; v: number[] }[];
}

export interface MsgCmd {
  t: number;
  op: number;
  args: (number | string)[];
}

export type MsgFileMap = Record<string, Record<string, MsgCmd[]>>;

export class AssetManager {
  anmIndex: Record<string, AnmArchiveInfo> = {};
  bgmManifest: BgmTrackMeta[] = [];
  msgData: MsgFileMap = {};
  spellCards: SpellCardMeta[] = [];
  shtData: ShtDataMap = {};

  private images = new Map<string, HTMLImageElement>();
  private loadingImages = new Map<string, Promise<HTMLImageElement | null>>();
  private eclCache = new Map<string, EclData>();
  private stdCache = new Map<string, StdData>();

  async init(onProgress?: (pct: number, msg: string) => void): Promise<void> {
    onProgress?.(10, 'Loading ANM Sprite Index...');
    const [anm, bgm, msg, spells, sht] = await Promise.all([
      fetch('./assets/data/anm_index.json').then((r) => r.json()),
      fetch('./assets/data/bgm_manifest.json').then((r) => r.json()),
      fetch('./assets/data/msg_data.json').then((r) => r.json()),
      fetch('./assets/data/spell_cards.json').then((r) => r.json()),
      fetch('./assets/data/sht_data.json').then((r) => r.json()),
    ]);

    this.anmIndex = anm;
    this.bgmManifest = bgm;
    this.msgData = msg;
    this.spellCards = spells;
    this.shtData = sht;

    onProgress?.(45, 'Preloading Core Sprites & UI...');
    const coreAnms = [
      'title01',
      'front',
      'ascii',
      'etama',
      'enemy',
      'player00',
      'player01',
      'player02',
      'player03',
      'face_rm00',
      'face_yk00',
      'face_mr00',
      'face_al00',
      'face_sk00',
      'face_rs00',
      'face_ym00',
      'face_yy00',
      'times',
    ];
    const coreImgs = [
      './assets/img/title00.png',
      './assets/img/select00.png',
      './assets/img/music.jpg',
      './assets/img/result.jpg',
      './assets/img/th08logo.jpg',
    ];

    const tasks: Promise<unknown>[] = coreImgs.map((u) => this.loadImage(u));
    for (const k of coreAnms) {
      tasks.push(this.preloadAnm(k));
    }
    await Promise.all(tasks);
    onProgress?.(90, 'Ready!');
  }

  loadImage(url: string): Promise<HTMLImageElement | null> {
    const existing = this.images.get(url);
    if (existing) return Promise.resolve(existing);
    const pending = this.loadingImages.get(url);
    if (pending) return pending;

    const p = new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => {
        this.images.set(url, img);
        this.loadingImages.delete(url);
        resolve(img);
      };
      img.onerror = () => {
        this.loadingImages.delete(url);
        resolve(null);
      };
      img.src = url;
    });
    this.loadingImages.set(url, p);
    return p;
  }

  getImage(url: string): HTMLImageElement | null {
    const img = this.images.get(url);
    if (img) return img;
    if (!this.loadingImages.has(url)) {
      void this.loadImage(url);
    }
    return null;
  }

  getAnmSheet(sheetFile: string | null | undefined): HTMLImageElement | null {
    if (!sheetFile) return null;
    return this.getImage(`./assets/anm/${sheetFile}`);
  }

  async preloadAnm(anmKey: string): Promise<void> {
    const info = this.anmIndex[anmKey];
    if (!info) return;
    await Promise.all(info.sheets.map((s) => this.loadImage(`./assets/anm/${s}`)));
  }

  getSprite(anmKey: string, spriteId: number): { img: HTMLImageElement; rect: AnmSpriteRect } | null {
    const info = this.anmIndex[anmKey];
    if (!info) return null;
    const rect = info.sprites[String(spriteId)];
    if (!rect || !rect.img) return null;
    const img = this.getAnmSheet(rect.img);
    if (!img) return null;
    return { img, rect };
  }

  async loadEcl(eclKey: string): Promise<EclData> {
    const cached = this.eclCache.get(eclKey);
    if (cached) return cached;
    const data: EclData = await fetch(`./assets/data/ecl/${eclKey}.json`).then((r) => r.json());
    this.eclCache.set(eclKey, data);
    return data;
  }

  async loadStd(stdKey: string): Promise<StdData | null> {
    const cached = this.stdCache.get(stdKey);
    if (cached) return cached;
    try {
      const data: StdData = await fetch(`./assets/data/std/${stdKey}.json`).then((r) => r.json());
      this.stdCache.set(stdKey, data);
      return data;
    } catch {
      return null;
    }
  }
}
