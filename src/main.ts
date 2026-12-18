import { AssetManager } from './assets/AssetManager';
import { AudioEngine } from './assets/AudioEngine';
import { SpriteRenderer } from './assets/SpriteRenderer';
import { GameEngine } from './engine/GameEngine';
import { InputManager } from './engine/InputManager';
import {
  DIFFICULTY_NAMES,
  SCREEN_H,
  SCREEN_W,
  type CharacterSelection,
  type Difficulty,
  type PlayMode,
  type SaveData,
  type SceneType,
  type SoloMode,
  type SpellCardMeta,
  type StageKey,
  type TeamId,
} from './types';
import { HudRenderer } from './ui/HudRenderer';
import { MusicRoomScene } from './ui/MusicRoomScene';
import { OverlayScenes } from './ui/OverlayScenes';
import { SelectScene } from './ui/SelectScene';
import { TitleScene } from './ui/TitleScene';

const SAVE_KEY = 'th08_web_save_v1';

function loadSaveData(): SaveData {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveData>;
      return {
        highScores: parsed.highScores ?? {},
        spellRecords: parsed.spellRecords ?? {},
        options: {
          startingLives: parsed.options?.startingLives ?? 3,
          startingBombs: parsed.options?.startingBombs ?? 3,
          bgmVolume: parsed.options?.bgmVolume ?? 70,
          sfxVolume: parsed.options?.sfxVolume ?? 65,
          showHitboxAlways: parsed.options?.showHitboxAlways ?? false,
          pixelSmooth: parsed.options?.pixelSmooth ?? true,
        },
      };
    }
  } catch {
    // ignore corrupted save
  }
  return {
    highScores: {},
    spellRecords: {},
    options: {
      startingLives: 3,
      startingBombs: 3,
      bgmVolume: 70,
      sfxVolume: 65,
      showHitboxAlways: false,
      pixelSmooth: true,
    },
  };
}

