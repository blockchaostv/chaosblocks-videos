"""ChaosBlocks story renderer.

Usage:  python3 engine/render_story.py stories/001-strict-granny.json [--stills]
Turns a story JSON (see stories/FORMAT.md) into videos/<id>.mp4 (1080x1920, 30 fps).
Needs: ffmpeg, pip packages kokoro-onnx soundfile cairocffi numpy, and the Kokoro model
files in engine/models/ (run engine/setup.sh).
"""
import json, math, os, random, subprocess, sys, wave
import numpy as np
import soundfile as sf
import cairocffi as cairo

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import engine
from engine import *

FPS = 30
SR = 44100

# ---------------------------------------------------------------- presets
CAST = {
    "kid":      dict(spec=dict(skin=hexc("#c98d63"), shirt=hexc("#f77f00"), pants=hexc("#264653"), hair="short", hair_col=hexc("#2a1a10")),
                     voice=("af_sky", 1.0, 3), name="YOU", col="#f77f00"),
    "granny":   dict(spec=dict(skin=hexc("#f2d0b5"), shirt=hexc("#7b4f9e"), pants=hexc("#5a3d78"), hair="bun", hair_col=hexc("#d9d9e3"), face="glasses"),
                     voice=("bf_emma", 0.92, -1), name="GRANNY", col="#7b4f9e"),
    "grandpa":  dict(spec=dict(skin=hexc("#e3b58f"), shirt=hexc("#6d4c41"), pants=hexc("#3e2723"), hair="short", hair_col=hexc("#cfcfcf"), face="glasses"),
                     voice=("bm_george", 0.9, -2), name="GRANDPA", col="#6d4c41"),
    "mom":      dict(spec=dict(skin=hexc("#f0c8a8"), shirt=hexc("#e05a7a"), pants=hexc("#3d405b"), hair="long", hair_col=hexc("#6b3a1f")),
                     voice=("af_bella", 1.0, 0), name="MOM", col="#e05a7a"),
    "dad":      dict(spec=dict(skin=hexc("#e8b98f"), shirt=hexc("#2a9d8f"), pants=hexc("#2b2d42"), hair="short", hair_col=hexc("#222222")),
                     voice=("am_adam", 1.0, 0), name="DAD", col="#2a9d8f"),
    "baby":     dict(spec=dict(skin=hexc("#ffd8b8"), shirt=hexc("#ff7eb6"), pants=hexc("#ff7eb6"), hair="curl", hair_col=hexc("#7a4a2a"), head=1.55, scale=0.62, crown=True, shoes=hexc("#ffffff")),
                     voice=("af_nicole", 1.1, 8), name="BABY SISTER", col="#ff2a6d"),
    "sister":   dict(spec=dict(skin=hexc("#f5cfae"), shirt=hexc("#9b5de5"), pants=hexc("#1d3557"), hair="long", hair_col=hexc("#111111"), scale=0.9),
                     voice=("af_nicole", 1.05, 2), name="SISTER", col="#9b5de5"),
    "brother":  dict(spec=dict(skin=hexc("#d9a47a"), shirt=hexc("#00a6fb"), pants=hexc("#22223b"), hair="short", hair_col=hexc("#3b2416"), scale=0.95),
                     voice=("am_puck", 1.05, 2), name="BROTHER", col="#00a6fb"),
    "friend":   dict(spec=dict(skin=hexc("#8d5a3b"), shirt=hexc("#2ec27e"), pants=hexc("#264653"), hair="short", hair_col=hexc("#111111")),
                     voice=("am_puck", 1.05, 1), name="FRIEND", col="#2ec27e"),
    "teacher":  dict(spec=dict(skin=hexc("#f1c9a5"), shirt=hexc("#e9c46a"), pants=hexc("#4a4e69"), hair="bun", hair_col=hexc("#5a3825"), face="glasses"),
                     voice=("bf_isabella", 0.95, 0), name="TEACHER", col="#c9a227"),
    "neighbor": dict(spec=dict(skin=hexc("#e8c39e"), shirt=hexc("#8d99ae"), pants=hexc("#2b2d42"), hair="short", hair_col=hexc("#7f5539")),
                     voice=("bm_lewis", 0.95, -1), name="NEIGHBOR", col="#8d99ae"),
    "stranger": dict(spec=dict(skin=hexc("#bfa38a"), shirt=hexc("#1b1b1b"), pants=hexc("#111111"), hair="short", hair_col=hexc("#0a0a0a"), face="evil"),
                     voice=("am_onyx", 0.85, -3), name="???", col="#ff4d4d"),
    "dog":      None,  # reserved
}
NARRATOR = ("am_michael", 1.08, 0)

