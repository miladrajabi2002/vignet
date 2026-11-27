"""Build the editable audio stems and the synchronized 48 kHz review mix."""

import argparse
import json
import re
import subprocess
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT / "assets/audio"
RATE = 48_000
TIME = json.loads((ROOT / "timing.js").read_text().split("=", 1)[1].strip().rstrip(";"))
LENGTH = round(TIME["duration"] * RATE)


def ffmpeg(*args):
    return subprocess.run(
        ["ffmpeg", "-nostdin", "-hide_banner", "-y", *map(str, args)],
        capture_output=True,
        check=True,
    )


def read_mono(path, filters):
    raw = ffmpeg("-v", "error", "-i", path, "-af", filters, "-ar", RATE, "-ac", 1, "-f", "f32le", "-")
    return np.frombuffer(raw.stdout, dtype="<f4").copy()


def loudness(path):
    result = ffmpeg("-i", path, "-af", "loudnorm=I=-15.5:TP=-1.4:LRA=8:print_format=json", "-f", "null", "-")
    log = result.stderr.decode()
    return json.loads(re.findall(r'\{[^{}]+"input_i"[^{}]+\}', log)[-1])


def pcm16(path, samples):
    samples = np.clip(samples, -1, 1)
    wavfile.write(path, RATE, np.rint(samples * 32767).astype(np.int16))


def ramp(wave, size):
    wave[:size] *= np.linspace(0, 1, size, dtype=np.float32)
    wave[-size:] *= np.linspace(1, 0, size, dtype=np.float32)
    return wave


def timegrid(seconds):
    return np.arange(round(seconds * RATE), dtype=np.float32) / RATE


def place(track, wave, seconds, pan=0):
    start = round(seconds * RATE)
    count = min(len(wave), len(track) - start)
    if count > 0:
        stereo = np.sqrt((1 + np.array([-pan, pan], dtype=np.float32)) / 2)
        track[start:start + count] += wave[:count, None] * stereo


def narrator():
    tempo = TIME["voice"]["tempo"]
    wave = read_mono(ROOT / "audio/narration.wav", f"atempo={tempo},highpass=f=66")
    cut = 0
    parts = []
    for original_second, pause in TIME["voice"]["pauses"]:
        middle = round(original_second / tempo * RATE)
        parts.append(ramp(wave[cut:middle].copy(), 228))
        parts.append(np.zeros(round(pause * RATE), dtype=np.float32))
        cut = middle
    parts.append(ramp(wave[cut:].copy(), 228))
    speech = np.concatenate(parts)
    if len(speech) >= LENGTH:
        raise ValueError("The narration exceeds the composition.")
    voice = np.zeros((LENGTH, 2), dtype=np.float32)
    place(voice, speech, 0)
    path = AUDIO / "narration-cut.wav"
    pcm16(path, voice)
    voice *= 10 ** ((-17.2 - float(loudness(path)["input_i"])) / 20)
    return voice


def frequency(note):
    return 440 * 2 ** ((note - 69) / 12)


def pluck(note, seconds=1.10, decay=0.29, attack=0.019):
    t = timegrid(seconds)
    phase = 2 * np.pi * frequency(note) * t
    envelope = np.minimum(t / attack, 1) * np.exp(-t / decay) * np.minimum((seconds - t) / 0.076, 1)
    return envelope * (np.sin(phase) + 0.16 * np.sin(phase * 2.01 + 0.18) * np.exp(-t / 0.16))


def pad(note, phase, seconds):
    t = timegrid(seconds)
    freq = frequency(note)
    envelope = np.minimum(t / 0.67, 1) * np.minimum((seconds - t) / 0.78, 1)
    return envelope ** 1.3 * (np.sin(2 * np.pi * freq * t + phase) + 0.18 * np.sin(2 * np.pi * (freq + 0.49) * t - phase))


