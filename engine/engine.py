import math
import numpy as np
import cairocffi as cairo

_orig_scale = cairo.Context.scale
def _safe_scale(self, sx, sy=None):
    if sy is None: sy = sx
    sx = sx if abs(sx) > 1e-3 else 1e-3; sy = sy if abs(sy) > 1e-3 else 1e-3
    return _orig_scale(self, sx, sy)
cairo.Context.scale = _safe_scale

W, H = 1080, 1920

def hexc(h, a=1.0):
    h = h.lstrip('#'); return (int(h[0:2], 16) / 255, int(h[2:4], 16) / 255, int(h[4:6], 16) / 255, a)

def Rx(a):
    c, s = math.cos(a), math.sin(a); return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
def Ry(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])
def Rz(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])

_SIGNS = np.array([[(1 if i & 1 else -1), (1 if i & 2 else -1), (1 if i & 4 else -1)] for i in range(8)], float)
FACES = {"front": (6, 7, 5, 4), "back": (3, 2, 0, 1), "right": (7, 3, 1, 5),
         "left": (2, 6, 4, 0), "top": (2, 3, 7, 6), "bottom": (4, 5, 1, 0)}

class Box:
    __slots__ = ("P", "col", "decal", "tag", "emissive")
    def __init__(self, center, size, col, decal=None, tag=None, emissive=False):
        self.P = np.asarray(center, float) + _SIGNS * (np.asarray(size, float) / 2)
        self.col = col; self.decal = decal or {}; self.tag = tag; self.emissive = emissive
    def apply(self, R=None, pivot=(0, 0, 0), t=(0, 0, 0), s=1.0):
        pv = np.asarray(pivot, float); P = self.P - pv
        if R is not None: P = P @ R.T
        self.P = P * s + pv + np.asarray(t, float); return self

def xform(boxes, R=None, pivot=(0, 0, 0), t=(0, 0, 0), s=1.0):
    for b in boxes: b.apply(R, pivot, t, s)
    return boxes

class Camera:
    def __init__(self, eye, target, fov=50, shake=(0, 0)):
        self.eye = np.asarray(eye, float); tg = np.asarray(target, float)
        f = tg - self.eye; f /= np.linalg.norm(f)
        r = np.cross(f, [0, 1, 0]); r /= np.linalg.norm(r); u = np.cross(r, f)
        self.f, self.r, self.u = f, r, u
        self.focal = (H / 2) / math.tan(math.radians(fov) / 2); self.shake = shake
    def proj(self, P):
        d = np.atleast_2d(P) - self.eye
        z = d @ self.f; x = d @ self.r; y = d @ self.u
        z = np.maximum(z, 0.05)
        return np.stack([W / 2 + self.focal * x / z + self.shake[0], H / 2 - self.focal * y / z + self.shake[1]], 1), z

LIGHT = np.array([-0.45, 0.8, 0.55]); LIGHT /= np.linalg.norm(LIGHT)