SETTINGS = {
    "living_room": dict(floor=("#8b5a2b", "#7a4e24"), wall="#efdcb7", stripes=True, mood="cozy", bg="#3a2a1a", light=1.0),
    "granny_room": dict(floor=("#8b5a2b", "#7a4e24"), wall="#efdcb7", stripes=True, clock=True, portrait=True, mood="creepy", bg="#3a2a1a", light=1.0),
    "bedroom_night": dict(floor=("#2c3e66", "#26365a"), wall="#1d2b52", window=True, lamp=True, mood="night", bg="#0b1530", light=0.8),
    "kids_room": dict(floor=("#7bdff2", "#b2f7ef"), wall="#ffd23f", burst=True, mood="chaos", bg="#ffe14d", light=1.0),
    "kitchen": dict(floor=("#e9ecef", "#ced4da"), wall="#a8dadc", fridge=True, mood="cozy", bg="#457b9d", light=1.0),
    "school": dict(floor=("#b08968", "#9c6644"), wall="#d8e2dc", board=True, clock=True, mood="cozy", bg="#6c757d", light=1.0),
    "basement": dict(floor=("#3a3a3a", "#2f2f2f"), wall="#4a4e4f", bulb=True, mood="creepy", bg="#111111", light=0.6),
    "outside": dict(sky=True, mood="cozy", bg="#5ec8ff", light=1.0),
}

ACTIONS = {"glow", "evil", "scared", "shake", "red", "glitch", "float", "jump", "grow", "dark", "chaos"}

def voice_for(who):
    return NARRATOR if who == "narrator" else CAST[who]["voice"]

# ---------------------------------------------------------------- TTS
_kokoro = None
def tts(text, voice, speed, semi, out, effect=None):
    global _kokoro
    if _kokoro is None:
        from kokoro_onnx import Kokoro
        _kokoro = Kokoro(os.path.join(HERE, "models", "kokoro-v1.0.onnx"), os.path.join(HERE, "models", "voices-v1.0.bin"))
    samples, sr = _kokoro.create(text, voice=voice, speed=speed, lang="en-us" if voice[0] == "a" else "en-gb")
    raw = out + ".raw.wav"; sf.write(raw, samples, sr)
    if semi:
        r = 2 ** (semi / 12); af = f"asetrate={sr}*{r:.5f},aresample={SR},atempo={1/r:.5f}"
    else:
        af = f"aresample={SR}"
    if effect == "creepy":
        af += ",aecho=0.8:0.7:60|120:0.35|0.25"
    af += ",silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", raw, "-af", af, "-ac", "1", out], check=True)
    os.remove(raw)
    d, _ = sf.read(out)
    return len(d) / SR

# ---------------------------------------------------------------- timeline
def build(story, work):
    """Generate voices, return list of scene dicts with absolute timing."""
    os.makedirs(work, exist_ok=True)
    scenes = []
    n = 0
    # intro: title card + hook
    hook = story.get("hook")
    intro = dict(kind="title", lines=[], dur=3.2)
    if hook:
        f = os.path.join(work, f"v{n:03d}.wav"); n += 1
        d = tts(hook, *NARRATOR, f)
        intro["lines"].append(dict(who="narrator", text=hook, wav=f, start=0.15, dur=d, actions=[]))
        intro["dur"] = 0.15 + d + 0.5
    scenes.append(intro)
    for sc in story["scenes"]:
        cast = sc.get("cast", [])
        t = 0.6
        lines = []
        for ln in sc["lines"]:
            who = ln["who"]
            v = voice_for(who)
            acts = [a for a in ln.get("actions", []) if a in ACTIONS]
            speed = v[1] * ln.get("speed", 1.0)
            semi = v[2] + (-4 if "evil" in acts or "glow" in acts and who != "baby" else 0)
            f = os.path.join(work, f"v{n:03d}.wav"); n += 1
            d = tts(ln["text"], v[0], speed, semi, f, effect="creepy" if ("evil" in acts or "glitch" in acts) else None)
            t += ln.get("pause", 0.0)
            lines.append(dict(who=who, text=ln["text"], wav=f, start=t, dur=d, actions=acts, stamp=ln.get("stamp")))
            t += d + 0.3
        scenes.append(dict(kind="scene", setting=sc.get("setting", "living_room"), cast=cast, lines=lines, dur=t + 0.6,
                           caption=sc.get("caption"), ui=sc.get("ui")))
    outro_text = story.get("outro", "What should happen next? Tell us in the comments, and subscribe for more!")
    f = os.path.join(work, f"v{n:03d}.wav")
    d = tts(outro_text, *NARRATOR, f)
    scenes.append(dict(kind="outro", lines=[dict(who="narrator", text=outro_text, wav=f, start=0.5, dur=d, actions=[])], dur=0.5 + d + 1.2))
    # envelopes
    for sc in scenes:
        for ln in sc["lines"]:
            dd, sr = sf.read(ln["wav"]); hop = sr // FPS; k = len(dd) // hop
            rms = np.array([np.sqrt(np.mean(dd[i * hop:(i + 1) * hop] ** 2)) for i in range(k)]) if k else np.zeros(1)
            ln["env"] = np.clip(rms / (np.percentile(rms, 90) + 1e-6), 0, 1.2)
    return scenes

