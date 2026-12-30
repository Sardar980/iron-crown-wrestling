#!/usr/bin/env python3
"""
IRON CROWN: WRESTLING REVOLUTION — Original Multi-Track Wrestling Audio Generator
Produces original entrance themes, layered arena crowd reactions, physical wrestling
impact SFX, referee counts, ring announcer intros, and broadcast commentary clips.
All audio is 100% original procedural synthesis + ffmpeg broadcast mastering.
"""

import math
import os
import subprocess
import tempfile
import wave
from pathlib import Path
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT_AUDIO = ROOT / "public" / "assets" / "audio"
SR = 44100


def write_wav_and_mp3(samples: np.ndarray, out_mp3: Path, bitrate: str = "128k"):
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    peak = np.max(np.abs(samples))
    if peak > 1e-6:
        samples = samples / max(peak, 1.0) * 0.92
    pcm = np.clip(samples * 32767.0, -32767, 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = tf.name
    try:
        with wave.open(wav_path, "wb") as wf:
            wf.setnchannels(1 if pcm.ndim == 1 else pcm.shape[1])
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path, "-b:a", bitrate, str(out_mp3)],
            check=True,
        )
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


def synth_entrance_theme(name: str, bpm: int, root_hz: float, pattern: list, style: str, duration: float = 18.0):
    """Synthesize a rich, layered arena entrance theme (heavy drums, bass, distorted guitar/brass/synth lead)."""
    n = int(SR * duration)
    t = np.linspace(0, duration, n, endpoint=False, dtype=np.float32)
    beat_sec = 60.0 / bpm
    rng = np.random.default_rng(abs(hash(name)) % (2**32))

    # 1. Punchy Arena Kick + Snare + Hi-hat
    beat_phase = (t % beat_sec) / beat_sec
    bar_beat = np.floor(t / beat_sec).astype(np.int32) % 4
    kick_env = np.exp(-beat_phase * 18.0) * ((bar_beat == 0) | (bar_beat == 2) | ((style == "heavy") & (beat_phase > 0.5) & (bar_beat == 1)))
    kick_freq = 48.0 + 95.0 * np.exp(-beat_phase * 34.0)
    kick = np.sin(2 * math.pi * np.cumsum(kick_freq) / SR) * kick_env * 0.65

    snare_phase = ((t + beat_sec) % (2 * beat_sec)) / (2 * beat_sec)
    snare_env = np.exp(-snare_phase * 26.0) * (snare_phase < 0.25)
    snare = (rng.normal(0, 1, n).astype(np.float32) * 0.55 + np.sin(2 * math.pi * 190 * t) * 0.45) * snare_env * 0.42

    hat_phase = (t % (beat_sec * 0.5)) / (beat_sec * 0.5)
    hat = rng.normal(0, 1, n).astype(np.float32) * np.exp(-hat_phase * 48.0) * 0.12

    # 2. Riff melody & power-chord bass
    step_sec = beat_sec * 0.5
    step_idx = np.floor(t / step_sec).astype(np.int32) % len(pattern)
    semis = np.array(pattern, dtype=np.float32)[step_idx]
    freq = root_hz * (2.0 ** (semis / 12.0))
    step_env = np.exp(-((t % step_sec) / step_sec) * (3.2 if style in ("heavy", "rock") else 2.2))

    phase = 2 * math.pi * np.cumsum(freq) / SR
    phase_5th = 2 * math.pi * np.cumsum(freq * 1.498) / SR
    phase_oct = 2 * math.pi * np.cumsum(freq * 2.0) / SR

    if style in ("heavy", "rock"):
        # Distorted electric guitar power chord + sub bass
        guitar = np.tanh((np.sin(phase) + 0.65 * np.sin(phase_5th) + 0.45 * np.sin(phase_oct)) * 3.8) * step_env * 0.36
        bass = np.sin(phase * 0.5) * 0.42
    elif style == "orchestral":
        # Royal brass fanfare + timpani weight
        brass = (np.sin(phase) + 0.5 * np.sin(2 * phase) + 0.35 * np.sin(3 * phase) + 0.2 * np.sin(phase_5th)) * step_env * 0.32
        guitar = np.tanh(brass * 1.8) * 0.38
        bass = np.sin(phase * 0.5) * 0.45
    elif style == "electronic":
        # High-energy arena synthwave/EDM lead + punchy bass
        saw = 2.0 * ((phase / (2 * math.pi)) % 1.0) - 1.0
        guitar = np.tanh((saw * 0.5 + np.sin(phase_oct) * 0.5) * 2.1) * step_env * 0.32
        bass = np.sin(phase * 0.5) * (0.42 + 0.15 * np.sin(2 * math.pi * t / beat_sec))
    else:
        # Technical / Dramatic industrial rock
        guitar = np.tanh((np.sin(phase) + 0.7 * np.sin(phase_5th) + 0.3 * np.sin(3 * phase)) * 2.8) * step_env * 0.34
        bass = np.sin(phase * 0.5) * 0.40

    # Arena reverb tail approximation (simple multi-tap delay)
    mix = kick + snare + hat + guitar + bass
    delay1 = int(SR * 0.085)
    delay2 = int(SR * 0.17)
    wet = mix.copy()
    wet[delay1:] += mix[:-delay1] * 0.24
    wet[delay2:] += mix[:-delay2] * 0.14

    # Smooth fade edges for seamless looping
    fade = int(SR * 0.08)
    wet[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
    wet[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
    write_wav_and_mp3(wet, OUT_AUDIO / f"{name}.mp3", bitrate="112k")


def synth_sfx():
    rng = np.random.default_rng(1337)

    # Ring Bell (metallic multi-harmonic bell strike x3)
    dur = 2.4
    t = np.linspace(0, dur, int(SR * dur), endpoint=False, dtype=np.float32)
    bell = np.zeros_like(t)
    for start in (0.0, 0.38, 0.76):
        dt = np.maximum(0.0, t - start)
        active = t >= start
        env = np.exp(-dt * 3.8) * active
        bell += env * (
            np.sin(2 * math.pi * 880 * dt) * 0.45
            + np.sin(2 * math.pi * 1765 * dt) * 0.28
            + np.sin(2 * math.pi * 2410 * dt) * 0.18
            + np.sin(2 * math.pi * 3520 * dt) * 0.10
        )
    write_wav_and_mp3(bell, OUT_AUDIO / "bell_ring.mp3")

    # Punch impact
    t = np.linspace(0, 0.28, int(SR * 0.28), endpoint=False, dtype=np.float32)
    punch = (np.sin(2 * math.pi * (140 * np.exp(-t * 18) + 45) * t) * np.exp(-t * 22) * 0.75
             + rng.normal(0, 1, len(t)).astype(np.float32) * np.exp(-t * 32) * 0.55)
    write_wav_and_mp3(punch, OUT_AUDIO / "punch_hit.mp3")

    # Kick impact (sharper slap + low thump)
    t = np.linspace(0, 0.32, int(SR * 0.32), endpoint=False, dtype=np.float32)
    kick = (np.sin(2 * math.pi * (185 * np.exp(-t * 22) + 50) * t) * np.exp(-t * 19) * 0.68
            + rng.normal(0, 1, len(t)).astype(np.float32) * np.exp(-t * 26) * 0.75)
    write_wav_and_mp3(kick, OUT_AUDIO / "kick_hit.mp3")

    # Body slam / ring mat heavy thud
    t = np.linspace(0, 0.65, int(SR * 0.65), endpoint=False, dtype=np.float32)
    slam = (np.sin(2 * math.pi * (95 * np.exp(-t * 10) + 32) * t) * np.exp(-t * 7.5) * 0.90
            + np.sin(2 * math.pi * 145 * t) * np.exp(-t * 12) * 0.35
            + rng.normal(0, 1, len(t)).astype(np.float32) * np.exp(-t * 14) * 0.55)
    write_wav_and_mp3(slam, OUT_AUDIO / "body_slam.mp3")

    # Mat thud (referee count slap / knockdown)
    t = np.linspace(0, 0.35, int(SR * 0.35), endpoint=False, dtype=np.float32)
    mat = (np.sin(2 * math.pi * (110 * np.exp(-t * 14) + 38) * t) * np.exp(-t * 12) * 0.85
           + rng.normal(0, 1, len(t)).astype(np.float32) * np.exp(-t * 24) * 0.45)
    write_wav_and_mp3(mat, OUT_AUDIO / "mat_thud.mp3")

    # Ring rope twang/bounce
    t = np.linspace(0, 0.45, int(SR * 0.45), endpoint=False, dtype=np.float32)
    rope = (np.sin(2 * math.pi * (78 + 30 * np.sin(t * 22)) * t) * np.exp(-t * 8.5) * 0.7
            + rng.normal(0, 1, len(t)).astype(np.float32) * np.exp(-t * 22) * 0.25)
    write_wav_and_mp3(rope, OUT_AUDIO / "rope_bounce.mp3")

    # Steel chair metallic clang
    t = np.linspace(0, 0.75, int(SR * 0.75), endpoint=False, dtype=np.float32)
    chair = (
        np.exp(-t * 7.0) * (
            np.sin(2 * math.pi * 412 * t) * 0.4
            + np.sin(2 * math.pi * 689 * t) * 0.35
            + np.sin(2 * math.pi * 1190 * t) * 0.30
            + np.sin(2 * math.pi * 2140 * t) * 0.22
        )
        + rng.normal(0, 1, len(t)).astype(np.float32) * np.exp(-t * 28) * 0.65
    )
    write_wav_and_mp3(chair, OUT_AUDIO / "chair_hit.mp3")

    # Table break (wooden crack + crunch + slam)
    t = np.linspace(0, 0.9, int(SR * 0.9), endpoint=False, dtype=np.float32)
    crack = rng.normal(0, 1, len(t)).astype(np.float32) * (
        np.exp(-t * 16) * 0.8 + np.exp(-np.maximum(0, t - 0.08) * 12) * (t > 0.08) * 0.65
    )
    wood_thud = np.sin(2 * math.pi * (88 * np.exp(-t * 8) + 34) * t) * np.exp(-t * 6.5) * 0.85
    write_wav_and_mp3(crack + wood_thud, OUT_AUDIO / "table_break.mp3")

    # Ladder metallic clatter
    t = np.linspace(0, 0.65, int(SR * 0.65), endpoint=False, dtype=np.float32)
    ladder = (
        np.exp(-t * 9.0) * (
            np.sin(2 * math.pi * 520 * t) * 0.35
            + np.sin(2 * math.pi * 980 * t) * 0.35
            + np.sin(2 * math.pi * 1640 * t) * 0.28
        )
        + rng.normal(0, 1, len(t)).astype(np.float32) * np.exp(-t * 20) * 0.45
    )
    write_wav_and_mp3(ladder, OUT_AUDIO / "ladder_hit.mp3")

    # Finisher cinematic impact boom
    t = np.linspace(0, 1.1, int(SR * 1.1), endpoint=False, dtype=np.float32)
    fin = (np.sin(2 * math.pi * (120 * np.exp(-t * 8) + 28) * t) * np.exp(-t * 4.5) * 0.95
           + rng.normal(0, 1, len(t)).astype(np.float32) * np.exp(-t * 10) * 0.65)
    write_wav_and_mp3(fin, OUT_AUDIO / "finisher_impact.mp3")

    # Reversal whoosh + snap
    t = np.linspace(0, 0.32, int(SR * 0.32), endpoint=False, dtype=np.float32)
    rev = np.sin(2 * math.pi * (240 + 480 * t) * t) * np.sin(math.pi * t / 0.32) * 0.55 + rng.normal(0, 1, len(t)).astype(np.float32) * np.exp(-t * 18) * 0.3
    write_wav_and_mp3(rev, OUT_AUDIO / "reversal_whoosh.mp3")

    # Pyro explosion boom
    t = np.linspace(0, 1.4, int(SR * 1.4), endpoint=False, dtype=np.float32)
    pyro = (rng.normal(0, 1, len(t)).astype(np.float32) * np.exp(-t * 3.8) * 0.85
            + np.sin(2 * math.pi * (72 * np.exp(-t * 5) + 24) * t) * np.exp(-t * 3.2) * 0.9)
    write_wav_and_mp3(pyro, OUT_AUDIO / "pyro_boom.mp3")

    # UI click & confirm
    t = np.linspace(0, 0.08, int(SR * 0.08), endpoint=False, dtype=np.float32)
    write_wav_and_mp3(np.sin(2 * math.pi * 760 * t) * np.exp(-t * 55) * 0.5, OUT_AUDIO / "ui_click.mp3")
    t = np.linspace(0, 0.22, int(SR * 0.22), endpoint=False, dtype=np.float32)
    write_wav_and_mp3((np.sin(2 * math.pi * 523 * t) + np.sin(2 * math.pi * 784 * t) * (t > 0.06)) * np.exp(-t * 14) * 0.5, OUT_AUDIO / "ui_confirm.mp3")

    # Crowd Ambience (filtered pink-ish arena murmur loop 10s)
    def make_crowd(dur_s: float, energy: float, swell: bool = False, boo: bool = False):
        n = int(SR * dur_s)
        noise = rng.normal(0, 1, n).astype(np.float32)
        # Moving-average bandpass approximation for stadium voices
        k1 = np.ones(18, dtype=np.float32) / 18.0
        k2 = np.ones(64, dtype=np.float32) / 64.0
        mid = np.convolve(noise, k1, mode="same") - np.convolve(noise, k2, mode="same") * 0.65
        tt = np.linspace(0, dur_s, n, endpoint=False, dtype=np.float32)
        mod = 0.82 + 0.18 * np.sin(2 * math.pi * 0.45 * tt)
        if swell:
            mod *= np.sin(math.pi * tt / dur_s) ** 0.6
        if boo:
            mid += np.sin(2 * math.pi * 175 * tt + np.sin(tt * 3.0) * 2.0) * 0.12 * mod
        out = mid * mod * energy
        fade = int(SR * 0.12)
        out[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
        out[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
        return out

    write_wav_and_mp3(make_crowd(8.0, 1.0, swell=False), OUT_AUDIO / "crowd_ambience.mp3", bitrate="96k")
    write_wav_and_mp3(make_crowd(3.2, 2.2, swell=True), OUT_AUDIO / "crowd_cheer.mp3", bitrate="96k")
    write_wav_and_mp3(make_crowd(2.8, 1.8, swell=True, boo=True), OUT_AUDIO / "crowd_boo.mp3", bitrate="96k")
    write_wav_and_mp3(make_crowd(2.2, 2.4, swell=True), OUT_AUDIO / "crowd_nearfall.mp3", bitrate="96k")

    # Victory Fanfare
    synth_entrance_theme("victory_fanfare", 118, 146.83, [0, 4, 7, 12, 12, 11, 7, 12], "orchestral", duration=8.0)


def synth_voice_clips():
    """Generate broadcast-mastered referee counts, ring announcer intros, and commentary via espeak-ng + ffmpeg."""
    clips = [
        ("ref_1", "One!", "en+m3", "130", "38"),
        ("ref_2", "Two!", "en+m3", "130", "42"),
        ("ref_3", "Three! Ring the bell!", "en+m3", "135", "48"),
        ("announcer_intro", "Ladies and gentlemen, welcome to Iron Crown: Wrestling Revolution!", "en+f3", "145", "56"),
        ("announcer_champion", "Making their way to the ring, the reigning Iron Crown Champion!", "en+f3", "142", "54"),
        ("announcer_winner", "Here is your winner, and victorious tonight at Iron Crown!", "en+f3", "145", "56"),
        ("comm_big_move", "What an incredible high impact maneuver right in the center of the ring!", "en+m2", "165", "46"),
        ("comm_finisher", "OH! A devastating finisher! That could be all she wrote!", "en+m2", "170", "52"),
        ("comm_nearfall", "Cover! One, two, and a shoulder up at the last possible second!", "en+m2", "168", "50"),
        ("comm_weapon", "Steel collides with flesh! Pure chaos at ringside!", "en+m2", "165", "48"),
        ("comm_reversal", "What a brilliant counter! Turning the tide in an instant!", "en+m2", "165", "48"),
    ]
    for name, text, voice, speed, pitch in clips:
        out_mp3 = OUT_AUDIO / f"{name}.mp3"
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
            wav_path = tf.name
        try:
            subprocess.run(
                ["espeak-ng", "-v", voice, "-s", speed, "-p", pitch, "-w", wav_path, text],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            # Apply arena PA reverb & broadcast EQ filter
            subprocess.run(
                [
                    "ffmpeg", "-y", "-loglevel", "error", "-i", wav_path,
                    "-af", "highpass=f=120,lowpass=f=5500,aecho=0.8:0.7:45|90:0.25|0.12,volume=1.3",
                    "-b:a", "96k", str(out_mp3),
                ],
                check=True,
            )
        finally:
            if os.path.exists(wav_path):
                os.remove(wav_path)


def main():
    OUT_AUDIO.mkdir(parents=True, exist_ok=True)
    themes = [
        ("theme_sovereign", 112, 110.0, [0, 0, 3, 5, 7, 5, 3, 2, 0, 0, 7, 10, 12, 10, 7, 5], "orchestral"),
        ("theme_titan", 98, 82.41, [0, 0, 0, 1, 0, 0, 3, 1, 0, 0, 5, 3, 1, 0, -2, 0], "heavy"),
        ("theme_brawler", 124, 98.0, [0, 3, 5, 0, 3, 6, 5, 0, 3, 5, 3, 0, 7, 5, 3, 0], "rock"),
        ("theme_legend", 108, 123.47, [0, 2, 3, 7, 5, 3, 2, 0, 0, 7, 10, 12, 10, 7, 5, 3], "orchestral"),
        ("theme_technical", 128, 116.54, [0, 3, 7, 10, 7, 3, 5, 2, 0, 3, 7, 12, 10, 7, 5, 3], "technical"),
        ("theme_lotus", 132, 130.81, [0, 1, 5, 7, 8, 7, 5, 1, 0, 5, 7, 12, 8, 7, 5, 1], "technical"),
        ("theme_maestro", 122, 110.0, [0, 1, 4, 5, 7, 8, 7, 5, 4, 1, 0, 4, 7, 5, 4, 0], "rock"),
        ("theme_aero", 142, 146.83, [0, 4, 7, 12, 9, 7, 4, 7, 0, 5, 9, 12, 11, 9, 7, 4], "electronic"),
        ("theme_flashpoint", 138, 138.59, [0, 3, 5, 7, 10, 7, 5, 3, 0, 7, 10, 12, 10, 7, 5, 3], "electronic"),
        ("theme_scorpion", 130, 123.47, [0, 1, 4, 5, 7, 5, 4, 1, 0, 4, 7, 11, 12, 11, 7, 4], "rock"),
        ("theme_syndicate", 120, 92.5, [0, 0, 5, 3, 0, 0, 7, 5, 0, 3, 5, 7, 5, 3, 0, 0], "heavy"),
        ("theme_highland", 116, 110.0, [0, 2, 5, 7, 9, 7, 5, 2, 0, 5, 7, 12, 9, 7, 5, 0], "rock"),
        ("theme_empress", 126, 146.83, [0, 3, 7, 10, 12, 10, 7, 3, 5, 7, 10, 14, 12, 10, 7, 5], "orchestral"),
        ("theme_valkyrie", 114, 98.0, [0, 0, 1, 3, 7, 6, 3, 1, 0, 0, 7, 8, 7, 3, 1, 0], "heavy"),
        ("theme_neon", 146, 164.81, [0, 4, 7, 11, 12, 11, 7, 4, 2, 5, 9, 12, 11, 9, 7, 4], "electronic"),
        ("theme_reina", 128, 130.81, [0, 1, 4, 7, 8, 7, 4, 1, 0, 4, 7, 12, 8, 7, 4, 0], "rock"),
        ("theme_queens", 134, 146.83, [0, 4, 7, 9, 12, 9, 7, 4, 0, 5, 9, 12, 14, 12, 9, 7], "electronic"),
        ("theme_shadows", 118, 103.83, [0, 3, 6, 7, 6, 3, 2, 0, 0, 6, 7, 10, 9, 7, 6, 3], "technical"),
        ("menu_theme", 116, 110.0, [0, 3, 7, 5, 0, 7, 10, 7, 5, 3, 2, 0, 3, 5, 7, 12], "orchestral"),
    ]
    print(f"Synthesizing {len(themes)} original entrance & menu themes...")
    for name, bpm, root_hz, pat, style in themes:
        synth_entrance_theme(name, bpm, root_hz, pat, style)

    print("Synthesizing physical wrestling SFX and arena crowd layers...")
    synth_sfx()

    print("Synthesizing broadcast referee, ring announcer, and commentary audio...")
    synth_voice_clips()

    files = list(OUT_AUDIO.glob("*.mp3"))
    total_mb = sum(p.stat().st_size for p in files) / (1024 * 1024)
    print(f"DONE! Generated {len(files)} genuine audio tracks ({total_mb:.2f} MB total).")


if __name__ == "__main__":
    main()