def render(c, cam, boxes, light_mul=1.0, tint=None, alpha=1.0, outline=True):
    faces = []
    for b in boxes:
        S, Z = cam.proj(b.P)
        for name, idx in FACES.items():
            P = b.P[list(idx)]
            n = np.cross(P[3] - P[0], P[1] - P[0]); nn = np.linalg.norm(n)
            if nn < 1e-9: continue
            n /= nn
            ctr = P.mean(0)
            if np.dot(n, cam.eye - ctr) <= 0: continue
            depth = float(np.mean(Z[list(idx)]))
            faces.append((depth, b, name, S[list(idx)], n))
    faces.sort(key=lambda f: -f[0])
    if tint is not None: c.push_group()
    for depth, b, name, S, n in faces:
        shade = 1.0 if b.emissive else (0.5 + 0.5 * max(0.0, float(np.dot(n, LIGHT)))) * light_mul
        col = tint if tint is not None else b.col
        c.new_path(); c.move_to(*S[0])
        for p in S[1:]: c.line_to(*p)
        c.close_path()
        c.set_source_rgba(min(1, col[0] * shade), min(1, col[1] * shade), min(1, col[2] * shade), 1)
        if outline:
            c.fill_preserve(); c.set_source_rgba(0, 0, 0, 0.18); c.set_line_width(2); c.set_line_join(1); c.stroke()
        else:
            c.fill()
        dec = b.decal.get(name)
        if dec is not None and tint is None:
            c.save()
            c.new_path(); c.move_to(*S[0])
            for p in S[1:]: c.line_to(*p)
            c.close_path(); c.clip()
            m = cairo.Matrix(xx=S[1][0] - S[0][0], yx=S[1][1] - S[0][1], xy=S[3][0] - S[0][0], yy=S[3][1] - S[0][1], x0=S[0][0], y0=S[0][1])
            try:
                c.transform(m); dec(c)
            except cairo.CairoError:
                pass
            c.restore()
            if not b.emissive and shade < 0.98:
                c.new_path(); c.move_to(*S[0])
                for p in S[1:]: c.line_to(*p)
                c.close_path(); c.set_source_rgba(0, 0, 0, (1 - shade) * 0.7); c.fill()
    if tint is not None:
        c.pop_group_to_source(); c.paint_with_alpha(alpha)

# ---------------- avatar ----------------
def face_decal(style, mouth=0.0, glow=0.0, blink=False):
    def d(c):
        if style == "glasses":
            eye_y = 0.45
        else:
            eye_y = 0.42
        for ex in (0.3, 0.7):
            if glow > 0:
                g = cairo.RadialGradient(ex, eye_y, 0, ex, eye_y, 0.22)
                g.add_color_stop_rgba(0, 1, 0.95, 0.5, glow); g.add_color_stop_rgba(1, 1, 0.8, 0.2, 0)
                c.set_source(g); c.new_path(); c.arc(ex, eye_y, 0.22, 0, 2 * math.pi); c.fill()
                c.set_source_rgba(1, 1, 0.85, 1); c.new_path(); c.arc(ex, eye_y, 0.07, 0, 2 * math.pi); c.fill()
            elif blink:
                c.set_source_rgba(0.1, 0.08, 0.1, 1); c.rectangle(ex - 0.07, eye_y - 0.012, 0.14, 0.024); c.fill()
            else:
                c.set_source_rgba(0.1, 0.08, 0.1, 1); c.save(); c.translate(ex, eye_y); c.scale(0.055, 0.08)
                c.new_path(); c.arc(0, 0, 1, 0, 2 * math.pi); c.restore(); c.fill()
                c.set_source_rgba(1, 1, 1, 0.9); c.new_path(); c.arc(ex + 0.018, eye_y - 0.025, 0.018, 0, 2 * math.pi); c.fill()
        if style == "glasses":
            c.set_line_width(0.035); c.set_source_rgba(0.3, 0.2, 0.2, 1)
            for ex in (0.3, 0.7):
                c.new_path(); c.arc(ex, eye_y, 0.13, 0, 2 * math.pi); c.stroke()
            c.new_path(); c.move_to(0.43, eye_y); c.line_to(0.57, eye_y); c.stroke()
        if style == "worried":
            c.set_line_width(0.035); c.set_source_rgba(0.15, 0.1, 0.1, 1)
            c.new_path(); c.move_to(0.2, 0.28); c.line_to(0.38, 0.24); c.move_to(0.8, 0.28); c.line_to(0.62, 0.24); c.stroke()
        # cheeks
        c.set_source_rgba(1, 0.45, 0.5, 0.35)
        for ex in (0.17, 0.83):
            c.new_path(); c.arc(ex, 0.62, 0.07, 0, 2 * math.pi); c.fill()
        # mouth
        if mouth > 0.08:
            c.set_source_rgba(0.35, 0.08, 0.1, 1); c.save(); c.translate(0.5, 0.7); c.scale(0.13, 0.035 + 0.1 * mouth)
            c.new_path(); c.arc(0, 0, 1, 0, 2 * math.pi); c.restore(); c.fill()
        else:
            c.set_line_width(0.04); c.set_line_cap(1); c.set_source_rgba(0.35, 0.08, 0.1, 1); c.new_path()
            if style in ("worried",): c.move_to(0.4, 0.72); c.line_to(0.6, 0.72)
            elif style == "evil": c.arc(0.5, 0.58, 0.18, 0.15 * math.pi, 0.85 * math.pi)
            else: c.arc(0.5, 0.6, 0.13, 0.2 * math.pi, 0.8 * math.pi)
            c.stroke()
    return d

