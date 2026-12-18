export const SCREEN_W = 640;
export const SCREEN_H = 480;

// Exact TH08 Playfield geometry inside 640x480
export const FIELD_X = 32;
export const FIELD_Y = 16;
export const FIELD_W = 384;
export const FIELD_H = 448;
export const FIELD_CX = FIELD_W / 2; // 192
export const POC_Y = 128; // Point of Collection height

export type Difficulty = 0 | 1 | 2 | 3 | 4; // Easy, Normal, Hard, Lunatic, Extra
export const DIFFICULTY_NAMES: Record<Difficulty, string> = {
  0: '简单 (Easy)',
  1: '普通 (Normal)',
  2: '困难 (Hard)',
  3: '疯狂 (Lunatic)',
  4: '附加 (Extra)',
};
export const DIFFICULTY_SHORT: Record<Difficulty, string> = {
  0: '简单',
  1: '普通',
  2: '困难',
  3: '疯狂',
  4: '附加',
};
export const DIFFICULTY_COLORS: Record<Difficulty, string> = {
  0: '#4ade80',
  1: '#60a5fa',
  2: '#c084fc',
  3: '#f87171',
  4: '#fbbf24',
};

export type TeamId = 0 | 1 | 2 | 3;
export type SoloMode = 'pair' | 'human' | 'youkai';

export interface CharacterSelection {
  teamId: TeamId;
  soloMode: SoloMode;
}

export interface ShtShotSpec {
  fr: number;  // fire rate (frames)
  sd: number;  // start delay (frames)
  ox: number;  // offset X
  oy: number;  // offset Y
  hw: number;  // hitbox W
  hh: number;  // hitbox H
  ang: number; // launch angle (rad)
  spd: number; // speed px/frame
  dmg: number; // exact TH08 damage
  gs: number;  // gauge shift (out of maxGauge=8000)
  opt: number; // 0 = player body, 1..4 = familiar/option slot
  st: number;  // shot type (0=normal, 1=homing, 5=alice laser, 6=remilia bat)
  anm: number; // anm sprite id
  sfx: number; // sfx id (-1 = silent)
}

export interface ShtPowerTier {
  maxPower: number;
  shots: ShtShotSpec[];
}

export interface ShtCharData {
  hitbox: number;
  deathbomb: number;
  grazeRadius: number;
  pocY: number;
  maxGauge: number;
  moveSpeed: number;
  focusSpeed: number;
  tiers: ShtPowerTier[];
}

export type ShtDataMap = Record<string, ShtCharData>;

export interface TeamInfo {
  id: TeamId;
  code: string;
  teamNameJa: string;
  teamNameEn: string;
  humanNameJa: string;
  youkaiNameJa: string;
  humanTitle: string;
  youkaiTitle: string;
  anmKey: string;
  humanShtKey: string;
  youkaiShtKey: string;
  humanFaceAnm: string;
  youkaiFaceAnm: string;
  humanSpeed: number;
  youkaiSpeed: number;
  hitboxRadius: number;
  grazeRadius: number;
  deathbombFrames: number;
  humanBombName: string;
  youkaiBombName: string;
  lastSpellHuman: string;
  lastSpellYoukai: string;
  accentColor: string;
  youkaiColor: string;
  descJa: string;
  msgSuffix: 'a' | 'b' | 'c' | 'd';
}

