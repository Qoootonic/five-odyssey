# 選手の体を作る。MakeHuman の人体データ（CC0）から、ユニフォーム・靴・髪の土台も含めた1つの形にまとめる
#   python3 -I scripts/body.py <makehuman/data の場所> <書き出し先>   続けて node scripts/lod.mjs
import json, sys, os, numpy as np
D, OUT = sys.argv[1], sys.argv[2]
V = []; G = {}; g = None
for l in open(f'{D}/3dobjs/base.obj'):
    if l.startswith('v '): V.append([float(x) for x in l.split()[1:4]])
    elif l.startswith('g '): g = l.split()[1]
    elif l.startswith('f '): G.setdefault(g, []).append([int(x.split('/')[0]) - 1 for x in l.split()[1:]])
V = np.array(V); T = f'{D}/targets'
def tgt(p, k=1.0):
    d = np.zeros_like(V)
    for l in open(f'{T}/{p}.target'):
        if l[0] != '#' and l.strip(): a = l.split(); d[int(a[0])] = [float(x) for x in a[1:4]]
    return d * k
M = 'macrodetails/'; H = M + 'height/male-young-'; PR = M + 'proportions/male-young-'
base = V + tgt(M + 'caucasian-male-young') + tgt(M + 'universal-male-young-averagemuscle-averageweight') + tgt(H + 'averagemuscle-averageweight-maxheight', 0.35) + tgt(PR + 'averagemuscle-averageweight-idealproportions', 0.6)
u = lambda n: tgt(M + 'universal-male-young-' + n) - tgt(M + 'universal-male-young-averagemuscle-averageweight')
cau = tgt(M + 'caucasian-male-young')
MORPH = [('african', tgt(M + 'african-male-young') - cau), ('asian', tgt(M + 'asian-male-young') - cau), ('strong', u('maxmuscle-averageweight') * 0.8), ('lean', u('averagemuscle-minweight') * 0.8), ('big', u('maxmuscle-maxweight') * 0.6),
         ('square', tgt('head/head-square')), ('oval', tgt('head/head-oval')), ('nose', tgt('nose/nose-scale-horiz-incr', 0.8)), ('chin', tgt('chin/chin-width-incr', 0.8) if os.path.exists(f'{T}/chin/chin-width-incr.target') else tgt('chin/chin-prominent-incr'))]
sk = json.load(open(f'{D}/rigs/default.mhskel')); wt = json.load(open(f'{D}/rigs/default_weights.mhw'))['weights']; B = sk['bones']
def red(n):
    r = n.endswith('.R'); s = 4 if r else 0; k = 3 if r else 0; b = n.split('.')[0]
    if b in ('root', 'pelvis', 'spine05'): return 0
    if b in ('spine04', 'spine03', 'spine02'): return 1
    if b in ('spine01', 'breast'): return 2
    if b.startswith('neck'): return 3
    if b in ('clavicle', 'shoulder01'): return 5 + s
    if b.startswith('upperarm'): return 6 + s
    if b.startswith('lowerarm'): return 7 + s
    if b.startswith(('wrist', 'metacarpal', 'finger')): return 8 + s
    if b.startswith('upperleg'): return 13 + k
    if b.startswith('lowerleg'): return 14 + k
    if b.startswith(('foot', 'toe')): return 15 + k
    return 4
NB = 19; W = np.zeros((len(V), NB))
for n, l in wt.items():
    for i, w in l: W[int(i), red(n)] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
jp = lambda P, n, e='head': P[sk['joints'][B[n][e]]].mean(0)
def rot(axis, a):
    x, y, z = axis / np.linalg.norm(axis); c, s = np.cos(a), np.sin(a); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])
def curl(P):
    """指を軽く曲げておく"""
    P = P.copy()
    for S in 'LR':
        a, b, c = jp(P, f'finger2-1.{S}'), jp(P, f'finger5-1.{S}'), jp(P, f'wrist.{S}'); across = (a - b) / np.linalg.norm(a - b); sgn = 1 if S == 'L' else -1
        for f in range(2, 6):
            for q, ang in ((1, 0.38), (2, 0.5), (3, 0.35)):
                piv = jp(P, f'finger{f}-{q}.{S}'); w = np.zeros(len(P))
                for r in range(q, 4):
                    for i, x in wt.get(f'finger{f}-{r}.{S}', []): w[int(i)] += x
                R = rot(across, -ang * sgn); m = w > 0; P[m] += w[m, None] * ((P[m] - piv) @ R.T + piv - P[m])
    return P
J = ['spine05', 'spine03', 'spine01', 'neck01', 'neck03'] + [f'{n}.{s}' for s in 'LR' for n in ('clavicle', 'upperarm01', 'lowerarm01', 'wrist')] + [f'{n}.{s}' for s in 'LR' for n in ('upperleg01', 'lowerleg01', 'foot')]
def joints(P): return np.array([jp(P, n) for n in J] + [jp(P, 'finger3-1.L', 'tail'), jp(P, 'finger3-1.R', 'tail'), jp(P, 'head', 'tail'), jp(P, 'eye.L'), jp(P, 'eye.R')])