def avatar(pos=(0, 0, 0), yaw=0.0, spec=None, pose=None):
    sp = dict(skin=hexc("#f1c9a5"), shirt=hexc("#2f80ed"), pants=hexc("#2b2d42"), hair=None, hair_col=hexc("#3b2416"),
              face="smile", head=1.0, scale=1.0, crown=False, shoes=hexc("#222222"))
    sp.update(spec or {})
    po = dict(armL=0.0, armR=0.0, armLz=0.0, armRz=0.0, legL=0.0, legR=0.0, hyaw=0.0, hpitch=0.0, mouth=0.0, glow=0.0,
              blink=False, roll=0.0, pitch=0.0, y=0.0)
    po.update(pose or {})
    B = []
    # legs
    for sx, key in ((-0.5, "legL"), (0.5, "legR")):
        leg = [Box((sx, 1.0, 0), (0.95, 2.0, 1.0), sp["pants"]), Box((sx, 0.15, 0.05), (0.97, 0.3, 1.1), sp["shoes"])]
        xform(leg, Rx(po[key]), pivot=(sx, 2.0, 0)); B += leg
    B.append(Box((0, 3.0, 0), (2.0, 2.0, 1.0), sp["shirt"]))
    for sx, key, kz in ((-1.5, "armL", "armLz"), (1.5, "armR", "armRz")):
        arm = [Box((sx, 3.2, 0), (0.95, 1.6, 0.95), sp["shirt"]), Box((sx, 2.2, 0), (0.95, 0.5, 0.95), sp["skin"])]
        R = Rz(po[kz] * (1 if sx > 0 else -1)) @ Rx(po[key])
        xform(arm, R, pivot=(sx, 3.9, 0)); B += arm
    hs = sp["head"]
    hc = (0, 4.0 + 0.6 * hs, 0)
    head = [Box(hc, (1.25 * hs, 1.2 * hs, 1.2 * hs), sp["skin"],
                decal={"front": face_decal(sp["face"], po["mouth"], po["glow"], po["blink"])})]
    top = 4.0 + 1.2 * hs
    hcz = hs * 0.6
    if sp["hair"] in ("short", "long", "bun"):
        head.append(Box((0, top + 0.12 * hs, -0.05 * hs), (1.35 * hs, 0.3 * hs, 1.32 * hs), sp["hair_col"]))
        head.append(Box((0, top - 0.45 * hs, -hcz - 0.05 * hs), (1.35 * hs, 1.0 * hs, 0.18 * hs), sp["hair_col"]))
        head.append(Box((0, top - 0.05 * hs, hcz - 0.02), (1.3 * hs, 0.22 * hs, 0.1 * hs), sp["hair_col"]))
    if sp["hair"] == "long":
        for sx in (-1, 1):
            head.append(Box((sx * 0.68 * hs, top - 0.8 * hs, -0.1 * hs), (0.2 * hs, 1.6 * hs, 1.1 * hs), sp["hair_col"]))
        head.append(Box((0, top - 1.1 * hs, -hcz - 0.1 * hs), (1.35 * hs, 1.6 * hs, 0.2 * hs), sp["hair_col"]))
    if sp["hair"] == "bun":
        head.append(Box((0, top + 0.5 * hs, -0.25 * hs), (0.7 * hs, 0.55 * hs, 0.7 * hs), sp["hair_col"]))
    if sp["hair"] == "curl":
        head.append(Box((0, top + 0.12 * hs, 0.1 * hs), (0.25 * hs, 0.25 * hs, 0.25 * hs), sp["hair_col"]))
    if sp["crown"]:
        gold = hexc("#ffc928")
        for dx, dz, w, d in ((0, 0.55, 1.35, 0.12), (0, -0.55, 1.35, 0.12), (0.62, 0, 0.12, 1.2), (-0.62, 0, 0.12, 1.2)):
            head.append(Box((dx * hs, top + 0.18 * hs, dz * hs), (w * hs, 0.36 * hs, d * hs), gold, emissive=False))
        for dx in (-0.45, 0, 0.45):
            head.append(Box((dx * hs, top + 0.5 * hs, 0.55 * hs), (0.18 * hs, 0.35 * hs, 0.14 * hs), gold))
        head.append(Box((0, top + 0.25 * hs, 0.63 * hs), (0.22 * hs, 0.22 * hs, 0.05 * hs), hexc("#ff2e63"), emissive=True))
    xform(head, Ry(po["hyaw"]) @ Rx(po["hpitch"]), pivot=(0, 4.0, 0)); B += head
    R = Ry(yaw) @ Rz(po["roll"]) @ Rx(po["pitch"])
    xform(B, R, pivot=(0, 2.6, 0), s=sp["scale"])
    off = np.asarray(pos, float) + np.array([0, po["y"] + 2.6 * sp["scale"] - 2.6, 0])
    for b in B: b.P = b.P + off
    return B