export const TEAMS: TeamInfo[] = [
  {
    id: 0,
    code: 'border',
    teamNameJa: '幻想的结界组',
    teamNameEn: 'Illusionary Barrier Team',
    humanNameJa: '博丽 灵梦',
    youkaiNameJa: '八云 紫',
    humanTitle: '乐园的巫女',
    youkaiTitle: '境界的妖怪',
    anmKey: 'player00',
    humanShtKey: 'ply00a',
    youkaiShtKey: 'ply00as',
    humanFaceAnm: 'face_rm00',
    youkaiFaceAnm: 'face_yk00',
    humanSpeed: 4.0,
    youkaiSpeed: 2.0,
    hitboxRadius: 1.65,
    grazeRadius: 20,
    deathbombFrames: 18,
    humanBombName: '灵符「梦想妙珠」',
    youkaiBombName: '境符「四重结界」',
    lastSpellHuman: '神灵「梦想封印　瞬」',
    lastSpellYoukai: '境界「永夜四重结界」',
    accentColor: '#f87171',
    youkaiColor: '#c084fc',
    descJa: '中弹判定最小、决死雷窗口最长的新手友好组合。灵梦擅长广域追踪御札，八云紫擅长高威力追踪紫针。',
    msgSuffix: 'a',
  },
  {
    id: 1,
    code: 'magic',
    teamNameJa: '禁咒的咏唱组',
    teamNameEn: 'Forbidden Magic Team',
    humanNameJa: '雾雨 魔理沙',
    youkaiNameJa: '爱丽丝·玛格特罗依德',
    humanTitle: '普通的黑魔术少女',
    youkaiTitle: '七色的人偶师',
    anmKey: 'player01',
    humanShtKey: 'ply01a',
    youkaiShtKey: 'ply01as',
    humanFaceAnm: 'face_mr00',
    youkaiFaceAnm: 'face_al00',
    humanSpeed: 5.0,
    youkaiSpeed: 2.2,
    hitboxRadius: 2.0,
    grazeRadius: 20,
    deathbombFrames: 10,
    humanBombName: '恋符「极限火花」',
    youkaiBombName: '魔符「狡猾的献祭」',
    lastSpellHuman: '魔炮「终极火花」',
    lastSpellYoukai: '魔操「回归虚无」',
    accentColor: '#fbbf24',
    youkaiColor: '#60a5fa',
    descJa: '移动速度最快且正面爆发极强。魔理沙拥有高威力星弹与飞弹，爱丽丝的上海人偶可发射超集中激光。',
    msgSuffix: 'b',
  },
  {
    id: 2,
    code: 'scarlet',
    teamNameJa: '梦幻的红魔组',
    teamNameEn: 'Visionary Scarlet Team',
    humanNameJa: '十六夜 咲夜',
    youkaiNameJa: '蕾米莉亚·斯卡蕾特',
    humanTitle: '红魔馆的女仆',
    youkaiTitle: '永远幼小的鲜红之月',
    anmKey: 'player02',
    humanShtKey: 'ply02a',
    youkaiShtKey: 'ply02as',
    humanFaceAnm: 'face_sk00',
    youkaiFaceAnm: 'face_rs00',
    humanSpeed: 4.0,
    youkaiSpeed: 2.3,
    hitboxRadius: 2.0,
    grazeRadius: 28,
    deathbombFrames: 10,
    humanBombName: '幻符「杀人玩偶」',
    youkaiBombName: '红符「不夜城红色」',
    lastSpellHuman: '幻葬「夜雾的幻影杀人鬼」',
    lastSpellYoukai: '红魔「猩红恶魔」',
    accentColor: '#93c5fd',
    youkaiColor: '#fb7185',
    descJa: '咲夜具备广角飞刀与超大道具吸引范围；蕾米莉亚低速时可将使魔固定在原地持续输出，火力惊人。',
    msgSuffix: 'c',
  },
  {
    id: 3,
    code: 'ghost',
    teamNameJa: '幽冥的住人组',
    teamNameEn: 'Netherworld Dweller Team',
    humanNameJa: '魂魄 妖梦',
    youkaiNameJa: '西行寺 幽幽子',
    humanTitle: '半人半灵的庭师',
    youkaiTitle: '华胥的亡灵',
    anmKey: 'player03',
    humanShtKey: 'ply03a',
    youkaiShtKey: 'ply03as',
    humanFaceAnm: 'face_ym00',
    youkaiFaceAnm: 'face_yy00',
    humanSpeed: 5.0,
    youkaiSpeed: 1.9,
    hitboxRadius: 2.0,
    grazeRadius: 20,
    deathbombFrames: 12,
    humanBombName: '人符「现世斩」',
    youkaiBombName: '死符「醉生梦死」',
    lastSpellHuman: '人鬼「未来永劫斩」',
    lastSpellYoukai: '死蝶「华胥的永眠」',
    accentColor: '#6ee7b7',
    youkaiColor: '#f472b6',
    descJa: '妖梦凭借半灵联动输出极高的集中火力，幽幽子拥有覆盖全屏的超广范围冥蝶弹幕，清场极为轻松。',
    msgSuffix: 'd',
  },
];

