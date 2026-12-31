import type { AudioSettings } from '../types/game';

export type AudioChannel = Exclude<keyof AudioSettings, 'announcerVoice'>;

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private channelGains: Record<AudioChannel, GainNode | null> = {
    entranceMusic: null,
    music: null,
    crowd: null,
    commentary: null,
    announcer: null,
    sfx: null,
    menu: null,
  };
  private bufferCache = new Map<string, AudioBuffer>();
  private loadingPromises = new Map<string, Promise<AudioBuffer | null>>();
  private activeMusic: { src: AudioBufferSourceNode; gain: GainNode; track: string } | null = null;
  private activeCrowd: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private settings: AudioSettings = {
    entranceMusic: 0.80,
    music: 0.65,
    crowd: 0.72,
    commentary: 0.78,
    announcer: 0.85,
    sfx: 0.94,
    menu: 0.70,
    announcerVoice: 'stinger_only',
  };
  private unlocked = false;
  private muted = false;
  private lastCommentaryAt = 0;

  constructor(initial?: Partial<AudioSettings>) {
    if (initial) this.settings = { ...this.settings, ...initial };
  }

  public unlock(): void {
    if (this.unlocked && this.ctx?.state === 'running') return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 1;
        this.masterGain.connect(this.ctx.destination);
        (Object.keys(this.channelGains) as AudioChannel[]).forEach((ch) => {
          const g = this.ctx!.createGain();
          g.gain.value = this.settings[ch];
          g.connect(this.masterGain!);
          this.channelGains[ch] = g;
        });
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.unlocked = true;
    } catch {
      // Headless / restricted browser audio fallback
    }
  }

  public setSettings(next: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...next };
    (Object.keys(this.channelGains) as AudioChannel[]).forEach((ch) => {
      const g = this.channelGains[ch];
      if (g && this.ctx) {
        g.gain.setTargetAtTime(this.settings[ch], this.ctx.currentTime, 0.04);
      }
    });
  }

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 1, this.ctx.currentTime, 0.04);
    }
  }

  private async loadTrack(trackName: string): Promise<AudioBuffer | null> {
    if (!this.ctx) this.unlock();
    if (!this.ctx) return null;
    if (this.bufferCache.has(trackName)) return this.bufferCache.get(trackName)!;
    if (this.loadingPromises.has(trackName)) return this.loadingPromises.get(trackName)!;

    const p = (async () => {
      try {
        const res = await fetch(`./assets/audio/${trackName}.mp3`);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const decoded = await this.ctx!.decodeAudioData(arr);
        this.bufferCache.set(trackName, decoded);
        return decoded;
      } catch {
        return null;
      } finally {
        this.loadingPromises.delete(trackName);
      }
    })();

    this.loadingPromises.set(trackName, p);
    return p;
  }

  public async playMusic(trackName: string, loop = true, volume = 1.0, isEntrance?: boolean): Promise<void> {
    if (this.activeMusic?.track === trackName) return;
    this.stopMusic(0.25);
    const buf = await this.loadTrack(trackName);
    const chan: AudioChannel = (isEntrance ?? trackName.startsWith('theme_')) ? 'entranceMusic' : 'music';
    const targetGain = this.channelGains[chan] ?? this.channelGains.music;
    if (!buf || !this.ctx || !targetGain) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = loop;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, this.ctx.currentTime);
      gain.gain.linearRampToValueAtTime(volume, this.ctx.currentTime + 0.35);
      src.connect(gain);
      gain.connect(targetGain);
      src.start();
      this.activeMusic = { src, gain, track: trackName };
    } catch {
      // ignore autoplay block until next gesture
    }
  }

  public stopMusic(fadeSec = 0.3): void {
    if (!this.activeMusic || !this.ctx) return;
    const { src, gain } = this.activeMusic;
    this.activeMusic = null;
    try {
      gain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, Math.max(0.05, fadeSec * 0.3));
      src.stop(this.ctx.currentTime + fadeSec + 0.05);
    } catch {
      // already stopped
    }
  }

  public async startCrowdAmbience(): Promise<void> {
    if (this.activeCrowd) return;
    const buf = await this.loadTrack('crowd_ambience');
    if (!buf || !this.ctx || !this.channelGains.crowd) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0.55;
      src.connect(gain);
      gain.connect(this.channelGains.crowd);
      src.start();
      this.activeCrowd = { src, gain };
    } catch {
      // ignore
    }
  }

  public setCrowdExcitement(level: number): void {
    if (!this.activeCrowd || !this.ctx) return;
    const target = 0.42 + Math.min(1, Math.max(0, level)) * 0.65;
    this.activeCrowd.gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  public stopCrowdAmbience(): void {
    if (!this.activeCrowd) return;
    try {
      this.activeCrowd.src.stop();
    } catch {
      // ignore
    }
    this.activeCrowd = null;
  }

  public async playOneShot(
    trackName: string,
    channel: AudioChannel = 'sfx',
    volume = 1.0,
    panX = 0,
    rateJitter = 0
  ): Promise<void> {
    const buf = await this.loadTrack(trackName);
    if (!buf || !this.ctx || !this.channelGains[channel]) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      if (rateJitter > 0) {
        src.playbackRate.value = 1 + (Math.random() * 2 - 1) * rateJitter;
      }
      const gain = this.ctx.createGain();
      gain.gain.value = volume;

      if (typeof this.ctx.createStereoPanner === 'function' && Math.abs(panX) > 0.02) {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = Math.max(-0.9, Math.min(0.9, panX));
        src.connect(gain);
        gain.connect(panner);
        panner.connect(this.channelGains[channel]!);
      } else {
        src.connect(gain);
        gain.connect(this.channelGains[channel]!);
      }
      src.start();
    } catch {
      // ignore
    }
  }

  public playCommentary(clip: 'comm_big_move' | 'comm_finisher' | 'comm_nearfall' | 'comm_weapon' | 'comm_reversal'): void {
    const now = performance.now();
    if (now - this.lastCommentaryAt < 4500 && clip !== 'comm_finisher') return;
    this.lastCommentaryAt = now;
    void this.playOneShot(clip, 'commentary', 1.0);
  }

  public playAnnouncer(clip: 'announcer_intro' | 'announcer_champion' | 'announcer_winner'): void {
    void this.playOneShot(clip, 'announcer', 1.0);
  }

  public playRefereeCount(n: 1 | 2 | 3): void {
    void this.playOneShot(`ref_${n}`, 'announcer', 0.95);
    void this.playOneShot('mat_thud', 'sfx', 0.85);
  }

  public playCrowdReaction(kind: 'cheer' | 'boo' | 'nearfall'): void {
    const track = kind === 'cheer' ? 'crowd_cheer' : kind === 'boo' ? 'crowd_boo' : 'crowd_nearfall';
    void this.playOneShot(track, 'crowd', 0.95, 0, 0.04);
  }

  public playUI(kind: 'click' | 'confirm'): void {
    void this.playOneShot(kind === 'click' ? 'ui_click' : 'ui_confirm', 'menu', 0.8);
  }

  public pauseAll(): void {
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend();
    }
  }

  public resumeAll(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }
}