def head_top(pos, spec=None, pose=None):
    sp = dict(head=1.0, scale=1.0); sp.update(spec or {})
    po = dict(y=0.0); po.update(pose or {})
    return np.array([pos[0], pos[1] + po["y"] + (4.0 + 1.35 * sp["head"]) * sp["scale"] + 0.3, pos[2]])

# ---------------- 2D overlay helpers ----------------
FONT = "Inter Display"
def clamp(x, a=0.0, b=1.0): return max(a, min(b, x))
def ease_out(x): x = clamp(x); return 1 - (1 - x) ** 3
def ease_back(x):
    x = clamp(x); c1 = 1.9; c3 = c1 + 1; return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2

def rrect(c, x, y, w, h, r):
    c.new_path(); c.arc(x + w - r, y + r, r, -math.pi / 2, 0); c.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    c.arc(x + r, y + h - r, r, math.pi / 2, math.pi); c.arc(x + r, y + r, r, math.pi, 1.5 * math.pi); c.close_path()

def text(c, s, x, y, size, col, weight=1, align="c", scale=1.0, alpha=1.0, stroke=None, sw=0):
    c.save(); c.select_font_face(FONT, 0, weight); c.set_font_size(size)
    ext = c.text_extents(s); fe = c.font_extents()
    c.translate(x, y); c.scale(scale, scale)
    ox = {"c": -ext[4] / 2, "l": 0, "r": -ext[4]}[align]; oy = (fe[0] - fe[1]) / 2
    c.move_to(ox, oy); c.text_path(s)
    if stroke:
        c.set_source_rgba(stroke[0], stroke[1], stroke[2], stroke[3] * alpha); c.set_line_width(sw); c.set_line_join(1); c.stroke_preserve()
    c.set_source_rgba(col[0], col[1], col[2], col[3] * alpha); c.fill(); c.restore()

def text_w(c, s, size, weight=1):
    c.save(); c.select_font_face(FONT, 0, weight); c.set_font_size(size); w = c.text_extents(s)[4]; c.restore(); return w

def wrap(c, s, size, maxw, weight=1):
    words = s.split(); lines = []; cur = ""
    for w in words:
        t = (cur + " " + w).strip()
        if text_w(c, t, size, weight) > maxw and cur: lines.append(cur); cur = w
        else: cur = t
    if cur: lines.append(cur)
    return lines

