#!/usr/bin/env python3
"""
IRON CROWN: WRESTLING REVOLUTION v2.0.0 — Broadcast Arena Audio & Music Pipeline
Produces heavy, punchy low-end wrestling SFX, warm layered stadium crowd roars/chants,
and distinct genre-authentic original entrance themes (heavy rock, dark organ & bell,
booming 808 hip-hop, industrial metal, epic championship brass, high-energy arena synth).
ZERO high-pitched cartoon beeps or tinny sine chimes.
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


def lowpass_1pole(x: np.ndarray, cutoff_hz: float) -> np.ndarray:
    """Fast one-pole lowpass filter via vectorized exponential smoothing / FFT."""
    if cutoff_hz <= 0 or cutoff_hz >= SR * 0.49:
        return x
    fft = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), d=1.0 / SR)
    resp = 1.0 / np.sqrt(1.0 + (freqs / cutoff_hz) ** 4)
    return np.fft.irfft(fft * resp, n=len(x)).astype(np.float32)


def bandpass_fft(x: np.ndarray, low_hz: float, high_hz: float) -> np.ndarray:
    fft = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), d=1.0 / SR)
    hp = 1.0 / np.sqrt(1.0 + (low_hz / np.maximum(freqs, 1.0)) ** 4)
    lp = 1.0 / np.sqrt(1.0 + (freqs / high_hz) ** 4)
    return np.fft.irfft(fft * hp * lp, n=len(x)).astype(np.float32)


def write_wav_and_mp3(samples: np.ndarray, out_mp3: Path, bitrate: str = "128k", af: str = ""):
    out_mp3.parent.mkdir(parents=True, exist_ok=True)
    peak = float(np.max(np.abs(samples)))
    if peak > 1e-6:
        samples = samples / peak * 0.90
    pcm = np.clip(samples * 32767.0, -32767, 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = tf.name
    try:
        with wave.open(wav_path, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path]
        if af:
            cmd += ["-af", af]
        cmd += ["-b:a", bitrate, str(out_mp3)]
        subprocess.run(cmd, check=True)
    finally:
        if os.path.exists(wav_path):
            os.remove(wav_path)


def synth_entrance_theme(name: str, bpm: int, root_hz: float, pattern: list, style: str, duration: float = 18.0):
    """Synthesize genre-authentic arena entrance themes with warm sub-bass, punchy drums, and rich harmonic layers."""
    n = int(SR * duration)
    t = np.linspace(0, duration, n, endpoint=False, dtype=np.float32)
    beat_sec = 60.0 / bpm
    rng = np.random.default_rng(abs(hash(name)) % (2**32))

    beat_phase = (t % beat_sec) / beat_sec
    bar_beat = np.floor(t / beat_sec).astype(np.int32) % 4
    step_sec = beat_sec * 0.5
    step_idx = np.floor(t / step_sec).astype(np.int32) % len(pattern)
    semis = np.array(pattern, dtype=np.float32)[step_idx]
    freq = root_hz * (2.0 ** (semis / 12.0))
    step_pos = (t % step_sec) / step_sec

    phase = 2.0 * math.pi * np.cumsum(freq) / SR
    phase_5th = 2.0 * math.pi * np.cumsum(freq * 1.498) / SR
    phase_sub = 2.0 * math.pi * np.cumsum(freq * 0.5) / SR

    # Punchy Arena Kick Drum
    kick_trig = (bar_beat == 0) | (bar_beat == 2)
    if style in ("heavy_rock", "hiphop_808"):
        kick_trig = kick_trig | ((bar_beat == 1) & (beat_phase > 0.5))
    kick_t = beat_phase * beat_sec
    kick_decay = 6.5 if style == "hiphop_808" else 16.0
    kick_env = np.exp(-kick_t * kick_decay) * kick_trig
    kick_pitch = 42.0 + 108.0 * np.exp(-kick_t * 36.0)
    kick = np.sin(2.0 * math.pi * np.cumsum(kick_pitch) / SR) * kick_env * (0.85 if style == "hiphop_808" else 0.72)

    # Heavy Snare (low-mid body + filtered snap, ZERO harsh metallic hiss)
    snare_phase = ((t + beat_sec) % (2.0 * beat_sec)) / (2.0 * beat_sec)
    snare_t = snare_phase * (2.0 * beat_sec)
    snare_noise = bandpass_fft(rng.normal(0, 1, n).astype(np.float32), 450, 3400)
    snare_env = np.exp(-snare_t * 22.0) * (snare_t < 0.28)
    snare = (snare_noise * 0.55 + np.sin(2.0 * math.pi * 165.0 * snare_t) * 0.65) * snare_env * 0.48

    # Subtle Warm Closed Hat
    hat_t = (t % (beat_sec * 0.5))
    hat_noise = bandpass_fft(rng.normal(0, 1, n).astype(np.float32), 3200, 6800)
    hat = hat_noise * np.exp(-hat_t * 62.0) * (0.14 if style == "hiphop_808" else 0.08)

    if style == "dark_organ":
        # Gothic Pipe Organ + Deep Funeral Bell Tolls + Sub Drone
        organ_chord = (
            np.sin(phase) * 0.45
            + np.sin(phase * 0.5) * 0.50
            + np.sin(phase * 1.498) * 0.30
            + np.sin(phase * 2.0) * 0.20
        )
        organ = lowpass_1pole(np.tanh(organ_chord * 1.7), 1600.0) * 0.48
        # Deep tolling church/arena gong every 4 beats
        gong_t = t % (beat_sec * 4.0)
        gong = np.exp(-gong_t * 1.35) * (
            np.sin(2.0 * math.pi * 92.5 * gong_t) * 0.55
            + np.sin(2.0 * math.pi * 138.6 * gong_t) * 0.32
            + np.sin(2.0 * math.pi * 221.0 * gong_t) * 0.18
        ) * 0.55
        mix = kick * 0.65 + snare * 0.4 + organ + gong
    elif style == "hiphop_808":
        # Booming 808 Sub-Bass + Dark Brass Stabs + Crisp Trap/Boom-Bap Groove
        sub808 = np.tanh(np.sin(phase_sub) * 2.4) * np.exp(-step_pos * 1.8) * 0.62
        brass_stab = lowpass_1pole(
            np.tanh((np.sin(phase) + 0.6 * np.sin(phase_5th) + 0.35 * np.sin(phase * 2.0)) * 2.6),
            1900.0,
        ) * np.exp(-step_pos * 5.2) * 0.34
        mix = kick + snare + hat + sub808 + brass_stab
    elif style == "heavy_rock":
        # Palm-Muted Chugging Drop-D Distorted Power Chords + Punchy Rock Bass
        chug_env = np.exp(-step_pos * 4.2)
        raw_gtr = np.sin(phase) + 0.72 * np.sin(phase_5th) + 0.42 * np.sin(phase * 2.0) + 0.22 * np.sin(phase * 3.0)
        guitar = lowpass_1pole(np.tanh(raw_gtr * 4.8), 2400.0) * chug_env * 0.46
        bass = lowpass_1pole(np.tanh(np.sin(phase_sub) * 2.2), 340.0) * 0.52
        mix = kick + snare + hat + guitar + bass
    elif style == "epic_brass":
        # Warm Stadium Brass Fanfare + Timpani + Sub Foundation
        swell = np.minimum(1.0, step_pos * 8.0) * np.exp(-step_pos * 1.6)
        brass_raw = np.sin(phase) + 0.55 * np.sin(phase * 2.0) + 0.35 * np.sin(phase_5th) + 0.25 * np.sin(phase * 3.0)
        brass = lowpass_1pole(np.tanh(brass_raw * 2.0), 2100.0) * swell * 0.46
        bass = lowpass_1pole(np.sin(phase_sub), 280.0) * 0.50
        mix = kick + snare * 0.75 + hat * 0.6 + brass + bass
    else:
        # High-Energy Arena Synth + Driving Bassline (warm low-passed saw, ZERO harsh high buzz)
        saw = 2.0 * ((phase / (2.0 * math.pi)) % 1.0) - 1.0
        lead = lowpass_1pole(np.tanh((saw * 0.55 + np.sin(phase_5th) * 0.45) * 2.0), 2300.0) * np.exp(-step_pos * 2.8) * 0.36
        bass = lowpass_1pole(np.tanh(np.sin(phase_sub) * 2.1), 360.0) * 0.52
        mix = kick + snare + hat + lead + bass

    fade = int(SR * 0.12)
    mix[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
    mix[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)

    # Warm arena hall reverb & broadcast punch mastering via ffmpeg
    af = "lowpass=f=7500,aecho=0.8:0.78:48|96:0.22|0.12,acompressor=threshold=-14dB:ratio=3:attack=5:release=60"
    write_wav_and_mp3(mix, OUT_AUDIO / f"{name}.mp3", bitrate="128k", af=af)


def synth_sfx():
    rng = np.random.default_rng(2026)

    # 1. Authentic Heavy Brass Ring Bell (deep resonant bronze partials — NOT a tinny sine chime!)
    dur = 2.6
    t = np.linspace(0, dur, int(SR * dur), endpoint=False, dtype=np.float32)
    bell = np.zeros_like(t)
    for start in (0.0, 0.44, 0.88):
        dt = np.maximum(0.0, t - start)
        active = (t >= start).astype(np.float32)
        strike = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 800, 3200) * np.exp(-dt * 75.0) * active * 0.55
        body = active * (
            np.sin(2.0 * math.pi * 415.0 * dt) * np.exp(-dt * 2.1) * 0.52
            + np.sin(2.0 * math.pi * 622.0 * dt) * np.exp(-dt * 2.6) * 0.34
            + np.sin(2.0 * math.pi * 836.0 * dt) * np.exp(-dt * 3.2) * 0.25
            + np.sin(2.0 * math.pi * 1244.0 * dt) * np.exp(-dt * 4.5) * 0.14
            + np.sin(2.0 * math.pi * 1680.0 * dt) * np.exp(-dt * 6.0) * 0.08
        )
        bell += body + strike
    write_wav_and_mp3(bell, OUT_AUDIO / "bell_ring.mp3", af="lowpass=f=4800,aecho=0.8:0.8:55|110:0.30|0.16")

    # 2. Meaty Heavy Punch Impact (deep chest thud + leather slap)
    t = np.linspace(0, 0.32, int(SR * 0.32), endpoint=False, dtype=np.float32)
    sub_f = 135.0 * np.exp(-t * 28.0) + 42.0
    sub_thud = np.sin(2.0 * math.pi * np.cumsum(sub_f) / SR) * np.exp(-t * 16.0) * 0.95
    meat_slap = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 160, 1450) * np.exp(-t * 34.0) * 0.80
    punch = np.tanh((sub_thud + meat_slap) * 1.45)
    write_wav_and_mp3(punch, OUT_AUDIO / "punch_hit.mp3", af="bass=g=5:f=90,lowpass=f=3200")

    # 3. Heavy Kick / Chest Chop Impact (sharp mid slap + deep low punch)
    t = np.linspace(0, 0.36, int(SR * 0.36), endpoint=False, dtype=np.float32)
    kf = 165.0 * np.exp(-t * 30.0) + 46.0
    k_thud = np.sin(2.0 * math.pi * np.cumsum(kf) / SR) * np.exp(-t * 14.0) * 0.90
    k_slap = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 280, 2400) * np.exp(-t * 28.0) * 0.88
    write_wav_and_mp3(np.tanh((k_thud + k_slap) * 1.4), OUT_AUDIO / "kick_hit.mp3", af="bass=g=4:f=100,lowpass=f=4200")

    # 4. Heavy Ring Mat Body Slam (hollow wooden springboard ring boom + sub punch!)
    t = np.linspace(0, 0.78, int(SR * 0.78), endpoint=False, dtype=np.float32)
    sf = 92.0 * np.exp(-t * 14.0) + 28.0
    ring_boom = np.sin(2.0 * math.pi * np.cumsum(sf) / SR) * np.exp(-t * 6.2) * 1.0
    spring_board = np.sin(2.0 * math.pi * 112.0 * t) * np.exp(-t * 9.5) * 0.45
    canvas_hit = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 90, 950) * np.exp(-t * 15.0) * 0.75
    slam = np.tanh((ring_boom + spring_board + canvas_hit) * 1.45)
    write_wav_and_mp3(slam, OUT_AUDIO / "body_slam.mp3", af="bass=g=7:f=75,aecho=0.8:0.75:40|85:0.22|0.10")

    # 5. Mat Thud / Referee Slap (hollow ring board palm slap)
    t = np.linspace(0, 0.38, int(SR * 0.38), endpoint=False, dtype=np.float32)
    mf = 105.0 * np.exp(-t * 18.0) + 38.0
    mat = np.sin(2.0 * math.pi * np.cumsum(mf) / SR) * np.exp(-t * 11.0) * 0.92 + bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 140, 1300) * np.exp(-t * 24.0) * 0.65
    write_wav_and_mp3(np.tanh(mat * 1.3), OUT_AUDIO / "mat_thud.mp3", af="bass=g=5:f=85,aecho=0.8:0.7:35:0.18")

    # 6. Ring Rope Snap & Cable Twang
    t = np.linspace(0, 0.48, int(SR * 0.48), endpoint=False, dtype=np.float32)
    rope_f = 68.0 + 24.0 * np.exp(-t * 9.0) * np.sin(t * 26.0)
    rope = np.sin(2.0 * math.pi * np.cumsum(rope_f) / SR) * np.exp(-t * 7.2) * 0.85 + bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 180, 1100) * np.exp(-t * 18.0) * 0.42
    write_wav_and_mp3(rope, OUT_AUDIO / "rope_bounce.mp3", af="bass=g=4:f=90")

    # 7. Reverberant Steel Chair Clang (heavy metallic crunch + arena slapback!)
    t = np.linspace(0, 0.85, int(SR * 0.85), endpoint=False, dtype=np.float32)
    clang = (
        np.exp(-t * 5.8) * (
            np.sin(2.0 * math.pi * 245.0 * t) * 0.45
            + np.sin(2.0 * math.pi * 438.0 * t) * 0.38
            + np.sin(2.0 * math.pi * 762.0 * t) * 0.32
            + np.sin(2.0 * math.pi * 1315.0 * t) * 0.24
        )
        + bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 350, 3800) * np.exp(-t * 24.0) * 0.85
        + np.sin(2.0 * math.pi * 75.0 * t) * np.exp(-t * 14.0) * 0.55
    )
    write_wav_and_mp3(np.tanh(clang * 1.5), OUT_AUDIO / "chair_hit.mp3", af="aecho=0.8:0.8:48|105:0.32|0.18,lowpass=f=5200")

    # 8. Wood Table Break (snapping plywood crack + splintering crunch + heavy floor slam)
    t = np.linspace(0, 1.0, int(SR * 1.0), endpoint=False, dtype=np.float32)
    noise = rng.normal(0, 1, len(t)).astype(np.float32)
    snap1 = bandpass_fft(noise, 320, 2900) * np.exp(-t * 18.0) * 0.95
    snap2 = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 450, 3400) * np.exp(-np.maximum(0, t - 0.06) * 14.0) * (t > 0.06) * 0.80
    snap3 = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 250, 1800) * np.exp(-np.maximum(0, t - 0.14) * 11.0) * (t > 0.14) * 0.60
    wood_boom = np.sin(2.0 * math.pi * np.cumsum(85.0 * np.exp(-t * 10.0) + 30.0) / SR) * np.exp(-t * 6.0) * 0.95
    write_wav_and_mp3(np.tanh((snap1 + snap2 + snap3 + wood_boom) * 1.4), OUT_AUDIO / "table_break.mp3", af="bass=g=5:f=80,aecho=0.8:0.75:45:0.20")

    # 9. Ladder Aluminum Clatter & Crash
    t = np.linspace(0, 0.78, int(SR * 0.78), endpoint=False, dtype=np.float32)
    ladder = (
        np.exp(-t * 6.8) * (
            np.sin(2.0 * math.pi * 310.0 * t) * 0.40
            + np.sin(2.0 * math.pi * 590.0 * t) * 0.35
            + np.sin(2.0 * math.pi * 1080.0 * t) * 0.28
        )
        + bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 400, 3200) * np.exp(-t * 16.0) * 0.60
        + np.sin(2.0 * math.pi * 68.0 * t) * np.exp(-t * 10.0) * 0.50
    )
    write_wav_and_mp3(ladder, OUT_AUDIO / "ladder_hit.mp3", af="aecho=0.8:0.75:45|95:0.26|0.14")

    # 10. Cinematic Finisher Sub-Bass Impact Boom
    t = np.linspace(0, 1.25, int(SR * 1.25), endpoint=False, dtype=np.float32)
    ff = 115.0 * np.exp(-t * 9.5) + 26.0
    fin_sub = np.sin(2.0 * math.pi * np.cumsum(ff) / SR) * np.exp(-t * 3.8) * 1.0
    fin_crack = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 120, 1800) * np.exp(-t * 10.5) * 0.85
    write_wav_and_mp3(np.tanh((fin_sub + fin_crack) * 1.5), OUT_AUDIO / "finisher_impact.mp3", af="bass=g=8:f=65,aecho=0.8:0.8:55|120:0.28|0.16")

    # 11. Reversal Air Whoosh + Deep Snap (ZERO high cartoon whistle!)
    t = np.linspace(0, 0.34, int(SR * 0.34), endpoint=False, dtype=np.float32)
    whoosh = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 180, 1400) * (np.sin(math.pi * t / 0.34) ** 1.4) * 0.80
    snap = np.sin(2.0 * math.pi * 92.0 * t) * np.exp(-t * 22.0) * 0.55
    write_wav_and_mp3(whoosh + snap, OUT_AUDIO / "reversal_whoosh.mp3")

    # 12. Stadium Pyro Boom (sub-bass concussion + crackling firework roar)
    t = np.linspace(0, 1.6, int(SR * 1.6), endpoint=False, dtype=np.float32)
    pf = 68.0 * np.exp(-t * 5.0) + 22.0
    pyro_sub = np.sin(2.0 * math.pi * np.cumsum(pf) / SR) * np.exp(-t * 2.8) * 1.0
    pyro_blast = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 70, 2600) * np.exp(-t * 3.4) * 0.90
    write_wav_and_mp3(np.tanh((pyro_sub + pyro_blast) * 1.45), OUT_AUDIO / "pyro_boom.mp3", af="bass=g=8:f=60,aecho=0.8:0.85:70|150:0.35|0.20")

    # 13. Sleek Console UI Click & Confirm (deep tactile bass thump — ZERO high-pitched cartoon beeps!)
    t = np.linspace(0, 0.09, int(SR * 0.09), endpoint=False, dtype=np.float32)
    ui_click = np.sin(2.0 * math.pi * np.cumsum(160.0 * np.exp(-t * 45.0) + 55.0) / SR) * np.exp(-t * 42.0) * 0.7 + bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 300, 1200) * np.exp(-t * 68.0) * 0.25
    write_wav_and_mp3(ui_click, OUT_AUDIO / "ui_click.mp3", af="lowpass=f=1800")

    t = np.linspace(0, 0.26, int(SR * 0.26), endpoint=False, dtype=np.float32)
    ui_conf = (
        np.sin(2.0 * math.pi * 110.0 * t) * np.exp(-t * 11.0) * 0.75
        + np.sin(2.0 * math.pi * 165.0 * t) * np.exp(-t * 13.0) * 0.45
        + bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 180, 1100) * np.exp(-t * 28.0) * 0.35
    )
    write_wav_and_mp3(ui_conf, OUT_AUDIO / "ui_confirm.mp3", af="lowpass=f=2000,aecho=0.8:0.7:35:0.15")

    # 14. Warm Layered Stadium Crowd Ambience, Roars, Boos & Rhythmic Chants
    def make_stadium_crowd(dur_s: float, mode: str):
        n = int(SR * dur_s)
        tt = np.linspace(0, dur_s, n, endpoint=False, dtype=np.float32)
        base_n = rng.normal(0, 1, n).astype(np.float32)
        # Warm low-mid stadium body + human vocal formant band (260–1900 Hz)
        warm_bed = bandpass_fft(base_n, 110, 620) * 0.65
        vocal_roar = bandpass_fft(rng.normal(0, 1, n).astype(np.float32), 380, 2100) * 0.55
        if mode == "ambience":
            mod = 0.84 + 0.16 * np.sin(2.0 * math.pi * 0.32 * tt)
            out = (warm_bed + vocal_roar * 0.55) * mod
        elif mode == "cheer":
            env = np.sin(math.pi * tt / dur_s) ** 0.55
            # Rhythmic crowd chant pulses inside the cheer
            chant = 0.75 + 0.25 * np.maximum(0.0, np.sin(2.0 * math.pi * 1.8 * tt))
            out = (warm_bed * 0.9 + vocal_roar * 1.35) * env * chant
        elif mode == "boo":
            env = np.sin(math.pi * tt / dur_s) ** 0.6
            boo_band = bandpass_fft(rng.normal(0, 1, n).astype(np.float32), 180, 480) * 1.15
            out = (warm_bed + boo_band) * env
        else:  # nearfall dramatic gasp + roar
            env = np.exp(-np.abs(tt - dur_s * 0.42) * 2.2)
            out = (warm_bed * 0.8 + vocal_roar * 1.55) * env
        fade = int(SR * 0.15)
        out[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
        out[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)
        return out

    crowd_af = "lowpass=f=3800,aecho=0.8:0.8:60|120:0.25|0.14"
    write_wav_and_mp3(make_stadium_crowd(9.0, "ambience"), OUT_AUDIO / "crowd_ambience.mp3", bitrate="112k", af=crowd_af)
    write_wav_and_mp3(make_stadium_crowd(3.5, "cheer"), OUT_AUDIO / "crowd_cheer.mp3", bitrate="112k", af=crowd_af)
    write_wav_and_mp3(make_stadium_crowd(3.0, "boo"), OUT_AUDIO / "crowd_boo.mp3", bitrate="112k", af=crowd_af)
    write_wav_and_mp3(make_stadium_crowd(2.4, "nearfall"), OUT_AUDIO / "crowd_nearfall.mp3", bitrate="112k", af=crowd_af)

    # 15. Authentic Referee Mat-Slap Cadence + Crowd Pop (NO robotic espeak-ng voice!)
    for idx in (1, 2, 3):
        t = np.linspace(0, 0.52, int(SR * 0.52), endpoint=False, dtype=np.float32)
        slap_f = 100.0 * np.exp(-t * 16.0) + 34.0 + idx * 4.0
        slap = np.sin(2.0 * math.pi * np.cumsum(slap_f) / SR) * np.exp(-t * 10.5) * 0.95
        palm = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 180, 1400) * np.exp(-t * 26.0) * 0.65
        pop = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 340, 1900) * np.sin(math.pi * t / 0.52) * (0.28 + idx * 0.14)
        write_wav_and_mp3(np.tanh((slap + palm + pop) * 1.3), OUT_AUDIO / f"ref_{idx}.mp3", af="bass=g=5:f=80,aecho=0.8:0.7:40:0.18")

    # 16. Arena Broadcast Stingers (deep brass/drum cues replacing robotic espeak-ng clips by default)
    for cname, root in [
        ("announcer_intro", 98.0),
        ("announcer_champion", 110.0),
        ("announcer_winner", 130.81),
        ("comm_big_move", 82.41),
        ("comm_finisher", 73.42),
        ("comm_nearfall", 92.50),
        ("comm_weapon", 77.78),
        ("comm_reversal", 103.83),
    ]:
        dur_c = 1.4 if cname.startswith("announcer") else 0.75
        t = np.linspace(0, dur_c, int(SR * dur_c), endpoint=False, dtype=np.float32)
        env = np.minimum(1.0, t * 18.0) * np.exp(-t * (2.2 if cname.startswith("announcer") else 4.2))
        stinger = lowpass_1pole(
            np.tanh((np.sin(2.0 * math.pi * root * t) + 0.6 * np.sin(2.0 * math.pi * root * 1.498 * t) + 0.4 * np.sin(2.0 * math.pi * root * 0.5 * t)) * 2.2),
            1600.0,
        ) * env * 0.55
        crowd_sw = bandpass_fft(rng.normal(0, 1, len(t)).astype(np.float32), 280, 1800) * np.sin(math.pi * t / dur_c) * 0.50
        write_wav_and_mp3(stinger + crowd_sw, OUT_AUDIO / f"{cname}.mp3", af="aecho=0.8:0.75:50|100:0.24|0.12")

    # Victory Fanfare (epic stadium brass + timpani)
    synth_entrance_theme("victory_fanfare", 114, 110.0, [0, 4, 7, 12, 12, 11, 7, 12], "epic_brass", duration=8.0)


def main():
    OUT_AUDIO.mkdir(parents=True, exist_ok=True)
    # Distinct archetype entrance vibes: heavy_rock, dark_organ, hiphop_808, epic_brass, arena_synth
    themes = [
        ("theme_sovereign", 104, 82.41, [0, 0, 3, 5, 7, 5, 3, 2, 0, 0, 7, 10, 12, 10, 7, 5], "epic_brass"),
        ("theme_titan", 86, 65.41, [0, 0, 0, 1, 0, 0, 3, 1, 0, 0, 5, 3, 1, 0, -2, 0], "dark_organ"),
        ("theme_brawler", 122, 82.41, [0, 3, 5, 0, 3, 6, 5, 0, 3, 5, 3, 0, 7, 5, 3, 0], "heavy_rock"),
        ("theme_legend", 92, 73.42, [0, 2, 3, 7, 5, 3, 2, 0, 0, 7, 10, 12, 10, 7, 5, 3], "dark_organ"),
        ("theme_technical", 126, 98.0, [0, 3, 7, 10, 7, 3, 5, 2, 0, 3, 7, 12, 10, 7, 5, 3], "heavy_rock"),
        ("theme_lotus", 118, 92.5, [0, 1, 5, 7, 8, 7, 5, 1, 0, 5, 7, 12, 8, 7, 5, 1], "arena_synth"),
        ("theme_maestro", 106, 87.31, [0, 1, 4, 5, 7, 8, 7, 5, 4, 1, 0, 4, 7, 5, 4, 0], "hiphop_808"),
        ("theme_aero", 136, 110.0, [0, 4, 7, 12, 9, 7, 4, 7, 0, 5, 9, 12, 11, 9, 7, 4], "arena_synth"),
        ("theme_flashpoint", 96, 73.42, [0, 3, 5, 7, 10, 7, 5, 3, 0, 7, 10, 12, 10, 7, 5, 3], "hiphop_808"),
        ("theme_scorpion", 128, 92.5, [0, 1, 4, 5, 7, 5, 4, 1, 0, 4, 7, 11, 12, 11, 7, 4], "heavy_rock"),
        ("theme_syndicate", 94, 69.30, [0, 0, 5, 3, 0, 0, 7, 5, 0, 3, 5, 7, 5, 3, 0, 0], "hiphop_808"),
        ("theme_highland", 116, 82.41, [0, 2, 5, 7, 9, 7, 5, 2, 0, 5, 7, 12, 9, 7, 5, 0], "heavy_rock"),
        ("theme_empress", 112, 98.0, [0, 3, 7, 10, 12, 10, 7, 3, 5, 7, 10, 14, 12, 10, 7, 5], "epic_brass"),
        ("theme_valkyrie", 90, 73.42, [0, 0, 1, 3, 7, 6, 3, 1, 0, 0, 7, 8, 7, 3, 1, 0], "dark_organ"),
        ("theme_neon", 138, 110.0, [0, 4, 7, 11, 12, 11, 7, 4, 2, 5, 9, 12, 11, 9, 7, 4], "arena_synth"),
        ("theme_reina", 124, 98.0, [0, 1, 4, 7, 8, 7, 4, 1, 0, 4, 7, 12, 8, 7, 4, 0], "heavy_rock"),
        ("theme_queens", 100, 82.41, [0, 4, 7, 9, 12, 9, 7, 4, 0, 5, 9, 12, 14, 12, 9, 7], "hiphop_808"),
        ("theme_shadows", 88, 69.30, [0, 3, 6, 7, 6, 3, 2, 0, 0, 6, 7, 10, 9, 7, 6, 3], "dark_organ"),
        ("menu_theme", 108, 82.41, [0, 3, 7, 5, 0, 7, 10, 7, 5, 3, 2, 0, 3, 5, 7, 12], "epic_brass"),
    ]
    print(f"Synthesizing {len(themes)} distinct genre entrance & arena themes (v2.0.0)...")
    for name, bpm, root_hz, pat, style in themes:
        synth_entrance_theme(name, bpm, root_hz, pat, style)

    print("Synthesizing heavy low-end wrestling SFX, brass ring bell & warm stadium crowd...")
    synth_sfx()

    files = list(OUT_AUDIO.glob("*.mp3"))
    total_mb = sum(p.stat().st_size for p in files) / (1024 * 1024)
    print(f"DONE v2.0.0 Audio! Generated {len(files)} broadcast-mastered audio tracks ({total_mb:.2f} MB, ZERO robotic TTS, ZERO cartoon beeps).")


if __name__ == "__main__":
    main()