function persistSaveData(save: SaveData): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage quota errors
  }
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const loadOverlay = document.getElementById('loading-overlay')!;
  const loadBar = document.getElementById('load-bar')!;
  const loadStatus = document.getElementById('load-status')!;
  const mobileControls = document.getElementById('mobile-controls');

  const save = loadSaveData();
  const assets = new AssetManager();
  const audio = new AudioEngine();
  const sprites = new SpriteRenderer(assets);
  const input = new InputManager(() => audio.unlock());

  const isTouchDevice = window.matchMedia('(hover: none) and (pointer: coarse)').matches || window.innerWidth <= 820;
  input.autoShotEnabled = isTouchDevice;

  const applyOptions = () => {
    audio.setBgmVolume(save.options.bgmVolume);
    audio.setSfxVolume(save.options.sfxVolume);
    canvas.style.imageRendering = save.options.pixelSmooth ? 'auto' : 'pixelated';
    ctx.imageSmoothingEnabled = save.options.pixelSmooth;
  };
  applyOptions();

  // Responsive 4:3 scaling filling both desktop and mobile viewports cleanly
  const resizeCanvas = () => {
    const mobileBarH =
      mobileControls && getComputedStyle(mobileControls).display !== 'none'
        ? mobileControls.offsetHeight + 28
        : 28;
    const pad = window.innerWidth <= 640 ? 4 : 20;
    const availW = Math.max(280, window.innerWidth - pad);
    const availH = Math.max(210, window.innerHeight - pad - mobileBarH);
    const scale = Math.min(availW / SCREEN_W, availH / SCREEN_H);
    canvas.style.width = `${Math.floor(SCREEN_W * scale)}px`;
    canvas.style.height = `${Math.floor(SCREEN_H * scale)}px`;
  };
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  await assets.init((pct, msg) => {
    loadBar.style.width = `${pct}%`;
    loadStatus.textContent =
      msg === 'Loading ANM Sprite Index...'
        ? '正在加载原版精灵与符卡索引...'
        : msg === 'Preloading Core Sprites & UI...'
          ? '正在预加载核心角色与弹幕贴图...'
          : '加载完成！';
  });
  audio.setManifest(assets.bgmManifest);

  let scene: SceneType = 'title';
  let pendingMode: PlayMode = 'story';
  let chosenDiff: Difficulty = 1;
  let chosenTeam: TeamId = 0;
  let chosenSolo: SoloMode = 'pair';

  const hud = new HudRenderer();
  const selectScene = new SelectScene(assets, audio, save);
  selectScene.initSpellList();
  const musicRoom = new MusicRoomScene(assets, audio);
  const overlays = new OverlayScenes(audio, save, () => persistSaveData(save), applyOptions);

  const goTitle = () => {
    scene = 'title';
    titleScene.enter();
  };

  const game = new GameEngine(
    assets,
    audio,
    sprites,
    save,
    () => persistSaveData(save),
    goTitle,
    (route) => {
      scene = 'ending';
      overlays.enterEnding(route, game.teamId, game.player.score);
    },
  );

  const titleScene = new TitleScene(audio, (id) => {
    if (id === 'start') {
      pendingMode = 'story';
      scene = 'difficulty';
    } else if (id === 'extra') {
      pendingMode = 'extra';
      chosenDiff = 4;
      scene = 'character';
    } else if (id === 'practice') {
      pendingMode = 'practice';
      scene = 'difficulty';
    } else if (id === 'spell') {
      pendingMode = 'spell';
      scene = 'difficulty';
    } else if (id === 'result') {
      scene = 'result';
    } else if (id === 'music') {
      scene = 'music_room';
      musicRoom.enter();
    } else if (id === 'option') {
      scene = 'option';
    }
  });

  const startFromCharacter = (sel: CharacterSelection) => {
    chosenTeam = sel.teamId;
    chosenSolo = sel.soloMode;
    if (pendingMode === 'story') {
      scene = 'gameplay';
      void game.startRun('story', chosenDiff, chosenTeam, '1', undefined, chosenSolo);
    } else if (pendingMode === 'extra') {
      scene = 'gameplay';
      void game.startRun('extra', 4, chosenTeam, 'ex', undefined, chosenSolo);
    } else if (pendingMode === 'practice') {
      selectScene.diffCursor = chosenDiff > 3 ? 1 : chosenDiff;
      scene = 'stage_practice';
    } else if (pendingMode === 'spell') {
      selectScene.setSpellFilter(chosenDiff);
      scene = 'spell_practice';
    }
  };

  // Unified pointer/touch coordinate helper
  const toCanvasCoords = (clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * SCREEN_W,
      y: ((clientY - rect.top) / rect.height) * SCREEN_H,
    };
  };

  const handleCanvasTap = (x: number, y: number) => {
    audio.unlock();
    switch (scene) {
      case 'title':
        titleScene.handleClick(x, y);
        break;
      case 'difficulty':
        selectScene.handleDifficultyTap(x, y, pendingMode === 'spell', (d) => {
          chosenDiff = d;
          scene = 'character';
        });
        break;
      case 'character':
        selectScene.handleCharacterTap(x, y, startFromCharacter);
        break;
      case 'stage_practice':
        selectScene.handleStagePracticeTap(
          x,
          y,
          (d) => {
            chosenDiff = d;
          },
          (stgKey) => {
            scene = 'gameplay';
            void game.startRun('practice', chosenDiff, chosenTeam, stgKey, undefined, chosenSolo);
          },
        );
        break;
      case 'spell_practice':
        selectScene.handleSpellPracticeTap(x, y, (sc) => {
          const stgKey = selectScene.getStageKeyForSpell(sc);
          const spDiff = sc.diff ?? (chosenDiff > 4 ? 1 : chosenDiff);
          scene = 'gameplay';
          void game.startRun('spell', spDiff, chosenTeam, stgKey, sc, chosenSolo);
        });
        break;
      case 'music_room':
        musicRoom.handleTap(x, y);
        break;
      case 'result':
        overlays.handleResultTap(x, y);
        break;
      case 'option':
        overlays.handleOptionTap(x, y, goTitle);
        break;
      case 'ending':
        goTitle();
        break;
      case 'gameplay':
        game.handleTap(x, y, input);
        break;
    }
  };

  // Mouse hover on Title + click on all scenes
  canvas.addEventListener('mousemove', (e) => {
    if (scene === 'title') {
      const p = toCanvasCoords(e.clientX, e.clientY);
      titleScene.handleMouseMove(p.x, p.y);
    }
  });

  // Pointer drag (for silky-smooth 1:1 mobile touch movement during gameplay!) & tap
  let activePointerId: number | null = null;
  let lastPtrX = 0;
  let lastPtrY = 0;
  let dragMovedDist = 0;

  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    e.preventDefault();
    activePointerId = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);
    const p = toCanvasCoords(e.clientX, e.clientY);
    lastPtrX = p.x;
    lastPtrY = p.y;
    dragMovedDist = 0;
  });

  canvas.addEventListener('pointermove', (e) => {
    if (activePointerId !== e.pointerId) return;
    const p = toCanvasCoords(e.clientX, e.clientY);
    const dx = p.x - lastPtrX;
    const dy = p.y - lastPtrY;
    lastPtrX = p.x;
    lastPtrY = p.y;
    dragMovedDist += Math.hypot(dx, dy);
    if (scene === 'gameplay' && game.subState === 'playing' && !game.msg.active) {
      input.addTouchDelta(dx, dy);
    }
  });

  const finishPointer = (e: PointerEvent) => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    if (dragMovedDist < 12) {
      const p = toCanvasCoords(e.clientX, e.clientY);
      handleCanvasTap(p.x, p.y);
    }
  };
  canvas.addEventListener('pointerup', finishPointer);
  canvas.addEventListener('pointercancel', finishPointer);

  // Mobile Control Bar buttons
  const btnAuto = document.getElementById('btn-auto-shot');
  const btnFocus = document.getElementById('btn-focus');
  const btnBomb = document.getElementById('btn-bomb');
  const btnBack = document.getElementById('btn-back');

  const syncAutoBtn = () => {
    if (!btnAuto) return;
    btnAuto.textContent = input.autoShotEnabled ? '自动射击:开' : '自动射击:关';
    btnAuto.classList.toggle('active', input.autoShotEnabled);
  };
  syncAutoBtn();

  btnAuto?.addEventListener('click', () => {
    audio.unlock();
    input.autoShotEnabled = !input.autoShotEnabled;
    syncAutoBtn();
  });

  let focusToggled = false;
  btnFocus?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    focusToggled = !focusToggled;
    input.setVirtualAction('focus', focusToggled);
    btnFocus.classList.toggle('active', focusToggled);
    btnFocus.textContent = focusToggled ? '妖怪态:开' : '低速/妖怪';
  });

  btnBomb?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    input.pulseVirtualAction('bomb');
  });

  btnBack?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    if (scene === 'gameplay') {
      input.pulseVirtualAction('pause');
    } else {
      input.pulseVirtualAction('bomb');
    }
  });

  // Start on Title Screen
  titleScene.enter();
  loadBar.style.width = '100%';
  loadOverlay.classList.add('hidden');
  resizeCanvas();

  // Fixed 60Hz timestep loop
  const STEP_MS = 1000 / 60;
  let lastTime = performance.now();
  let accumulator = 0;

  const tick = () => {
    input.poll();

    switch (scene) {
      case 'title':
        titleScene.update(input);
        break;
      case 'difficulty':
        selectScene.updateDifficulty(
          input,
          pendingMode === 'spell',
          (d) => {
            chosenDiff = d;
            scene = 'character';
          },
          goTitle,
        );
        break;
      case 'character':
        selectScene.updateCharacter(input, startFromCharacter, () => {
          scene = pendingMode === 'extra' ? 'title' : 'difficulty';
        });
        break;
      case 'stage_practice':
        selectScene.updateStagePractice(
          input,
          (d) => {
            chosenDiff = d;
          },
          (stgKey: StageKey) => {
            scene = 'gameplay';
            void game.startRun('practice', chosenDiff, chosenTeam, stgKey, undefined, chosenSolo);
          },
          () => {
            scene = 'character';
          },
        );
        break;
      case 'spell_practice':
        selectScene.updateSpellPractice(
          input,
          (sc: SpellCardMeta) => {
            const stgKey = selectScene.getStageKeyForSpell(sc);
            const spDiff = sc.diff ?? chosenDiff;
            scene = 'gameplay';
            void game.startRun('spell', spDiff, chosenTeam, stgKey, sc, chosenSolo);
          },
          () => {
            scene = 'character';
          },
        );
        break;
      case 'gameplay':
        game.update(input);
        break;
      case 'music_room':
        musicRoom.update(input, goTitle);
        break;
      case 'result':
        overlays.updateResult(input, goTitle);
        break;
      case 'option':
        overlays.updateOption(input, goTitle);
        break;
      case 'ending':
        overlays.updateEnding(input, goTitle);
        break;
    }
  };

  const render = () => {
    ctx.clearRect(0, 0, SCREEN_W, SCREEN_H);
    switch (scene) {
      case 'title':
        titleScene.render(ctx, sprites);
        break;
      case 'difficulty':
        selectScene.renderDifficulty(
          ctx,
          sprites,
          pendingMode === 'spell',
          pendingMode === 'spell' ? '符卡练习' : pendingMode === 'practice' ? '关卡练习' : '故事模式',
        );
        break;
      case 'character':
        selectScene.renderCharacter(ctx, sprites, DIFFICULTY_NAMES[chosenDiff]);
        break;
      case 'stage_practice':
        selectScene.renderStagePractice(ctx, sprites, chosenDiff > 3 ? 1 : chosenDiff);
        break;
      case 'spell_practice':
        selectScene.renderSpellPractice(ctx, sprites);
        break;
      case 'gameplay':
        game.renderPlayfield(ctx);
        hud.render(ctx, sprites, game);
        break;
      case 'music_room':
        musicRoom.render(ctx, sprites);
        break;
      case 'result':
        overlays.renderResult(ctx, sprites);
        break;
      case 'option':
        overlays.renderOption(ctx, sprites);
        break;
      case 'ending':
        overlays.renderEnding(ctx, sprites);
        break;
    }
  };

  const loop = (now: number) => {
    const dt = Math.min(100, now - lastTime);
    lastTime = now;
    accumulator += dt;
    while (accumulator >= STEP_MS) {
      tick();
      accumulator -= STEP_MS;
    }
    render();
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

void bootstrap();
