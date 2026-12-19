#!/usr/bin/env python3
"""Generates kits/deep_grit/vinyl_surface.wav: ~90 s of non-repeating record-surface crackle (22.05 kHz, 16-bit mono).
Poisson ticks and pops of varied size, clusters, rare scratches/thumps, very low hiss and rumble. All values are tunable by ear."""
import array, math, random, struct, sys, wave

RATE, SECONDS, FADE = 22050, 90, 22050
rng = random.Random(20261219)
n = RATE * SECONDS + FADE
buf = [0.0] * n

def poisson(rate_per_s):
    t = 0.0
    while True:
        t += rng.expovariate(rate_per_s)
        if t * RATE >= n - 4000: return
        yield int(t * RATE)

def burst(start, amp, tau, freq, polarity):
    phase = rng.random() * math.tau
    for i in range(int(tau * 6)):
        if start + i >= n: break
        buf[start + i] += polarity * amp * math.exp(-i / tau) * math.cos(phase + math.tau * freq * i / RATE)

sign = lambda: rng.choice((-1, 1))
for s in poisson(2.2):  # small ticks
    burst(s, 0.03 + 0.12 * rng.random() ** 2, rng.uniform(3, 9), rng.uniform(2500, 7000), sign())
for s in poisson(0.9):  # medium pops
    burst(s, 0.12 + 0.25 * rng.random(), rng.uniform(12, 40), rng.uniform(900, 3000), sign())
for s in poisson(0.12):  # loud ticks
    burst(s, 0.45 + 0.4 * rng.random(), rng.uniform(15, 60), rng.uniform(700, 2500), sign())
for s in poisson(0.07):  # clusters of rapid ticks
    for k in range(rng.randint(4, 12)):
        burst(min(n - 1, s + int(rng.random() * 0.12 * RATE)), 0.05 + 0.2 * rng.random(), rng.uniform(4, 14), rng.uniform(2000, 6000), sign())
for s in poisson(1 / 14):  # scratches/thumps
    f = rng.uniform(55, 110)
    burst(s, 0.55 + 0.25 * rng.random(), 0.045 * RATE, f, sign())
    burst(s, 0.35, rng.uniform(40, 120), rng.uniform(800, 2200), sign())

lp = hp = 0.0
rum = 0.0
prev = 0.0
for i in range(n):
    white = rng.random() * 2 - 1
    lp += 0.45 * (white - lp)          # darkened hiss
    hiss = (lp - prev) * 0.5           # high-passed so it stays airy
    prev = lp
    rum += 0.007 * (rng.random() * 2 - 1 - rum)  # ~25 Hz rumble
    buf[i] += hiss * 0.012 + rum * 0.25

out = []
for i in range(n - FADE):
    x = buf[i]
    if i < FADE:  # equal-power crossfade of the tail into the head makes the loop seamless
        a = i / FADE
        x = buf[i] * math.sin(a * math.pi / 2) + buf[n - FADE + i] * math.cos(a * math.pi / 2)
    out.append(x)
peak = max(abs(x) for x in out)
gain = 0.9 / peak
pcm = array.array('h', (max(-32767, min(32767, int(x * gain * 32767))) for x in out))
with wave.open(sys.argv[1] if len(sys.argv) > 1 else 'kits/deep_grit/vinyl_surface.wav', 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(pcm.tobytes())
