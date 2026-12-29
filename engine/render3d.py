"""blockChaos 3D story renderer (three.js in headless Chromium).

Usage:  python3 engine/render3d.py stories/NNN-slug.json [--stills] [--out file.mp4]
Same story JSON as render_story.py (see stories/FORMAT.md) -> videos/<id>.mp4 (1080x1920, 30 fps).
Voices and music come from render_story.py; the picture comes from engine/three/ (world.js).
Needs engine/setup.sh (which also runs `npm install` in engine/three).
"""
import json, os, subprocess, sys, wave
import numpy as np
import soundfile as sf

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import render_story as R

THREE_DIR = os.path.join(HERE, "three")


def timeline(story, scenes):
    out = []
    for sc in scenes:
        out.append(dict(kind=sc["kind"], setting=sc.get("setting"), cast=sc.get("cast", []), caption=sc.get("caption"), ui=sc.get("ui"),
                        dur=sc["dur"], lines=[dict(who=l["who"], text=l["text"], start=l["start"], dur=l["dur"], actions=l.get("actions", []),
                                                   stamp=l.get("stamp"), env=[round(float(v), 3) for v in l["env"]]) for l in sc["lines"]]))
    return dict(title=story["title"], series=story.get("series", "blockChaos"), scenes=out)


def mix_audio(scenes, work):
    SR = R.SR
    total = sum(sc["dur"] for sc in scenes); N = int(total * SR) + SR
    voice = np.zeros(N); music = np.zeros(N); vmask = np.zeros(N); t0 = 0.0
    for sc in scenes:
        mood = R.SETTINGS.get(sc.get("setting", ""), {}).get("mood", "cozy") if sc["kind"] == "scene" else ("cozy" if sc["kind"] == "outro" else "chaos")
        hits = [ln["start"] for ln in sc["lines"] if ln.get("stamp") or "red" in ln["actions"] or "shake" in ln["actions"]]
        bed = R.music_bed(mood, sc["dur"], hits); i0 = int(t0 * SR); music[i0:i0 + len(bed)] += bed[: N - i0]
        for ln in sc["lines"]:
            d, _ = sf.read(ln["wav"], dtype="float64"); d = d / (np.abs(d).max() + 1e-6) * 0.9
            i = int((t0 + ln["start"]) * SR); voice[i:i + len(d)] += d[: N - i]; vmask[i:i + len(d)] = 1
        t0 += sc["dur"]
    k = int(0.15 * SR); sm = np.convolve(vmask, np.ones(k) / k, mode="same")
    mix = voice + music * (1 - 0.6 * np.clip(sm * 1.5, 0, 1)) * 0.9
    mix = np.tanh(mix * 1.3) / np.tanh(1.3); mix /= max(1e-6, np.abs(mix).max()); mix *= 0.9
    wav = os.path.join(work, "mix.wav")
    with wave.open(wav, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype(np.int16).tobytes())
    return wav, total


def node(*args):
    subprocess.run(["node", os.path.join(THREE_DIR, "render.mjs"), *args], check=True, cwd=THREE_DIR)


if __name__ == "__main__":
    story = json.load(open(sys.argv[1]))
    sid = story["id"]; work = os.path.join(ROOT, ".work", sid); os.makedirs(work, exist_ok=True)
    scenes = R.build(story, work)
    tlp = os.path.join(work, "timeline.json"); json.dump(timeline(story, scenes), open(tlp, "w"))
    if "--stills" in sys.argv:
        specs = []
        for i, sc in enumerate(scenes):
            for ln in sc["lines"][-3:] or [dict(start=1.0, dur=0.5)]:
                t = min(ln["start"] + ln["dur"] * 0.6, sc["dur"] - 0.2); specs.append(f"{i}:{t:.2f}")
        node(tlp, "stills", work, *specs)
        sys.exit(0)
    silent = os.path.join(work, "video3d.mp4")
    node(tlp, "video", silent)
    wav, total = mix_audio(scenes, work)
    out = sys.argv[sys.argv.index("--out") + 1] if "--out" in sys.argv else os.path.join(ROOT, "videos", f"{sid}.mp4"); tmp = out + ".tmp.mp4"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", silent, "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac",
                    "-b:a", "160k", "-ac", "2", "-shortest", "-movflags", "+faststart", tmp], check=True)
    os.replace(tmp, out)
    print(f"OK {out} {total:.1f}s {os.path.getsize(out) / 1e6:.1f}MB")