export type StageKey = '1' | '2' | '3' | '4a' | '4b' | '5' | '6a' | '6b' | 'ex';

export interface StageConfig {
  key: StageKey;
  index: number;
  titleJa: string;
  subtitleJa: string;
  eclFile: string;
  spEclFile: string;
  stdFile: string;
  bgAnm: string;
  enmAnm: string;
  bossSpriteBase?: number;
  bossFaceAnm: string;
  bossNameJa: string;
  bossNameEn: string;
  stageBgm: string;
  bossBgm: string;
  msgPrefix: string;
  timeQuota: [number, number, number, number, number];
  skyColorTop: string;
  skyColorBot: string;
  fogColor: string;
}

export const STAGES: StageConfig[] = [
  {
    key: '1',
    index: 1,
    titleJa: '第一面  萤火的去向',
    subtitleJa: '月色竹林中蠢蠢欲动的夜虫群',
    eclFile: 'ecldata1',
    spEclFile: 'ecldata1sp',
    stdFile: 'stage1',
    bgAnm: 'stg1bg',
    enmAnm: 'stg1enm',
    bossFaceAnm: 'face_st01',
    bossNameJa: '莉格露·奈特巴格',
    bossNameEn: '莉格露·奈特巴格',
    stageBgm: 'th08_00',
    bossBgm: 'th08_03',
    msgPrefix: 'msg1',
    timeQuota: [150, 200, 250, 300, 300],
    skyColorTop: '#030815',
    skyColorBot: '#091f28',
    fogColor: '#061522',
  },
  {
    key: '2',
    index: 2,
    titleJa: '第二面  人类消失之道',
    subtitleJa: '夜盲暗路中回荡的妖异歌声',
    eclFile: 'ecldata2',
    spEclFile: 'ecldata2sp',
    stdFile: 'stage2',
    bgAnm: 'stg2bg',
    enmAnm: 'stg2enm',
    bossFaceAnm: 'face_st02',
    bossNameJa: '米斯蒂娅·萝蕾拉',
    bossNameEn: '米斯蒂娅·萝蕾拉',
    stageBgm: 'th08_04',
    bossBgm: 'th08_05',
    msgPrefix: 'msg2',
    timeQuota: [400, 500, 600, 700, 700],
    skyColorTop: '#0d0418',
    skyColorBot: '#210b2e',
    fogColor: '#160722',
  },
  {
    key: '3',
    index: 3,
    titleJa: '第三面  吞噬历史的怀乡',
    subtitleJa: '消失的人类之里与创造历史的半兽',
    eclFile: 'ecldata3',
    spEclFile: 'ecldata3sp',
    stdFile: 'stage3',
    bgAnm: 'stg3bg',
    enmAnm: 'stg3enm',
    bossFaceAnm: 'face_st03',
    bossNameJa: '上白泽 慧音',
    bossNameEn: '上白泽 慧音',
    stageBgm: 'th08_06',
    bossBgm: 'th08_07',
    msgPrefix: 'msg3',
    timeQuota: [700, 900, 1100, 1300, 1300],
    skyColorTop: '#061028',
    skyColorBot: '#102446',
    fogColor: '#0a1834',
  },
  {
    key: '4a',
    index: 4,
    titleJa: '第四面A  传说中的梦之国',
    subtitleJa: '阻挡在迷途竹林前的红白巫女',
    eclFile: 'ecldata4a',
    spEclFile: 'ecldata4asp',
    stdFile: 'stage4a',
    bgAnm: 'stg4abg',
    enmAnm: 'stg4aenm',
    bossFaceAnm: 'face_st04a',
    bossNameJa: '博丽 灵梦',
    bossNameEn: '博丽 灵梦',
    stageBgm: 'th08_08',
    bossBgm: 'th08_09',
    msgPrefix: 'msg4a',
    timeQuota: [9999, 9999, 9999, 9999, 9999],
    skyColorTop: '#160712',
    skyColorBot: '#340d1d',
    fogColor: '#220814',
  },
  {
    key: '4b',
    index: 4,
    titleJa: '第四面B  蕴含魔力的大地之下',
    subtitleJa: '闪耀在迷途竹林中的黑白魔导师',
    eclFile: 'ecldata4b',
    spEclFile: 'ecldata4bsp',
    stdFile: 'stage4b',
    bgAnm: 'stg4abg',
    enmAnm: 'stg4benm',
    bossFaceAnm: 'face_st04b',
    bossNameJa: '雾雨 魔理沙',
    bossNameEn: '雾雨 魔理沙',
    stageBgm: 'th08_08',
    bossBgm: 'th08_10',
    msgPrefix: 'msg4b',
    timeQuota: [7500, 8500, 8500, 8500, 8500],
    skyColorTop: '#09091e',
    skyColorBot: '#1d1c48',
    fogColor: '#121230',
  },
  {
    key: '5',
    index: 5,
    titleJa: '第五面  污秽世间的美丽牢笼',
    subtitleJa: '永远亭中寄宿狂气的月之兔',
    eclFile: 'ecldata5',
    spEclFile: 'ecldata5sp',
    stdFile: 'stage5',
    bgAnm: 'stg5bg',
    enmAnm: 'stg5enm',
    bossFaceAnm: 'face_st05',
    bossNameJa: '铃仙·优昙华院·因幡',
    bossNameEn: '铃仙·优昙华院·因幡',
    stageBgm: 'th08_11',
    bossBgm: 'th08_12',
    msgPrefix: 'msg5',
    timeQuota: [1100, 1300, 1500, 1700, 1700],
    skyColorTop: '#1c0518',
    skyColorBot: '#3a0c2a',
    fogColor: '#28071f',
  },
  {
    key: '6a',
    index: 6,
    titleJa: '最终面A  藏匿公主的夜空之珠',
    subtitleJa: '虚假的满月与月之头脑',
    eclFile: 'ecldata6',
    spEclFile: 'ecldata6sp',
    stdFile: 'stage6',
    bgAnm: 'stg6bg',
    enmAnm: 'stg6enm',
    bossFaceAnm: 'face_st06',
    bossNameJa: '八意 永琳',
    bossNameEn: '八意 永琳',
    stageBgm: 'th08_13',
    bossBgm: 'th08_14',
    msgPrefix: 'msg6',
    timeQuota: [0, 0, 0, 0, 0],
    skyColorTop: '#040618',
    skyColorBot: '#111b44',
    fogColor: '#090f2c',
  },
  {
    key: '6b',
    index: 6,
    titleJa: '最终面B  五个难题',
    subtitleJa: '真正的满月与永远的公主',
    eclFile: 'ecldata7',
    spEclFile: 'ecldata7sp',
    stdFile: 'stage7',
    bgAnm: 'stg7bg',
    enmAnm: 'stg7enm',
    bossFaceAnm: 'face_st07',
    bossNameJa: '蓬莱山 辉夜',
    bossNameEn: '蓬莱山 辉夜',
    stageBgm: 'th08_13',
    bossBgm: 'th08_15',
    msgPrefix: 'msg7',
    timeQuota: [0, 0, 0, 0, 0],
    skyColorTop: '#08041c',
    skyColorBot: '#210e42',
    fogColor: '#13082e',
  },
  {
    key: 'ex',
    index: 7,
    titleJa: '附加面  蓬莱人形',
    subtitleJa: '丑时三刻的竹林中燃烧的不死之炎',
    eclFile: 'ecldata8',
    spEclFile: 'ecldata8sp',
    stdFile: 'stage8',
    bgAnm: 'stg8bg',
    enmAnm: 'stg8enm',
    bossFaceAnm: 'face_st08',
    bossNameJa: '藤原 妹红',
    bossNameEn: '藤原 妹红',
    stageBgm: 'th08_18',
    bossBgm: 'th08_19',
    msgPrefix: 'msg8',
    timeQuota: [10, 10, 10, 10, 10],
    skyColorTop: '#160406',
    skyColorBot: '#380a0d',
    fogColor: '#250608',
  },
];