def mouth_of(ln, t):
    i = int((t - ln["start"]) * FPS); e = ln["env"]
    return float(e[i]) if 0 <= i < len(e) else 0.0

def active(ln, t, hold=0.35):
    return ln["start"] - 0.15 <= t <= ln["start"] + ln["dur"] + hold

def state(ln, t, hold=0.35):
    if not active(ln, t, hold): return None
    a = clamp((t - (ln["start"] - 0.15)) / 0.25) * clamp((ln["start"] + ln["dur"] + hold - t) / 0.2)
    return a, clamp((t - ln["start"]) / (ln["dur"] * 0.9))

def blink(t, seed): return ((t + seed) % 3.1) < 0.12

# ---------------------------------------------------------------- environment
def make_room(st, t, flags):
    B = []
    if st.get("sky"):
        for i in range(-12, 12):
            for j in range(-6, 14):
                B.append(Box((i + 0.5, -0.25, j + 0.5), (1, 0.5, 1), hexc("#5cb85c") if (i + j) % 2 else hexc("#4fa64f")))
        # house in background
        B.append(Box((-1, 3.5, -9), (10, 7, 4), hexc("#f4e1c1")))
        for k in range(4):
            B.append(Box((-1, 7.25 + k * 0.5, -9), (10.6 - k * 2.4, 0.5, 4.6 - k * 0.9), hexc("#c0392b")))
        for x in (-6.5, 6.0):
            B.append(Box((x, 1.5, -5), (0.8, 3, 0.8), hexc("#6d4c41"))); B.append(Box((x, 4.0, -5), (3, 2.6, 3), hexc("#2e7d32")))
        return B
    fa, fb = hexc(st["floor"][0]), hexc(st["floor"][1])
    for i in range(-9, 9):
        for j in range(-4, 14):
            B.append(Box((i + 0.5, -0.15, j + 0.5), (1, 0.3, 1), fa if (i + j) % 2 == 0 else fb))
    red = flags["red"]
    def wall(c2):
        base = hexc(st["wall"]); rc = hexc("#6b0f1a")
        bg = [base[i] * (1 - red) + rc[i] * red for i in range(3)]
        c2.set_source_rgb(*bg); c2.paint()
        if st.get("stripes"):
            stc = [x * 0.86 for x in bg]
            for i in range(32):
                x0 = i / 32
                c2.new_path(); c2.move_to(x0, 0)
                for y in np.linspace(0, 1, 24): c2.line_to(x0 + math.sin(y * 9 + t * 6 + i) * 0.012 * red, y)
                for y in np.linspace(1, 0, 24): c2.line_to(x0 + 0.0156 + math.sin(y * 9 + t * 6 + i) * 0.012 * red, y)
                c2.close_path(); c2.set_source_rgb(*stc); c2.fill()
        if st.get("burst"):
            c2.save(); c2.translate(0.5, 0.55); c2.rotate(t * 0.8)
            for i in range(16):
                c2.new_path(); c2.move_to(0, 0); c2.arc(0, 0, 2, i * math.pi / 8, i * math.pi / 8 + math.pi / 16); c2.close_path()
                c2.set_source_rgba(*hexc("#ffb800")); c2.fill()
            c2.restore()
        if st.get("window"):
            c2.save(); c2.translate(0, 0.3); c2.scale(1, 0.78)
            c2.rectangle(0.36, 0.22, 0.28, 0.3); c2.set_source_rgba(*hexc("#06102a")); c2.fill()
            rr = random.Random(5)
            for i in range(20):
                c2.set_source_rgba(1, 1, 1, 0.4 + 0.4 * math.sin(t * 3 + i)); c2.rectangle(0.36 + rr.random() * 0.28, 0.22 + rr.random() * 0.3, 0.004, 0.003); c2.fill()
            c2.set_source_rgba(*hexc("#f4f1d0")); c2.new_path(); c2.arc(0.56, 0.3, 0.035, 0, 2 * math.pi); c2.fill()
            c2.set_source_rgba(*hexc("#06102a")); c2.new_path(); c2.arc(0.575, 0.292, 0.032, 0, 2 * math.pi); c2.fill()
            c2.set_source_rgba(*hexc("#3a4a75"))
            for (x, y, w, h) in ((0.355, 0.215, 0.29, 0.012), (0.355, 0.515, 0.29, 0.012), (0.355, 0.215, 0.008, 0.31), (0.637, 0.215, 0.008, 0.31), (0.497, 0.215, 0.006, 0.31), (0.355, 0.365, 0.29, 0.006)):
                c2.rectangle(x, y, w, h); c2.fill()
            c2.restore()
        if st.get("board"):
            c2.rectangle(0.25, 0.45, 0.5, 0.2); c2.set_source_rgba(*hexc("#2d6a4f")); c2.fill()
            c2.set_source_rgba(1, 1, 1, 0.8); c2.set_line_width(0.003)
            for k in range(3):
                c2.new_path(); c2.move_to(0.3, 0.5 + k * 0.04); c2.line_to(0.3 + 0.1 * (k + 2), 0.5 + k * 0.04); c2.stroke()
        c2.rectangle(0, 0.9, 1, 0.1); c2.set_source_rgba(*[x * 0.6 for x in bg], 1); c2.fill()
    B.append(Box((0, 10, -4.2), (18, 20, 0.4), hexc(st["wall"]), decal={"front": wall}))
    spin = t * (0.4 + 22 * red)
    if st.get("clock"):
        def clock(c2):
            c2.set_source_rgba(*hexc("#fff8e7")); c2.new_path(); c2.arc(0.5, 0.5, 0.42, 0, 2 * math.pi); c2.fill()
            c2.set_line_width(0.06); c2.set_line_cap(1); c2.set_source_rgba(0.1, 0.1, 0.1, 1)
            c2.new_path(); c2.move_to(0.5, 0.5); c2.line_to(0.5 + 0.25 * math.sin(spin), 0.5 - 0.25 * math.cos(spin)); c2.stroke()
            c2.set_line_width(0.035); c2.new_path(); c2.move_to(0.5, 0.5); c2.line_to(0.5 + 0.35 * math.sin(spin * 12), 0.5 - 0.35 * math.cos(spin * 12)); c2.stroke()
        B.append(Box((-3.2, 8.2, -3.9), (2.0, 2.0, 0.3), hexc("#4a2f1a"), decal={"front": clock}))
    if st.get("portrait"):
        def portrait(c2):
            c2.set_source_rgba(*hexc("#3d4a3a")); c2.paint()
            c2.set_source_rgba(*hexc("#d9b99b")); c2.rectangle(0.3, 0.25, 0.4, 0.38); c2.fill()
            c2.set_source_rgba(1, 0.2, 0.2, 1) if red else c2.set_source_rgba(0.1, 0.1, 0.1, 1)
            for ex in (0.42, 0.58):
                c2.new_path(); c2.arc(ex + math.sin(t * 2) * 0.03, 0.42, 0.035, 0, 2 * math.pi); c2.fill()
        B.append(Box((3.3, 8.2, -3.9), (1.9, 2.4, 0.3), hexc("#a0702a"), decal={"front": portrait}))
    if st.get("lamp"):
        B += [Box((-4.3, 1.5, -2.5), (0.3, 3.0, 0.3), hexc("#444444")), Box((-4.3, 3.3, -2.5), (1.4, 1.0, 1.4), hexc("#ffe8a3"), emissive=True)]
    if st.get("fridge"):
        B += [Box((4.2, 2.6, -3.0), (2.2, 5.2, 1.6), hexc("#f8f9fa")), Box((-3.8, 1.2, -3.0), (3.4, 2.4, 1.6), hexc("#6c757d")),
              Box((-3.8, 2.5, -3.0), (3.5, 0.2, 1.7), hexc("#adb5bd"))]
    if st.get("bulb"):
        B += [Box((0, 9.5, 0), (0.05, 3, 0.05), hexc("#222222")), Box((0, 7.9, 0), (0.6, 0.7, 0.6), hexc("#fff3b0"), emissive=True),
              Box((4.2, 1.0, -2.8), (2, 2, 2), hexc("#8d6e63")), Box((4.0, 2.6, -2.8), (1.4, 1.2, 1.4), hexc("#795548"))]
    return B