def score(voice):
    bed = np.zeros_like(voice)
    bar = 2.304
    harmony = [(45, 52, 57, 60, 64), (41, 48, 53, 57, 64), (48, 55, 60, 62, 64), (43, 50, 55, 59, 62)]
    close = TIME["cues"]["close"]
    for index, start in enumerate(np.arange(0, close - 0.5, bar)):
        chord = harmony[index % len(harmony)]
        for track, note in enumerate(chord[1:]):
            place(bed, 0.090 * pad(note, track * 1.21, 3.01), start, [-0.43, 0.38, -0.24, 0.45][track])
        place(bed, 0.30 * pluck(chord[0] - 12, 1.52, 0.48, 0.043), start)
        for offset, tone, pan in [(0.11, 3, -0.33), (0.69, 4, 0.36), (1.25, 2, -0.21), (1.84, 3, 0.21)]:
            if start + offset < close - 0.31:
                place(bed, 0.16 * pluck(chord[tone]), start + offset, pan)
    for index, note in enumerate(harmony[0]):
        place(bed, 0.12 * pad(note, 0.91 * index, 5.76), close, (index - 2) * 0.14)
    for index, note in enumerate([57, 60, 64]):
        place(bed, 0.105 * pluck(note, 2.08, 0.56, 0.027), close + 0.12 * index, (index - 1) * 0.22)

    # Make the bed breathe around the six spoken sections.
    preview = np.max(np.abs(voice), axis=1)
    lowpass = butter(2, 4.5, fs=RATE, output="sos")
    activity = np.clip(13.0 * sosfilt(lowpass, preview), 0, 1)
    bed *= (0.116 - 0.053 * activity)[:, None]
    fade = np.clip((LENGTH - np.arange(LENGTH)) / (1.20 * RATE), 0, 1)
    return bed * fade[:, None]


def effects(sfx_dir):
    track = np.zeros((LENGTH, 2), dtype=np.float32)

    @lru_cache(maxsize=8)
    def clip(name):
        path = sfx_dir / (name + ".mp3")
        wave = read_mono(path, "highpass=f=170,lowpass=f=9300")
        audible = np.flatnonzero(np.abs(wave) > 0.006)
        if len(audible) == 0:
            raise ValueError(f"No audible transient in {name}.")
        return wave[max(0, audible[0] - 260):]

    for cue, name, amplitude, pan, seconds, offset in TIME["effects"]:
        wave = clip(name)[:round(seconds * RATE)].copy()
        wave *= amplitude / max(float(np.max(np.abs(wave))), 1e-6)
        ramp(wave, min(240, len(wave) // 4))
        tail = min(round(0.052 * RATE), len(wave) // 3)
        wave[-tail:] *= np.linspace(1, 0, tail, dtype=np.float32) ** 1.6
        timestamp = TIME["cues"][cue] + offset
        place(track, wave, round(timestamp * TIME["fps"]) / TIME["fps"], pan)
    return track


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sfx-dir", type=Path, required=True, help="The HyperFrames media-use audio/assets/sfx directory.")
    options = parser.parse_args()
    AUDIO.mkdir(parents=True, exist_ok=True)
    voice = narrator()
    music = score(voice)
    hits = effects(options.sfx_dir)
    paths = [
        (AUDIO / "narration-cut.wav", voice),
        (AUDIO / "music.wav", music),
        (AUDIO / "message-effects.wav", hits),
    ]
    for path, samples in paths:
        pcm16(path, samples)
    preview = AUDIO / "mix-before-master.wav"
    pcm16(preview, voice + music + hits)
    gain = -15.5 - float(loudness(preview)["input_i"])
    final = AUDIO / "final-mix.wav"
    try:
        ffmpeg("-v", "error", "-i", preview, "-af",
               f"volume={gain:.3f}dB,alimiter=limit=0.835:attack=5:release=57:level=0:latency=1",
               "-ar", RATE, "-c:a", "pcm_s16le", final)
    finally:
        preview.unlink()
    result = loudness(final)
    if float(result["input_tp"]) > -1.1:
        raise ValueError("The mix exceeds its true-peak target.")
    report = {"integratedLufs": float(result["input_i"]), "truePeakDb": float(result["input_tp"]), "sampleRate": RATE}
    (ROOT / "audio/mix-report.json").write_text(json.dumps(report, indent=2) + "\n")
    print(f'{report["integratedLufs"]:.1f} LUFS · {report["truePeakDb"]:.1f} dBTP')


if __name__ == "__main__":
    main()
