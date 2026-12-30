import { App as CapApp } from '@capacitor/app';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';
import './styles/main.css';
import { GameEngine } from './engine/GameEngine';
import { UIManager } from './ui/UIManager';

async function configureMobileEnvironment(): Promise<void> {
  try {
    await StatusBar.hide();
  } catch {
    // Web preview fallback
  }
  try {
    await ScreenOrientation.lock({ orientation: 'landscape' });
  } catch {
    // Web preview fallback
  }
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const uiRoot = document.getElementById('ui-root') as HTMLElement;
  const touchRoot = document.getElementById('touch-hud-root') as HTMLElement;

  let ui: UIManager | null = null;
  const engine = new GameEngine(canvas, {
    onHudUpdate: (snap) => ui?.onHudUpdate(snap),
    onEntranceBanner: (banner) => ui?.onEntranceBanner(banner),
    onMatchEnd: (res, unlocked) => ui?.onMatchEnd(res, unlocked),
    onCommentaryBanner: () => {
      // Reflected directly in HUD banner snapshot
    },
    onModeChange: (mode) => ui?.onModeChange(mode),
  });

  ui = new UIManager(uiRoot, touchRoot, engine);

  // Expose debug handle for automated E2E verification
  (window as unknown as { __IRON_CROWN__: { engine: GameEngine; ui: UIManager } }).__IRON_CROWN__ = {
    engine,
    ui,
  };

  // Android lifecycle background / resume handling
  CapApp.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) {
      engine.setPaused(true);
    } else if (engine.mode !== 'match') {
      engine.setPaused(false);
    }
  }).catch(() => {
    // browser fallback
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      engine.audio.pauseAll();
    } else if (!engine.paused) {
      engine.audio.resumeAll();
    }
  });

  // Android WebView first-touch audio unlock
  const unlockOnce = () => {
    engine.audio.unlock();
    window.removeEventListener('pointerdown', unlockOnce);
    window.removeEventListener('touchstart', unlockOnce);
  };
  window.addEventListener('pointerdown', unlockOnce, { passive: true });
  window.addEventListener('touchstart', unlockOnce, { passive: true });

  await configureMobileEnvironment();
  await engine.init();
}

void bootstrap();