# ---------------------------------------------------------------- music
def _tt(d): return np.arange(int(d * SR)) / SR
def _env(d, a=0.005, dec=0.3):
    t = _tt(d); return np.minimum(1, t / a) * np.exp(-t / dec)
def _note(f, d, dec=0.3, kind="sine", a=0.005):
    t = _tt(d)
    if kind == "sine": s = np.sin(2 * np.pi * f * t)
    elif kind == "bell": s = np.sin(2 * np.pi * f * t) + 0.4 * np.sin(2 * np.pi * f * 2.76 * t) + 0.2 * np.sin(2 * np.pi * f * 5.4 * t)
    elif kind == "square": s = np.sign(np.sin(2 * np.pi * f * t)) * 0.6
    else: s = 2 * ((f * t) % 1) - 1
    return s * _env(d, a, dec)
def _kick(d=0.35):
    t = _tt(d); f = 50 + 120 * np.exp(-t / 0.04); return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.12)
_rng = np.random.default_rng(7)
def _noise(d, dec=0.1):
    return _rng.standard_normal(int(d * SR)) * _env(d, 0.002, dec)
def _midi(m): return 440 * 2 ** ((m - 69) / 12)

def music_bed(mood, d, hits):
    out = np.zeros(int(d * SR))
    def add(sig, t0, g):
        i = int(t0 * SR); sig = sig[: max(0, len(out) - i)]; out[i:i + len(sig)] += sig * g
    if mood == "creepy":
        arp = [69, 72, 76, 81, 76, 72, 71, 74, 77, 83, 77, 74]
        for k in range(int(d / 0.26)): add(_note(_midi(arp[k % 12] + 12), 0.9, 0.35, "bell"), k * 0.26, 0.08)
        t = _tt(d); add((np.sin(2 * np.pi * 55 * t) * 0.5 + np.sin(2 * np.pi * 57.5 * t) * 0.3) * np.minimum(1, t / 1), 0, 0.08)
    elif mood == "night":
        t = _tt(d); add((np.sin(2 * np.pi * 49 * t) + 0.5 * np.sin(2 * np.pi * 73.5 * t + np.sin(t * 0.7) * 2)) * np.minimum(1, t / 0.4), 0, 0.11)
        hb = 0.0
        while hb < d - 0.3: add(_kick(0.25), hb, 0.35); add(_kick(0.25), hb + 0.2, 0.25); hb += 0.85
    elif mood == "chaos":
        beat = 60 / 140; bass = [43, 43, 50, 43, 46, 46, 48, 50]; k = 0
        while k * beat / 2 < d - 0.2:
            tb = k * beat / 2
            if k % 2 == 0: add(_kick(0.3), tb, 0.6)
            if k % 4 == 2: add(_noise(0.18, 0.06), tb, 0.25)
            add(_note(_midi(bass[k % 8]), beat / 2, 0.12, "square"), tb, 0.1); k += 1
    else:  # cozy
        beat = 60 / 100; chords = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]]; k = 0
        while k * beat < d - 0.2:
            ch = chords[(k // 4) % 4]
            add(_note(_midi(ch[k % 3] + 12), beat * 1.5, 0.4, "bell"), k * beat, 0.06)
            if k % 2 == 0: add(_note(_midi(ch[0] - 12), beat * 2, 0.5, "sine"), k * beat, 0.12)
            k += 1
    for t0 in hits:
        add(_kick(1.0), t0, 0.8); add(_noise(0.8, 0.35), t0, 0.25)
    fade = np.minimum(1, np.minimum(_tt(d) / 0.3, (d - _tt(d)) / 0.3)); return out * fade

# ---------------------------------------------------------------- drawing
def positions(n):
    return {1: [(0.0, 0.8, 0.0)], 2: [(-2.3, 1.0, 0.4), (2.3, 0.6, -0.4)], 3: [(-3.1, 1.2, 0.5), (0.0, 0.3, 0.0), (3.1, 1.0, -0.5)],
            4: [(-3.6, 1.4, 0.5), (-1.2, 0.4, 0.15), (1.2, 0.4, -0.15), (3.6, 1.2, -0.5)]}[min(max(n, 1), 4)]

def flags_at(sc, t):
    f = dict(red=0.0, shake=0.0, dark=0.0, chaos=0.0)
    for ln in sc["lines"]:
        if t < ln["start"] - 0.1: continue
        k = clamp((t - ln["start"] + 0.1) / 0.4)
        for a in ("red", "dark", "chaos"):
            if a in ln["actions"]: f[a] = max(f[a], k)   # persistent from that line on
        if "shake" in ln["actions"] and active(ln, t, 0.2): f["shake"] = max(f["shake"], clamp(1 - (t - ln["start"]) / 1.5))
    return f

def draw_scene(c, sc, t, story):
    st = SETTINGS.get(sc["setting"], SETTINGS["living_room"])
    fl = flags_at(sc, t)
    sh = fl["shake"] * 18 + fl["chaos"] * 8
    rr = random.Random(int(t * 30))
    c.set_source_rgb(*hexc(st["bg"])[:3]); c.paint()
    if st.get("sky"):
        g = cairo.LinearGradient(0, 0, 0, H); g.add_color_stop_rgb(0, *hexc("#5ec8ff")[:3]); g.add_color_stop_rgb(1, *hexc("#b8ecff")[:3]); c.set_source(g); c.paint()
    push = ease_out(t / sc["dur"])
    cam = Camera((0.4, 5.2, 25 - 3.0 * push), (0, 4.3, 0), fov=44, shake=(rr.uniform(-sh, sh), rr.uniform(-sh, sh)))
    env = make_room(st, t, fl)
    light = st["light"] * (1 - 0.35 * fl["red"]) * (1 - 0.4 * fl["dark"])
    render(c, cam, env, light_mul=light, outline=False)
    cast = sc["cast"]; pos = positions(len(cast))
    boxes = []; heads = {}; ghosts = []
    for idx, who in enumerate(cast):
        if who not in CAST or CAST[who] is None: continue
        x, z, yaw = pos[idx]
        spec = dict(CAST[who]["spec"])
        pose = dict(blink=blink(t, idx * 1.3))
        talking = [ln for ln in sc["lines"] if ln["who"] == who and active(ln, t, 0)]
        mouth = max([mouth_of(ln, t) for ln in sc["lines"] if ln["who"] == who] + [0])
        pose["mouth"] = mouth
        # persistent per-character actions (from their latest line that started)
        mine = [ln for ln in sc["lines"] if ln["who"] == who and t >= ln["start"] - 0.1]
        acts = set(mine[-1]["actions"]) if mine else set()
        others_scary = any(("evil" in ln["actions"] or "glow" in ln["actions"] or "chaos" in ln["actions"]) and t >= ln["start"]
                           for ln in sc["lines"] if ln["who"] != who)
        y = 0.0; scale_mul = 1.0
        if "glow" in acts: pose["glow"] = 1.0
        if "evil" in acts: spec["face"] = "evil"; pose["glow"] = max(pose.get("glow", 0), 0.6)
        if "grow" in acts: scale_mul = 1.35
        if "float" in acts or (who == "baby" and fl["chaos"]): y = 1.2 + math.sin(t * 3 + idx) * 0.35
        if "jump" in acts and talking: y = abs(math.sin(t * 10)) * 0.6
        if talking and not ("float" in acts):
            pose["armR"] = -0.5 - 0.3 * math.sin(t * 4)
        if ("scared" in acts) or (others_scary and "evil" not in acts and "glow" not in acts):
            spec["face"] = "worried"; pose.update(armL=-2.6, armR=-2.6, armLz=0.4, armRz=0.4)
            y = max(y, 0.2 * abs(math.sin(t * 14)))
        if who == "baby" and (fl["chaos"] or "float" in acts):
            w = math.sin(t * 9) * 0.3; pose.update(armL=-2.8 + w, armR=-2.8 - w, armLz=0.35, armRz=0.35)
        pose["y"] = y
        spec["scale"] = spec.get("scale", 1.0) * scale_mul
        p = (x, 0, z)
        glitching = "glitch" in acts and (math.sin(t * 9) > 0.3 or talking)
        if glitching: p = (x + rr.uniform(-0.25, 0.25), 0, z); ghosts.append((p, yaw, spec, pose))
        boxes += avatar(p, yaw, spec, pose)
        heads[who] = cam.proj(head_top(p, spec, pose))[0][0]
    # chaos: flying furniture
    if fl["chaos"] > 0:
        for i in range(5):
            ang = t * 1.3 + i * 2 * math.pi / 5
            pp = np.array([math.cos(ang) * 5.0, 6.0 + math.sin(ang * 2 + i) * 1.4, math.sin(ang) * 3.0])
            R = Ry(t * 2 + i) @ Rx(t * 1.6 + i)
            if i == 0:
                o = [Box((0, 0, 0), (3.0, 0.8, 1.3), hexc("#5b6cff")), Box((0, 0.7, -0.5), (3.0, 1.0, 0.35), hexc("#4352d9"))]
            else:
                o = [Box((0, 0, 0), (1.1, 1.1, 1.1), [hexc("#ff4d6d"), hexc("#ffa600"), hexc("#2ec27e"), hexc("#9b5de5")][i - 1])]
            xform(o, R, s=fl["chaos"]); xform(o, t=pp); boxes += o
    for (p, yaw, spec, pose) in ghosts:
        c.save(); c.translate(18, 0); render(c, cam, avatar(p, yaw, spec, pose), tint=hexc("#ff2f6d"), alpha=0.4); c.restore()
        c.save(); c.translate(-18, 0); render(c, cam, avatar(p, yaw, spec, pose), tint=hexc("#2fd5ff"), alpha=0.4); c.restore()
    render(c, cam, boxes, light_mul=max(0.5, light))
    if fl["red"]:
        c.set_source_rgba(0.6, 0, 0, 0.22 * fl["red"]); c.paint()
    if fl["dark"]:
        c.set_source_rgba(0, 0, 0.05, 0.35 * fl["dark"]); c.paint()
    # stamps
    for ln in sc["lines"]:
        if ln.get("stamp") and ln["start"] <= t <= ln["start"] + 2.4:
            k = ease_back((t - ln["start"]) / 0.35); a = clamp((ln["start"] + 2.4 - t) / 0.3)
            c.save(); c.translate(W / 2, 1450); c.rotate(-0.08); c.scale(k, k)
            w = text_w(c, ln["stamp"], 88) + 80
            rrect(c, -w / 2, -85, w, 170, 24); c.set_source_rgba(*hexc("#ff1e3c", 0.95 * a)); c.fill()
            text(c, ln["stamp"], 0, 0, 88, (1, 1, 1, 1), alpha=a); c.restore()
    # ui badge
    if sc.get("ui"):
        s = sc["ui"]; w = text_w(c, s, 34) + 60
        rrect(c, 40, 330, w, 76, 20); c.set_source_rgba(0, 0, 0, 0.6); c.fill()
        text(c, s, 40 + w / 2, 368, 34, hexc("#ffd166"))
    # bubbles
    for ln in sc["lines"]:
        stt = state(ln, t)
        if not stt: continue
        if ln["who"] == "narrator":
            narrator_bar(c, ln["text"], stt[1], stt[0], y=1740)
            continue
        sx, sy = heads.get(ln["who"], (W / 2, 900))
        sy = max(sy, 640)
        creepy = "evil" in ln["actions"] or "glitch" in ln["actions"]
        name = CAST[ln["who"]]["name"] + ("?" if "glitch" in ln["actions"] else "")
        bubble(c, sx, sy, ln["text"], stt[1], stt[0], size=42, maxw=560, name=name,
               bg=hexc("#14000a") if creepy else (1, 1, 1, 1), fg=hexc("#ff4d4d") if creepy else (0.1, 0.1, 0.15, 1),
               name_col=hexc("#ff4d4d") if creepy else hexc(CAST[ln["who"]]["col"]))
    header(c, t, story.get("series", "CHAOSBLOCKS").upper(), (sc.get("caption") or story["title"]).upper()[:26],
           hexc("#1b1033", 0.92), hexc("#ffd166"))
    vignette(c, 0.4 + 0.3 * fl["red"]); fade(c, t, sc["dur"], 0.15, 0.15)

def draw_title(c, sc, t, story):
    g = cairo.LinearGradient(0, 0, 0, H); g.add_color_stop_rgb(0, *hexc("#2b1055")[:3]); g.add_color_stop_rgb(1, *hexc("#7597de")[:3])
    c.set_source(g); c.paint()
    c.save(); c.translate(W / 2, H * 0.55); c.rotate(t * 0.2)
    for i in range(24):
        c.new_path(); c.move_to(0, 0); c.arc(0, 0, 2500, i * math.pi / 12, i * math.pi / 12 + math.pi / 24); c.close_path(); c.set_source_rgba(1, 1, 1, 0.06); c.fill()
    c.restore()
    cam = Camera((0, 4.2, 30), (0, 3.4, 0), fov=38)
    cast = (story["scenes"][0].get("cast") or ["kid"])[:3]
    pos = positions(len(cast)); B = []
    for idx, who in enumerate(cast):
        if who not in CAST or CAST[who] is None: continue
        x, z, yaw = pos[idx]
        hop = abs(math.sin(t * 5 + idx)) * 0.35
        B += avatar((x, 0, z), yaw, CAST[who]["spec"], dict(y=hop, blink=blink(t, idx), armR=-0.6 * math.sin(t * 4 + idx)))
    ground = [Box((i + 0.5, -0.25, j + 0.5), (1, 0.5, 1), hexc("#5cb85c") if (i + j) % 2 else hexc("#4fa64f")) for i in range(-14, 14) for j in range(-3, 22)]
    render(c, cam, ground, outline=False); render(c, cam, B)
    k = ease_back((t - 0.2) / 0.5)
    words = story["title"].upper().split()
    lines = []; cur = ""
    for w in words:
        if text_w(c, (cur + " " + w).strip(), 120) > 960 and cur: lines.append(cur); cur = w
        else: cur = (cur + " " + w).strip()
    lines.append(cur)
    for i, l in enumerate(lines[:3]):
        col = (1, 1, 1, 1) if i % 2 == 0 else hexc("#ffd166")
        text(c, l, W / 2, 380 + i * 140, 120, col, scale=k, stroke=hexc("#1b1033"), sw=18)
    for ln in sc["lines"]:
        stt = state(ln, t, hold=0.6)
        if stt: narrator_bar(c, ln["text"], stt[1], stt[0], y=1700)
    fade(c, t, sc["dur"], 0.2, 0.15)

def draw_outro(c, sc, t, story):
    g = cairo.LinearGradient(0, 0, 0, H); g.add_color_stop_rgb(0, *hexc("#1b1033")[:3]); g.add_color_stop_rgb(1, *hexc("#3a1c4f")[:3])
    c.set_source(g); c.paint()
    k = ease_back(t / 0.5)
    text(c, "WHAT HAPPENS", W / 2, 420, 110, (1, 1, 1, 1), scale=k)
    text(c, "NEXT?", W / 2, 560, 150, hexc("#ffd166"), scale=k, stroke=hexc("#ff3b6b"), sw=14)
    cam = Camera((0, 3.5, 26), (0, 2.6, 0), fov=40)
    who = (story["scenes"][-1].get("cast") or ["kid"])[0]
    if who in CAST and CAST[who]:
        render(c, cam, avatar((0, -0.5, 0), math.sin(t * 2) * 0.4, CAST[who]["spec"], dict(armR=-2.6, mouth=0.4, blink=blink(t, 0))))
    kk = ease_back((t - 0.6) / 0.4)
    c.save(); c.translate(W / 2, 1450); c.scale(kk, kk)
    rrect(c, -330, -70, 660, 140, 70); c.set_source_rgba(*hexc("#ff0033")); c.fill()
    text(c, "SUBSCRIBE", 0, 0, 70, (1, 1, 1, 1)); c.restore()
    for ln in sc["lines"]:
        stt = state(ln, t, hold=1.0)
        if stt: narrator_bar(c, ln["text"], stt[1], stt[0], y=1720, size=46)
    fade(c, t, sc["dur"], 0.15, 0.4)

DRAW = {"title": draw_title, "scene": draw_scene, "outro": draw_outro}

# ---------------------------------------------------------------- output
def render_video(scenes, story, out_mp4, work):
    parts = []
    for i, sc in enumerate(scenes):
        part = os.path.join(work, f"part{i:02d}.mp4"); tmp = part + ".tmp.mp4"
        p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgra", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                              "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", tmp], stdin=subprocess.PIPE)
        surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H); c = cairo.Context(surf)
        for f in range(int(round(sc["dur"] * FPS))):
            c.save(); c.set_operator(cairo.OPERATOR_SOURCE); c.set_source_rgb(0, 0, 0); c.paint(); c.restore()
            c.save(); DRAW[sc["kind"]](c, sc, f / FPS, story); c.restore(); surf.flush()
            p.stdin.write(bytes(surf.get_data()))
        p.stdin.close()
        if p.wait() != 0: sys.exit("ffmpeg failed on scene %d" % i)
        os.replace(tmp, part); parts.append(part)
        print(f"  scene {i + 1}/{len(scenes)} done", flush=True)
    # audio
    total = sum(sc["dur"] for sc in scenes); N = int(total * SR) + SR
    voice = np.zeros(N); music = np.zeros(N); vmask = np.zeros(N)
    t0 = 0.0
    for sc in scenes:
        mood = SETTINGS.get(sc.get("setting", ""), {}).get("mood", "cozy") if sc["kind"] == "scene" else ("cozy" if sc["kind"] == "outro" else "chaos")
        hits = [ln["start"] for ln in sc["lines"] if ln.get("stamp") or "red" in ln["actions"] or "shake" in ln["actions"]]
        bed = music_bed(mood, sc["dur"], hits); i0 = int(t0 * SR); music[i0:i0 + len(bed)] += bed[: N - i0]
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
    lst = os.path.join(work, "list.txt")
    open(lst, "w").write("".join(f"file '{p}'\n" for p in parts))
    vid = os.path.join(work, "video.mp4")
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", vid], check=True)
    tmp = out_mp4 + ".tmp.mp4"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", vid, "-i", wav, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac",
                    "-b:a", "160k", "-ac", "2", "-shortest", "-movflags", "+faststart", tmp], check=True)
    os.replace(tmp, out_mp4)
    return total

def stills(scenes, story, work):
    outs = []
    for i, sc in enumerate(scenes):
        for ln in sc["lines"][-2:] or [dict(start=1.0, dur=0.5)]:
            t = min(ln["start"] + ln["dur"] * 0.8, sc["dur"] - 0.2)
            surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H); c = cairo.Context(surf)
            DRAW[sc["kind"]](c, sc, t, story); p = os.path.join(work, f"still_{i:02d}_{t:05.2f}.png"); surf.write_to_png(p); outs.append(p)
    return outs

if __name__ == "__main__":
    path = sys.argv[1]
    story = json.load(open(path))
    sid = story["id"]
    work = os.path.join(ROOT, ".work", sid)
    scenes = build(story, work)
    if "--stills" in sys.argv:
        print("\n".join(stills(scenes, story, work)))
        sys.exit(0)
    os.makedirs(os.path.join(ROOT, "videos"), exist_ok=True)
    out = os.path.join(ROOT, "videos", f"{sid}.mp4")
    total = render_video(scenes, story, out, work)
    print(f"OK {out} {total:.1f}s {os.path.getsize(out) / 1e6:.1f}MB")