quads = np.array([f if len(f) == 4 else f + [f[2]] for f in G['body']]); b0 = curl(base); eyes = np.array(G['helper-l-eye'] + G['helper-r-eye'])
y = b0[:, 1]; arm = W[:, [6, 7, 8, 10, 11, 12]].sum(1); leg = W[:, 13:].sum(1); head = W[:, 4]; foot = W[:, 15] + W[:, 18]
Jb = joints(b0); knee, ank, hipy, neck = Jb[14 + 0 if False else 14][1], Jb[15][1], Jb[13][1], Jb[3][1]
def tri(q): q = np.asarray(q); t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); return t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
bt = tri(quads)
# 口の中など、見えない面を外す（頭の内側）
mouth = np.zeros(len(V), bool); from collections import defaultdict
nb = defaultdict(set)
for a, b, c in bt: nb[a] |= {b, c}; nb[b] |= {a, c}; nb[c] |= {a, b}
def smooth(P, idx, n, k=0.5):
    """選んだ頂点だけをならす"""
    pos = {v: i for i, v in enumerate(idx)}; r = []; c = []
    for v in idx:
        for q in nb[v]:
            if q in pos: r.append(pos[v]); c.append(pos[q])
    r, c = np.array(r), np.array(c); deg = np.bincount(r, minlength=len(idx))[:, None]; X = P[idx].copy()
    for _ in range(n): S = np.zeros_like(X); np.add.at(S, r, X[c]); X += k * (S / np.maximum(deg, 1) - X)
    return X
def normals(P, t): N = np.zeros_like(P); f = np.cross(P[t[:, 1]] - P[t[:, 0]], P[t[:, 2]] - P[t[:, 0]]); [np.add.at(N, t[:, i], f) for i in range(3)]; return N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
# 体：服で完全に隠れる所と、靴の中は外す
hem = knee + 0.55
hide = ((y < 3.5) & (y > hem + 0.7) & (arm < 0.3)) | (y < ank + 0.05) & (foot > 0.3)
body_t = bt[~hide[bt].all(1)]
# 服の土台：首から膝上まで
cm = (y > hem - 0.55) & (y < neck + 0.75) & (arm < 0.97) & (np.abs(b0[:, 0]) < 3.1) & (head < 0.5); cl_t = bt[cm[bt].all(1)]; cidx = np.unique(cl_t); cmap = -np.ones(len(V), int); cmap[cidx] = np.arange(len(cidx)); cl_t = cmap[cl_t]
def cloth(P):
    X = smooth(P, cidx, 14); X0 = smooth(P, cidx, 3); yy = b0[cidx, 1]; k = np.clip((hipy + 0.9 - yy) / 1.6, 0, 1)[:, None]; t = np.clip((yy - 4.2) / 0.8, 0, 1)[:, None]
    X = X * (1 - t) + X0 * t; N = normals(X, cl_t); d = np.interp(yy, [hem - 0.5, hipy - 1.2, hipy + 0.7, hipy + 1.2, 3.4, 4.6, 5.6], [0.62, 0.42, 0.24, 0.26, 0.2, 0.11, 0.07])[:, None]
    return X + N * d
# 髪の土台
hm = (head > 0.55) & (y > 6.4) & ((b0[:, 2] < 1.45) | (y > 10.95)); hr_t = bt[hm[bt].all(1)]; hidx = np.unique(hr_t); hmap = -np.ones(len(V), int); hmap[hidx] = np.arange(len(hidx)); hr_t = hmap[hr_t]
def hair(P): return smooth(P, hidx, 2)
# 靴
NS, NR = 20, 20
def shoe(P, s):
    bi = 15 if s > 0 else 18; m = (W[:, bi] > 0.35) | ((W[:, bi - 1] > 0.5) & (y < ank + 0.62)); m &= (np.arange(len(V)) < 13380); Q = P[m]; fl = Q[:, 1].min(); top = joints(P)[bi][1] + 0.55; Q = Q[Q[:, 1] < top]
    z0, z1 = Q[:, 2].min() - 0.1, Q[:, 2].max() + 0.16; R = []
    for i in range(NS):
        u_ = i / (NS - 1); u2 = 0.5 - 0.5 * np.cos(u_ * np.pi); z = z0 + (z1 - z0) * u2; near = Q[np.abs(Q[:, 2] - np.clip(z, z0 + 0.2, z1 - 0.32)) < 0.24]; c = np.array([(near[:, 0].min() + near[:, 0].max()) / 2, fl + 0.3])
        end = np.sqrt(max(0.0, 1 - max(0, (0.12 - u2) / 0.12) ** 2)) * np.sqrt(max(0.0, 1 - max(0, (u2 - 0.84) / 0.16) ** 2.2)); ring = []
        for k in range(NR):
            a = 2 * np.pi * k / NR; d = np.array([np.cos(a), np.sin(a)]); pr = (near[:, :2] - c); ang = pr @ d; r = 0.0
            # 凸な輪郭：その向きの線が、支えの線と交わる所まで
            for q in range(-6, 7): e = a + q * 0.2; de = np.array([np.cos(e), np.sin(e)]); r_ = ((pr @ de).max() + 0.1) / max(0.2, np.cos(q * 0.2)); r = r_ if q == -6 else min(r, r_)
            x_, y_ = c + d * r * (0.35 + 0.65 * end if d[1] > 0 else 0.55 + 0.45 * end); ring.append([x_, min(max(y_, fl - 0.24), top), z])
        R.append(ring)
    X = np.array(R).reshape(-1, 3); c0, c1 = X[:NR].mean(0), X[-NR:].mean(0); return np.concatenate([X, [c0, c1]])