def bubble(c, x, y, s, prog, alpha=1.0, size=44, maxw=640, bg=(1, 1, 1, 1), fg=(0.1, 0.1, 0.15, 1), name=None, name_col=None):
    """speech bubble whose tail points to (x, y). prog: 0..1 typewriter."""
    if alpha <= 0: return
    lines = wrap(c, s, size, maxw)
    nchar = int(len(s) * clamp(prog) + 0.999)
    lw = max(text_w(c, l, size) for l in lines)
    bw = lw + 70; bh = len(lines) * size * 1.25 + 50 + (40 if name else 0)
    bx = clamp(x - bw / 2, 30, W - 30 - bw); by = y - 40 - bh
    k = ease_back(alpha)
    c.save(); c.translate(x, y); c.scale(k, k); c.translate(-x, -y)
    c.set_source_rgba(0, 0, 0, 0.25); rrect(c, bx + 6, by + 8, bw, bh, 30); c.fill()
    rrect(c, bx, by, bw, bh, 30); c.set_source_rgba(*bg); c.fill_preserve()
    c.set_source_rgba(0, 0, 0, 0.85); c.set_line_width(5); c.stroke()
    tx = clamp(x, bx + 50, bx + bw - 50)
    c.new_path(); c.move_to(tx - 26, by + bh - 3); c.line_to(x, y - 6); c.line_to(tx + 26, by + bh - 3); c.close_path()
    c.set_source_rgba(*bg); c.fill_preserve(); c.set_source_rgba(0, 0, 0, 0.85); c.stroke()
    c.new_path(); c.rectangle(tx - 23, by + bh - 8, 46, 8); c.set_source_rgba(*bg); c.fill()
    yy = by + 25 + size * 0.62
    if name:
        text(c, name, bx + 35, by + 38, 30, name_col or hexc("#e63946"), align="l"); yy += 40
    used = 0
    for l in lines:
        show = l[: max(0, nchar - used)]; used += len(l) + 1
        if show: text(c, show, bx + 35, yy, size, fg, align="l")
        yy += size * 1.25
    c.restore()

def narrator_bar(c, s, prog, alpha, y=1730, size=50):
    if alpha <= 0: return
    lines = wrap(c, s, size, 900)
    nchar = int(len(s) * clamp(prog) + 0.999)
    bh = len(lines) * size * 1.25 + 40; lw = max(text_w(c, l, size) for l in lines)
    k = ease_out(alpha); yy0 = y - bh / 2 + (1 - k) * 60
    rrect(c, W / 2 - lw / 2 - 40, yy0, lw + 80, bh, 26); c.set_source_rgba(0.06, 0.05, 0.12, 0.82 * k); c.fill()
    used = 0; yy = yy0 + 20 + size * 0.62
    for l in lines:
        show = l[: max(0, nchar - used)]; used += len(l) + 1
        if show:
            text(c, show, W / 2 - text_w(c, l, size) / 2, yy, size, hexc("#ffd166"), align="l", alpha=k)
        yy += size * 1.25

def header(c, t, game, title, bg, fg):
    k = ease_back(t / 0.5)
    c.save(); c.translate(W / 2, 175); c.scale(k, k)
    w = text_w(c, title, 66) + 90
    rrect(c, -w / 2, -95, w, 190, 34); c.set_source_rgba(*bg); c.fill_preserve()
    c.set_source_rgba(0, 0, 0, 0.6); c.set_line_width(6); c.stroke()
    c.restore()
    if k > 0.05:
        text(c, game, W / 2, 125, 34, fg, scale=k, alpha=0.8)
        text(c, title, W / 2, 195, 66, fg, scale=k)

def vignette(c, strength=0.5):
    g = cairo.RadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75)
    g.add_color_stop_rgba(0, 0, 0, 0, 0); g.add_color_stop_rgba(1, 0, 0, 0, strength); c.set_source(g); c.paint()

def fade(c, t, dur, din=0.2, dout=0.2):
    if t < din: c.set_source_rgba(0, 0, 0, 1 - t / din); c.paint()
    if t > dur - dout: c.set_source_rgba(0, 0, 0, clamp((t - (dur - dout)) / dout)); c.paint()
