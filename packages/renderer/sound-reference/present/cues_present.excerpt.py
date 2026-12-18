def hit(sfx, frame_or_spec, lvl, align="onset", offset=0.0, **kw):
    at = f"t:{sec(frame_or_spec):.4f}" if isinstance(frame_or_spec, (int, float)) else frame_or_spec
    hits.append({"sfx": sfx, "at": at, "align": align, "lvl": lvl, **({"offset": round(offset, 3)} if offset else {}), **kw})


def bed(sfx, a, b, lvl, fi=0.5, fo=0.5, **kw):
    a = f"t:{sec(a):.4f}" if isinstance(a, (int, float)) else a
    b = f"t:{sec(b):.4f}" if isinstance(b, (int, float)) else b
    beds.append({"sfx": sfx, "from": a, "to": b, "lvl": lvl, "fade_in": fi, "fade_out": fo, **kw})


# ---------------------------------------------------------------- 0 · cold open (ColdOpen.tsx)
T0 = 10
FREEZE = L("s02")
U_FREEZE = 0.8
SPEED = U_FREEZE / (FREEZE - T0)
CATCH = F("s03:catch")
RESUME = CATCH - round((1 - U_FREEZE) / SPEED)
hit("whoosh-long-air", T0, -27, "start", len=3.6)  # the slow-motion toss, airborne
hit("tape-stop", FREEZE, -21, "start")  # the shot freezes
hit("projector", FREEZE + 8, -26, "start", len=3.0)  # the film strip slides out of the head
hit("scissors", F("s02:edits"), -20, "peak")
hit("snip", F("s02:edits"), -24, "peak")
hit("pop-soft", F("s02:notice") + 10, -25)  # the strip re-joins
hit("digit-spin", F("s02:late"), -27)  # the lag counter
hit("tape-start", RESUME - 10, -23, "start")
hit("catch-0", CATCH + 2, -17, "peak")
hit("ghost-land", CATCH + 34, -25)  # the ghost reaches the closed hand
hit("light-zap", L("s04") + 20, -22)  # a flash of light from the ball into the head
hit("whoosh-sub-long", L("s04") + 10, -24, "start", len=3.0)
for k in range(3):
    hit(f"blip-{k}", F("s04:find") + 8 + 14 * k, -28)  # the flash-forward: signals racing
hit("sting-whoosh-bass", "sting", -16, "start", -0.15)

# ---------------------------------------------------------------- 1 · the fast part (FastPart.tsx)
hit("light-zap", F("s05:reaches"), -19)
hit("digit-spin", F("s05:billionth"), -26)
hit("pop-one", F("s05:eye"), -27)  # the route strip appears
hit("ray-shimmer", F("s06:bends") - 10, -23, "start")
hit("sparkle", F("s06:upside"), -24)
for k in range(14):  # the picture breaks into signals, pouring into the nerve
    hit(f"blip-{k % 4}", F("s07:picture") + 6 + k * 9 + random.randint(-2, 2), -30 + (k % 3))
bed("crackle", F("s07:signals"), L("s08"), -34, 0.4, 0.6)
bed("sensor-pad", L("s08"), L("s09") + 20, -29, 0.8, 1.0)
hit("merge-rush", F("s09:squeezed") - 6, -22, "start")
hit("pop-one", F("s09:hundred"), -24)  # 100 : 1
hit("whoosh-sub-long", F("s10:from"), -26, "start", len=3.5)
hit("glitch-1", F("s10:stranger"), -28)  # the digits start to wobble

# ---------------------------------------------------------------- 2 · a thumb-wide window (Window.tsx)
bed("street-night", L("s11") - 20, L("s12") + 40, -30, 0.8, 0.8)
bed("street-night", L("s13") - 10, L("s14") + 20, -31, 0.6, 0.8, **{"in": 30.0})
hit("blur-swell", F("s13:blur") - 10, -25, "start")
hit("brush-2", F("s13:fills") - 4, -22, "start", len=1.8)
hit("swoosh-015", L("s14"), -26, "start")  # the iris into look B
bed("birds", L("s14"), L("s16"), -31, 0.8, 0.8)
hit("swoosh-015", L("s16"), -27, "start")
hit("pop-one", L("s17") + 6, -24)
hit("pop-one", L("s17") + 18, -23)
hit("swoosh-015", L("s18"), -26, "start")
# the passing game: a pass every 1.15 s (Gym, PASS); the replay runs at 0.55× speed
PASS = 1.15
s18, s19, s20 = L("s18"), L("s19"), L("s20")
t = PASS
while s18 + t * FPS < s19:
    hit(f"bounce-{int(t / PASS) % 3}", s18 + round(t * FPS), -29, "onset")
    t += PASS
t = PASS
while s19 + (t / 0.55) * FPS < s20:
    hit(f"bounce-{int(t / PASS) % 3}", s19 + round((t / 0.55) * FPS), -31, "onset")
    t += PASS
for k, f0 in enumerate([s18 + 40, s18 + 170, s18 + 330, s19 + 60, s19 + 220]):
    hit(f"squeak-{k % 3}", f0, -31, "onset")
# the gorilla's chest-beats (beat = |sin((f - gBeat) / 5)|: peaks every 5π frames)
g_stop = F("s19:stroll") + 10
g_beat, g_go = g_stop + 20, g_stop + 100
f0 = g_beat + 5 * math.pi / 2
while f0 < g_go:
    hit("chest-thump", round(f0), -22, "peak")
    f0 += 5 * math.pi
hit("swoosh-015", s20, -27, "start")
# s20: the restless eye: a jump every 40 frames, then every 18 from "never"
fast = F("s20:never")
f0 = s20
while f0 < fast:
    hit(f"jump-tick-{random.randint(0, 2)}", f0, -30)
    f0 += 40
f0 = fast
while f0 < L("s21"):
    hit(f"jump-tick-{random.randint(0, 2)}", f0, -29)
    f0 += 18
