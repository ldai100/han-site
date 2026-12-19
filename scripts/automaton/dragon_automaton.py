"""Crank-powered flapping dragon (automaton), mechanism only.

Turn the hand crank: a D-shaft inside an open base turns two cranks. The wing crank lifts a pusher
rod that flaps both wings through two links and the wings' inner levers; the head crank (90° later)
lifts a second pusher that nods the head through a link and the neck lever.
X = along the dragon (head toward +X), Y = sideways, Z = up. Pins are 1.75 mm filament in ø2 holes.
"""
import math
from build123d import *
from mech import *
from mech.geom import link, circle_intersect, polygon

PIN = 2.0  # pin hole (1.75 mm filament)


def xbox(x0, x1, y0, y1, z0, z1):
    return Pos((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2) * Box(x1 - x0, y1 - y0, z1 - z0)


def xcyl(r, x0, x1, y, z):  # cylinder along X
    return Pos((x0 + x1) / 2, y, z) * Rot(0, 90, 0) * Cylinder(r, x1 - x0)


def ycyl(r, y0, y1, x, z):  # cylinder along Y
    return Pos(x, (y0 + y1) / 2, z) * Rot(90, 0, 0) * Cylinder(r, y1 - y0)


def build(zs=30.0, rw=8.0, rh=5.0, rod=26.0, wlink=10.0, wlever=12.0, wp=5.0, dihedral=20.0,
          hlink=12.0, hlever=13.0, plate=6.0, plen=34.0, frames=73, top=None) -> Assembly:
    asm = Assembly("dragon_automaton", clearance=0.4)
    t = 5.0                                   # thickness of the flat moving parts
    ztop = zs + rod + max(rw, rh) + 4.5 + 0.6 if top is None else top   # guide plate bottom
    zp = ztop + plate                         # top of the base
    X0, X1 = -60.0, 80.0                      # base ends

    # ---------------- crankshaft (D-shaft, prints on its flat) ----------------
    sx0, sx1 = -72.0, X1
    shaft = xcyl(4, sx0, sx1, 0, zs) - xbox(sx0 - 1, sx1 + 1, -5, 5, zs - 6, zs - 3)
    asm.part("shaft", shaft, color="#9ca3af")

    def eccentric(x, ang, e):                 # off-centre disc on the shaft + the rod's ring around it
        a = math.radians(ang)
        c = (x, e * math.cos(a), zs + e * math.sin(a))
        R = e + 4 + 2.5
        disc = xcyl(R, x, x + t, c[1], c[2]) - shaft
        return disc, c, R

    # wing station near x = 0, head station near x = 45; layers along X with 0.5 mm gaps
    xw, xh = -10.0, 35.0
    arm_w, cw, Rw = eccentric(xw, 0, rw)      # wing eccentric drawn sideways (mid stroke)
    arm_h, ch, Rh = eccentric(xh, 90, rh)     # head eccentric drawn up (top), 90° later
    asm.part("crank_wing", arm_w, color="#f59e0b")
    asm.part("crank_head", arm_h, color="#f59e0b")

    def strap(c, R, x, top):                  # ring around the eccentric + rod up to the pusher pin
        r = link(c, top, width=9, thickness=t, z=x, hole=0, normal=(1, 0, 0)) + xcyl(R + 4, x, x + t, c[1], c[2])
        return r - xcyl(R, x - 1, x + t + 1, c[1], c[2]) - xcyl(PIN / 2, x - 1, x + t + 1, top[1], top[2])

    hx = sx0 + 2
    handle = link((hx, 0, zs), (hx, 17, zs), width=17, thickness=t, z=hx, hole=0, normal=(1, 0, 0)) - shaft
    handle = handle + xcyl(4.5, hx - 20, hx, 17, zs)
    asm.part("handle", handle, color="#f59e0b")

    # ---------------- base (ground): top plate on end walls and a middle wall, open sides ----------------
    base = xbox(X0, X1, -30, 30, ztop, zp)
    for a, b in ((X0, X0 + 6), (22, 26), (X1 - 6, X1)):
        base = base + xbox(a, b, -30, 30, 0, ztop)
    base = base - xcyl(4, X0 - 1, X1 + 1, 0, zs)          # shaft bearings
    pw = (xw + t + 0.5, xw + 2 * t + 0.5)                  # wing pusher x-range
    ph = (xh + t + 0.5, xh + 2 * t + 0.5)                  # head pusher x-range
    base = base - xbox(*pw, -4, 4, ztop - 1, zp + 1) - xbox(*ph, -4, 4, ztop - 1, zp + 1)
    asm.part("base", base, ground=True, color="#7c3aed")

    # ---------------- wing train ----------------
    zpin_w = zs + math.sqrt(rod**2 - rw**2)               # conrod top at home (crank horizontal)
    xr_w = xw
    asm.part("rod_wing", strap(cw, Rw, xw, (xw, 0, zpin_w)), color="#f59e0b")
    zt_w = zpin_w + plen                                  # pusher top pins
    pusher_w = xbox(*pw, -4, 4, zpin_w - 4.5, zt_w - 3.5) + xbox(*pw, -(wp + 3.5), wp + 3.5, zt_w - 3.5, zt_w + 3.5)
    pusher_w = pusher_w - xcyl(PIN / 2, pw[0] - 1, pw[1] + 1, 0, zpin_w)
    for s in (1, -1):
        pusher_w = pusher_w - xcyl(PIN / 2, pw[0] - 1, pw[1] + 1, s * wp, zt_w)
    asm.part("pusher_wing", pusher_w, color="#e5e7eb")
    zh = zt_w + wlink                                    # wing hinge height
    hy = wp + wlever                                     # wing hinge |y|
    xl = (pw[1] + 0.5, pw[1] + 4.5)                      # link layer
    xv = (xl[1] + 0.5, xl[1] + 4.5)                      # wing lever layer
    tube = (xw + t - 3.0, xv[1])                          # wing hinge tube along X
    bosses = [(tube[0] - 6.5, tube[0] - 0.5), (tube[1] + 0.5, tube[1] + 6.5)]
    mounts = None
    for s in (1, -1):
        for a, b in bosses:
            m = xcyl(4, a, b, s * hy, zh) + xbox(a, b, s * hy - 2.0, s * hy + 2.0, zp, zh)
            mounts = m if mounts is None else mounts + m
    side = {1: "l", -1: "r"}
    for s in (1, -1):
        n = side[s]
        asm.part(f"link_wing_{n}", link((xl[0], s * wp, zt_w), (xl[0], s * wp, zh), width=7, thickness=4,
                                         z=xl[0], hole=PIN, normal=(1, 0, 0)), color="#e5e7eb")
        lever = link((xv[0], s * wp, zh), (xv[0], s * hy, zh), width=7, thickness=4, z=xv[0], hole=0, normal=(1, 0, 0))
        wing = lever + xcyl(4, tube[0], tube[1], s * hy, zh)
        # membrane: outline in (x, distance from the hinge), tilted up by the dihedral
        pts = [(tube[0], 2), (tube[1], 2), (tube[1], 4.8), (26, 14), (30, 38), (22, 64), (8, 84), (-2, 66),
               (-16, 70), (-20, 52), (-34, 56), (-34, 36), (-46, 30), (-30, 14), (tube[0] - 3, 6.5), (tube[0], 4.8)]
        mem = extrude(polygon(pts), amount=2.4).moved(Location((0, 0, -4.0)))  # flush with the tube bottom: prints flat
        if s < 0:
            mem = mem.mirror(Plane.XZ)
        mem = Pos(0, s * hy, zh) * Rot(s * dihedral, 0, 0) * mem
        wing = (wing + mem) - xcyl(PIN / 2, tube[0] - 1, tube[1] + 1, s * hy, zh) \
            - xcyl(PIN / 2, xv[0] - 1, xv[1] + 1, s * wp, zh)
        asm.part(f"wing_{n}", wing, color="#dc2626")
    # ---------------- head train ----------------
    zpin_h = ch[2] + rod                                  # head crank drawn up: conrod vertical
    xr_h = xh
    asm.part("rod_head", strap(ch, Rh, xh, (xh, 0, zpin_h)), color="#f59e0b")
    zt_h = zpin_h + plen
    xm = (ph[0] + ph[1]) / 2
    pusher_h = xbox(*ph, -4, 4, zpin_h - 4.5, zt_h - 8) - xcyl(PIN / 2, ph[0] - 1, ph[1] + 1, 0, zpin_h)
    pusher_h = pusher_h + xbox(*ph, 2.5, 6.5, zt_h - 8, zt_h + 4) + xbox(*ph, -6.5, -2.5, zt_h - 8, zt_h + 4)
    pusher_h = pusher_h - ycyl(PIN / 2, -8, 8, xm, zt_h)
    asm.part("pusher_head", pusher_h, color="#e5e7eb")
    # neck pivot: the lever is level halfway through the stroke
    piv = (xm + hlever, 0, zt_h - rh + hlink)
    lev = circle_intersect((xm, 0, zt_h), hlink, piv, hlever, side=-1, normal=(0, 1, 0))
    asm.part("link_head", link((xm, 0, zt_h), lev, width=7, thickness=4, z=-2, hole=PIN, normal=(0, 1, 0)), color="#e5e7eb")
    nose = (piv[0] + 40, 0, piv[2])
    head = None
    for y0 in (2.5, -6.5):
        cheek = link(lev, (piv[0] + 10, 0, piv[2]), width=8, thickness=4, z=y0, hole=0, normal=(0, 1, 0))
        head = cheek if head is None else head + cheek
    head = head + xbox(piv[0] + 7, nose[0], -6.5, 6.5, piv[2] - 7, piv[2] + 9)
    head = head - ycyl(PIN / 2, -8, 8, *piv[::2]) - ycyl(PIN / 2, -8, 8, lev[0], lev[2])
    asm.part("head", head, color="#dc2626")
    for s in (1, -1):
        m = ycyl(5, *sorted((s * 7, s * 11)), piv[0], piv[2]) + xbox(piv[0] - 4, piv[0] + 4, *sorted((s * 7.5, s * 10.5)), zp, piv[2])
        mounts = mounts + m
    asm.part("mounts", mounts, ground=True, color="#7c3aed")

    # ---------------- joints ----------------
    asm.revolute("j_crank", "base", "shaft", origin=(0, 0, zs), axis=(1, 0, 0))
    for p in ("crank_wing", "crank_head", "handle"):
        asm.fix(p, "shaft")
    asm.revolute("j_rod_w", "crank_wing", "rod_wing", origin=cw, axis=(1, 0, 0))
    asm.prismatic("j_push_w", "base", "pusher_wing", origin=((pw[0] + pw[1]) / 2, 0, zpin_w), axis=(0, 0, 1))
    asm.pin("p_rod_w", "rod_wing", "pusher_wing", point=(xr_w, 0, zpin_w), axis=(1, 0, 0))
    for s in (1, -1):
        n = side[s]
        asm.revolute(f"j_wing_{n}", "mounts", f"wing_{n}", origin=(0, s * hy, zh), axis=(s, 0, 0))
        asm.revolute(f"j_wl_{n}", "pusher_wing", f"link_wing_{n}", origin=(0, s * wp, zt_w), axis=(1, 0, 0))
        asm.pin(f"p_wl_{n}", f"link_wing_{n}", f"wing_{n}", point=(xl[0], s * wp, zh), axis=(1, 0, 0))
    asm.revolute("j_rod_h", "crank_head", "rod_head", origin=ch, axis=(1, 0, 0))
    asm.prismatic("j_push_h", "base", "pusher_head", origin=(xm, 0, zpin_h), axis=(0, 0, 1))
    asm.pin("p_rod_h", "rod_head", "pusher_head", point=(xr_h, 0, zpin_h), axis=(1, 0, 0))
    asm.revolute("j_lh", "pusher_head", "link_head", origin=(xm, 0, zt_h), axis=(0, 1, 0))
    asm.revolute("j_head", "mounts", "head", origin=piv, axis=(0, 1, 0))
    asm.pin("p_head", "link_head", "head", point=lev, axis=(0, 1, 0))

    asm.probe("wing_tip_l", "wing_l", point=(8, hy + 84 * math.cos(math.radians(dihedral)), zh + 84 * math.sin(math.radians(dihedral))))
    asm.probe("nose", "head", point=nose)
    asm.actuator("j_crank", capacity=0.3)                 # a child's hand on a 17 mm crank: plenty
    asm.study("turn", drive={"j_crank": (0, 360)}, frames=frames)
    asm.target("wing flap", "span:j_wing_l", min=50)
    asm.target("head nod", "span:j_head", min=30)
    return asm


if __name__ == "__main__":
    run(build())