st = []
for i in range(NS - 1):
    for k in range(NR): a, b, c, d = i * NR + k, i * NR + (k + 1) % NR, (i + 1) * NR + k, (i + 1) * NR + (k + 1) % NR; st += [[a, b, c], [b, d, c]]
for k in range(NR): st += [[NS * NR, (k + 1) % NR, k], [NS * NR + 1, (NS - 1) * NR + k, (NS - 1) * NR + (k + 1) % NR]]
st = np.array(st)
eidx = np.unique(eyes); emap = -np.ones(len(V), int); emap[eidx] = np.arange(len(eidx)); et = tri(emap[eyes])
bidx = np.unique(body_t); bmap = -np.ones(len(V), int); bmap[bidx] = np.arange(len(bidx)); body_t = bmap[body_t]
def parts(P): P = curl(P); return [P[bidx], cloth(P), shoe(P, 1), shoe(P, -1), P[eidx], hair(P)], joints(P)
p0, j0 = parts(base); counts = [len(p) for p in p0]; off = np.cumsum([0] + counts); X0 = np.concatenate(p0)
if normals(p0[2], st)[:NS * NR].dot([0, 0, 0]).sum() == 0:  # 靴の面の向き
    c = p0[2].mean(0); fl = np.sum(normals(p0[2], st) * (p0[2] - c)); st = st if fl > 0 else st[:, ::-1]
F = [body_t, cl_t, st, st, et, hr_t]; reg = np.concatenate([np.full(c, r) for c, r in zip(counts, [0, 1, 2, 2, 3, 4])]); SH = lambda s: (15 if s > 0 else 18)
wS = lambda s: (lambda X: np.stack([np.eye(NB)[SH(s) - 1] * k + np.eye(NB)[SH(s)] * (1 - k) for k in np.clip((X[:, 1] - Jb[SH(s)][1]) / 0.7, 0, 0.8)]))(p0[2 if s > 0 else 3])
Wc = W[cidx].copy(); arms = Wc[:, [6, 7, 8, 10, 11, 12]].copy(); Wc[:, [6, 7, 8, 10, 11, 12]] *= 0.35; Wc[:, 2] += arms.sum(1) * 0.65; Wc[:, 3:5] *= 0.3; Wc /= Wc.sum(1, keepdims=True)
# すそは太ももだけについて動く
kk = (b0[cidx, 1] < hipy - 0.6); Wc[kk, 14] *= 0.15; Wc[kk, 17] *= 0.15; Wc /= Wc.sum(1, keepdims=True)
We = np.zeros((len(eidx), NB)); We[:, 4] = 1; WW = np.concatenate([W[bidx], Wc, wS(1), wS(-1), We, np.eye(NB)[np.full(len(hidx), 4)]])
o = np.argsort(-WW, 1)[:, :4]; w4 = np.take_along_axis(WW, o, 1); w4 /= w4.sum(1, keepdims=True); wq = np.round(w4 * 255).astype(int); wq[:, 0] += 255 - wq.sum(1)
floor = X0[:, 1].min(); md = []; mj = []
for n, d in MORPH: p, j = parts(base + d); md.append(np.concatenate(p) - X0); mj.append(j - j0)
S = 0.1  # 10cm → m
SC = 8000.0; q = lambda a, s: np.round(a * s).astype('<i2')
md = np.stack(md); print('verts', len(X0), counts, 'tri', [len(f) for f in F], 'floor', floor, 'height', (X0[:, 1].max() - floor) / 10, 'maxdelta', np.abs(md).max())
os.makedirs(OUT, exist_ok=True)
q(np.c_[X0[:, 0], X0[:, 1] - floor, X0[:, 2]] * S, SC).tofile(f'{OUT}/pos.bin'); q(md * S, SC).tofile(f'{OUT}/morph.bin'); o.astype('u1').tofile(f'{OUT}/si.bin'); wq.astype('u1').tofile(f'{OUT}/sw.bin'); reg.astype('u1').tofile(f'{OUT}/reg.bin')
idx = np.concatenate([f + off[i] for i, f in enumerate(F)]).astype('<u4'); idx.tofile(f'{OUT}/idx.bin')
jj = j0.copy(); jj[:, 1] -= floor
json.dump(dict(n=len(X0), counts=counts, tris=[len(f) for f in F], scale=SC, morphs=[n for n, _ in MORPH], joints=(jj * S).round(4).tolist(), jm=(np.stack(mj) * S).round(4).tolist(), hem=round((hem - floor) * S, 4), height=round((X0[:, 1].max() - floor) * S, 4)), open(f'{OUT}/head.json', 'w'))