export interface GameOptions {
  startingLives: number;
  startingBombs: number;
  bgmVolume: number;
  sfxVolume: number;
  showHitboxAlways: boolean;
  pixelSmooth: boolean;
}

export interface SpellRecord {
  seen: number;
  captured: number;
  bestBonus: number;
}

export interface SaveData {
  highScores: Record<string, number>;
  spellRecords: Record<string, SpellRecord>;
  options: GameOptions;
}

export type SceneType =
  | 'title'
  | 'difficulty'
  | 'character'
  | 'stage_practice'
  | 'spell_practice'
  | 'gameplay'
  | 'music_room'
  | 'result'
  | 'option'
  | 'ending';

export type PlayMode = 'story' | 'extra' | 'practice' | 'spell';

export interface SpellCardMeta {
  ecl: string;
  sub: number;
  id: number;
  type: number;
  face: number;
  name: string;
  diffMask?: number;
  diff?: Difficulty;
  hp?: number;
}

export interface LastWordStageOverride {
  bossName: string;
  enmAnm: string;
  bossSpriteBase: number;
  bossFaceAnm: string;
  bgm: string;
  stageKey: StageKey;
}

// Boss sprite/portrait/BGM overrides for the 6 playable-character Last Words (IDs 216..221)
export const LAST_WORD_OVERRIDES: Record<string, LastWordStageOverride> = {
  ecldata_sk: { bossName: '十六夜 咲夜', enmAnm: 'player02', bossSpriteBase: 0, bossFaceAnm: 'face_sk00', bgm: 'th08_17', stageKey: 'ex' },
  ecldata_ym: { bossName: '魂魄 妖梦', enmAnm: 'player03', bossSpriteBase: 0, bossFaceAnm: 'face_ym00', bgm: 'th08_17', stageKey: 'ex' },
  ecldata_al: { bossName: '爱丽丝·玛格特罗依德', enmAnm: 'player01', bossSpriteBase: 11, bossFaceAnm: 'face_al00', bgm: 'th08_17', stageKey: 'ex' },
  ecldata_rm: { bossName: '蕾米莉亚·斯卡蕾特', enmAnm: 'player02', bossSpriteBase: 11, bossFaceAnm: 'face_rs00', bgm: 'th08_17', stageKey: 'ex' },
  ecldata_yy: { bossName: '西行寺 幽幽子', enmAnm: 'player03', bossSpriteBase: 8, bossFaceAnm: 'face_yy00', bgm: 'th08_17', stageKey: 'ex' },
  ecldata_yk: { bossName: '八云 紫', enmAnm: 'player00', bossSpriteBase: 11, bossFaceAnm: 'face_yk00', bgm: 'th08_17', stageKey: 'ex' },
};

export interface BgmTrackMeta {
  id: number;
  key: string;
  file: string;
  sampleRate: number;
  channels: number;
  introSec: number;
  totalSec: number;
  title: string;
  subtitle: string;
  comment: string;
}
