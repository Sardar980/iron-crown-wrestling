import { Haptics, ImpactStyle } from '@capacitor/haptics';
import type { ControlSettings, InputState } from '../types/game';

/**
 * True Simultaneous Multi-Touch Android HUD + Keyboard + Dual-Gamepad Input Controller.
 * Each pointerId is tracked independently so players can move the virtual joystick with
 * one thumb while simultaneously tapping/holding Strike, Grapple, Reverse, Finisher, or Pin.
 */
export class TouchControls {
  private keys = new Set<string>();
  private activePointerButtons = new Map<number, string>();
  private joyX = 0;
  private joyZ = 0;
  private joyPointerId: number | null = null;
  private joyOrigin = { x: 0, y: 0 };
  private settings: ControlSettings;
  private editMode = false;
  private container: HTMLElement | null = null;
  private knobEl: HTMLElement | null = null;
  private onLayoutChange?: (settings: ControlSettings) => void;
  private pulseQueue = new Set<string>();

  constructor(settings: ControlSettings, onLayoutChange?: (settings: ControlSettings) => void) {
    this.settings = settings;
    this.onLayoutChange = onLayoutChange;
    this.bindKeyboard();
  }

  public isTouchDevice(): boolean {
    try {
      return (
        window.matchMedia('(pointer: coarse)').matches ||
        'ontouchstart' in window ||
        (navigator.maxTouchPoints ?? 0) > 0 ||
        /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent || '')
      );
    } catch {
      return false;
    }
  }

  public shouldShowTouchOverlay(): boolean {
    return this.editMode || this.isTouchDevice() || Boolean(this.settings.showTouchControlsOnDesktop);
  }

  public updateSettings(settings: ControlSettings): void {
    this.settings = settings;
    this.applyButtonPositions();
  }

  public setEditMode(enabled: boolean): void {
    this.editMode = enabled;
    if (this.container) this.container.classList.toggle('hud-edit-mode', enabled);
  }

  public mount(container: HTMLElement): void {
    this.container = container;
    container.innerHTML = `
      <div class="touch-joystick-zone" id="ic-joy-zone">
        <div class="touch-joystick-base">
          <div class="touch-joystick-knob" id="ic-joy-knob"></div>
        </div>
      </div>
      <div class="touch-buttons-layer" id="ic-btn-layer">
        ${this.renderBtn('strike', '&#9889;', 'HIT', 'btn-strike')}
        ${this.renderBtn('heavy', '&#128165;', 'HVY', 'btn-heavy')}
        ${this.renderBtn('grapple', '&#129309;', 'GRP', 'btn-grapple')}
        ${this.renderBtn('reverse', '&#128737;', 'REV', 'btn-reverse')}
        ${this.renderBtn('finisher', '&#9733;', 'FIN', 'btn-finisher')}
        ${this.renderBtn('pin', '1-3', 'PIN', 'btn-pin')}
        ${this.renderBtn('action', '&#9874;', 'ACT', 'btn-action')}
        ${this.renderBtn('taunt', '&#9994;', 'TNT', 'btn-taunt')}
        ${this.renderBtn('switch', '&#8646;', 'TAG', 'btn-switch')}
      </div>
    `;

    this.knobEl = container.querySelector('#ic-joy-knob');
    const joyZone = container.querySelector('#ic-joy-zone') as HTMLElement;
    this.bindJoystick(joyZone);
    this.bindButtons(container);
    this.applyButtonPositions();
  }

  private renderBtn(id: string, icon: string, label: string, cls: string): string {
    return `<button type="button" class="touch-act-btn ${cls}" data-act="${id}"><span class="tb-ico">${icon}</span><span class="tb-lbl">${label}</span></button>`;
  }

  private applyButtonPositions(): void {
    if (!this.container) return;
    this.container.querySelectorAll<HTMLElement>('.touch-act-btn').forEach((btn) => {
      const id = btn.dataset.act!;
      const cfg = this.settings.buttonLayout[id];
      if (cfg) {
        btn.style.left = `${cfg.xPct}%`;
        btn.style.top = `${cfg.yPct}%`;
        btn.style.transform = `translate(-50%, -50%) scale(${cfg.scale})`;
      }
    });
  }

  private bindJoystick(zone: HTMLElement): void {
    const maxR = 46;
    zone.addEventListener('pointerdown', (e) => {
      if (this.editMode || this.joyPointerId !== null) return;
      e.preventDefault();
      zone.setPointerCapture(e.pointerId);
      this.joyPointerId = e.pointerId;
      const rect = zone.getBoundingClientRect();
      this.joyOrigin = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      this.updateJoy(e.clientX, e.clientY, maxR);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.updateJoy(e.clientX, e.clientY, maxR);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.joyX = 0;
      this.joyZ = 0;
      if (this.knobEl) this.knobEl.style.transform = 'translate(0px, 0px)';
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
  }

  private updateJoy(cx: number, cy: number, maxR: number): void {
    const dx = cx - this.joyOrigin.x;
    const dy = cy - this.joyOrigin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxR, dist);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    if (this.knobEl) this.knobEl.style.transform = `translate(${kx}px, ${ky}px)`;
    const sens = this.settings.joystickSensitivity;
    this.joyX = Math.max(-1, Math.min(1, (kx / maxR) * sens));
    this.joyZ = Math.max(-1, Math.min(1, (ky / maxR) * sens));
  }

  private bindButtons(container: HTMLElement): void {
    container.querySelectorAll<HTMLElement>('.touch-act-btn').forEach((btn) => {
      const id = btn.dataset.act!;
      let dragPointerId: number | null = null;

      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        btn.setPointerCapture(e.pointerId);
        if (this.editMode) {
          dragPointerId = e.pointerId;
          return;
        }
        this.activePointerButtons.set(e.pointerId, id);
        this.pulseQueue.add(id);
        btn.classList.add('pressed');
        this.triggerHaptic(id === 'finisher' ? ImpactStyle.Heavy : ImpactStyle.Light);
      });

      btn.addEventListener('pointermove', (e) => {
        if (e.pointerId !== dragPointerId || !this.editMode) return;
        const rect = container.getBoundingClientRect();
        const xPct = Math.max(8, Math.min(96, ((e.clientX - rect.left) / rect.width) * 100));
        const yPct = Math.max(12, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100));
        if (this.settings.buttonLayout[id]) {
          this.settings.buttonLayout[id].xPct = Math.round(xPct);
          this.settings.buttonLayout[id].yPct = Math.round(yPct);
          this.applyButtonPositions();
        }
      });

      const release = (e: PointerEvent) => {
        if (e.pointerId === dragPointerId) {
          dragPointerId = null;
          this.onLayoutChange?.(this.settings);
          return;
        }
        this.activePointerButtons.delete(e.pointerId);
        const stillHeld = Array.from(this.activePointerButtons.values()).includes(id);
        if (!stillHeld) btn.classList.remove('pressed');
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
    });
  }

  private isButtonHeld(id: string): boolean {
    for (const v of this.activePointerButtons.values()) {
      if (v === id) return true;
    }
    return false;
  }

  private bindKeyboard(): void {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      const code = e.code;
      this.keys.add(code);
      if (['KeyJ', 'KeyU', 'KeyK', 'KeyL', 'KeyF', 'KeyP', 'KeyE', 'KeyT', 'KeyQ', 'Space', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad0'].includes(code)) {
        this.pulseQueue.add(code);
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
  }

  public samplePlayer1(): InputState {
    let mx = this.joyX;
    let mz = this.joyZ;
    if (this.keys.has('KeyA')) mx -= 1;
    if (this.keys.has('KeyD')) mx += 1;
    if (this.keys.has('KeyW')) mz -= 1;
    if (this.keys.has('KeyS')) mz += 1;

    const gp = navigator.getGamepads?.()?.[0];
    if (gp) {
      if (Math.abs(gp.axes[0]) > 0.18) mx = gp.axes[0];
      if (Math.abs(gp.axes[1]) > 0.18) mz = gp.axes[1];
    }

    const consume = (touchKey: string, keyCode: string, gpBtn?: number): boolean => {
      const pulsed = this.pulseQueue.has(touchKey) || this.pulseQueue.has(keyCode);
      this.pulseQueue.delete(touchKey);
      this.pulseQueue.delete(keyCode);
      return pulsed || (gpBtn !== undefined && Boolean(gp?.buttons[gpBtn]?.pressed));
    };

    const reverseHeld = this.isButtonHeld('reverse') || this.keys.has('KeyL') || Boolean(gp?.buttons[4]?.pressed);
    const sprintHeld = this.keys.has('ShiftLeft') || Math.hypot(mx, mz) > 0.88 || Boolean(gp?.buttons[5]?.pressed);

    return {
      moveX: Math.max(-1, Math.min(1, mx)),
      moveZ: Math.max(-1, Math.min(1, mz)),
      sprint: sprintHeld,
      strike: consume('strike', 'KeyJ', 2),
      heavyStrike: consume('heavy', 'KeyU', 3),
      grapple: consume('grapple', 'KeyK', 0),
      reverse: consume('reverse', 'KeyL', 4) || reverseHeld,
      finisher: consume('finisher', 'KeyF', 1) || consume('finisher', 'Space'),
      pin: consume('pin', 'KeyP', 6),
      taunt: consume('taunt', 'KeyT', 7),
      contextAction: consume('action', 'KeyE', 8),
      switchTarget: consume('switch', 'KeyQ', 9),
    };
  }

  public samplePlayer2(): InputState {
    let mx = 0;
    let mz = 0;
    if (this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('ArrowRight')) mx += 1;
    if (this.keys.has('ArrowUp')) mz -= 1;
    if (this.keys.has('ArrowDown')) mz += 1;

    const gp = navigator.getGamepads?.()?.[1];
    if (gp) {
      if (Math.abs(gp.axes[0]) > 0.18) mx = gp.axes[0];
      if (Math.abs(gp.axes[1]) > 0.18) mz = gp.axes[1];
    }

    const consume = (code: string, gpBtn?: number): boolean => {
      const p = this.pulseQueue.has(code);
      this.pulseQueue.delete(code);
      return p || (gpBtn !== undefined && Boolean(gp?.buttons[gpBtn]?.pressed));
    };

    return {
      moveX: mx,
      moveZ: mz,
      sprint: this.keys.has('ShiftRight') || Math.hypot(mx, mz) > 0.9,
      strike: consume('Numpad1', 2),
      heavyStrike: consume('Numpad2', 3),
      grapple: consume('Numpad3', 0),
      reverse: this.keys.has('Numpad0') || Boolean(gp?.buttons[4]?.pressed),
      finisher: this.keys.has('Enter') || Boolean(gp?.buttons[1]?.pressed),
      pin: this.keys.has('Period') || Boolean(gp?.buttons[6]?.pressed),
      taunt: this.keys.has('Slash'),
      contextAction: this.keys.has('Comma'),
      switchTarget: this.keys.has('Quote'),
    };
  }

  private triggerHaptic(style: ImpactStyle): void {
    if (!this.settings.hapticsEnabled) return;
    Haptics.impact({ style }).catch(() => { /* web fallback */ });
  }
}
