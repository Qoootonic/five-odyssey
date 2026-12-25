# 公式サイトなどで調べた名簿（private/、Gitには入れない）から、本物に似た名前のチームデータを作る
#   python3 scripts/teams.py            src/data/teams.json（似た名前。公開してよい版）
# 能力値：Bリーグは今季の成績から計算。NBAは身長・ポジションと、主力選手につけた段階から作る（公式の数値ではない）
import base64, json, re, zlib, unicodedata, os
R = os.path.join(os.path.dirname(__file__), '..'); P = lambda f: json.load(open(f'{R}/private/{f}', encoding='utf8'))
src, mp, tiers = P('source.json'), P('map.json'), P('tiers.json')
h = lambda s, k='': zlib.crc32((s + k).encode())
clamp = lambda v, a=25, b=99: int(max(a, min(b, round(v))))

# ── 似た名前
ROWS = ['アイウエオ', 'カキクケコ', 'ガギグゲゴ', 'サシスセソ', 'ザジズゼゾ', 'タチツテト', 'ダヂヅデド', 'ナニヌネノ', 'ハヒフヘホ', 'バビブベボ', 'パピプペポ', 'マミムメモ', 'ラリルレロ']
AVOID = set('ヂヅ')
def kata(w):
    """1文字だけ、同じ行の別の音にする。小さい文字や伸ばす音の直前は避ける"""
    ok = [i for i, c in enumerate(w) if any(c in r for r in ROWS) and not (i + 1 < len(w) and w[i + 1] in 'ァィゥェォャュョッ')]
    if not ok: return w + 'ス'
    i = ok[h(w) % len(ok)] if len(ok) < 3 else ok[1 + h(w) % (len(ok) - 1)]
    r = next(r for r in ROWS if w[i] in r); k = r.index(w[i])
    for d in (1, -1, 2, -2, 3, -3):
        if 0 <= k + d < 5 and r[k + d] not in AVOID: return w[:i] + r[k + d] + w[i + 1:]
    return w
SUR = dict(zip('木田川河山村本藤井野島原沢中上下松林石岩小大高佐伊斎齋渡辺邊池谷崎西北南東金宮富長永安前水清青荒平津内吉加坂橋森竹岡星', '城多河川岡邑元東居乃嶋沢澤仲神霜杉森岩石大小鷹左井西西和部部沼屋岬東南北西銀富宮永長保真清水蒼新衡須打芳賀阪端林武丘月'))
GIV = dict(zip('太大優翔真樹輝健一二三郎介斗人也哉也弘裕祐雄勇拓智哲司志孝康洋海陸空亮良龍竜蓮剛修秀正成拳啓圭佑凌隼颯悠雅晃明光直俊彰賢謙将勝和雪', '大太悠祥慎季暉建市次参朗助都仁矢也矢広祐裕勇雄卓知徹史士高靖陽洋睦宙諒亮竜龍廉豪秋英将誠憲敬慶祐涼駿爽優将明晃晄尚敏章健兼翔克数幸'))
def kanji(w, m, tail):
    ch = [i for i, c in enumerate(w) if c in m]
    if ch: i = ch[-1] if tail else ch[0]; return w[:i] + m[w[i]] + w[i + 1:]
    if tail: e = next(c for c in '田川沢本村野'[h(w) % 6:] + '田川' if c != w[-1]); return (w[:-1] if len(w) > 1 else w) + e
    return w
isk = lambda s: re.fullmatch(r'[ァ-ヶー゠＝=.・\-]+', s)
def alias(n):
    n = re.sub(r'\s*[（(].*?[)）]\s*', '', n).strip()
    parts = re.split(r'([ 　・＝=]+)', n); out = []; words = [p for p in parts[::2] if p]
    if not all(isk(w) or not re.search(r'[一-龥]', w) for w in words):  # 漢字の名前：姓・名の順
        k = 0
        for i, p in enumerate(parts):
            if i % 2: out.append(' '); continue
            out.append(kata(p) if isk(p) else kanji(p, SUR if k == 0 else GIV, k == 0)); k += 1
        r = ''.join(out)
    else: r = ''.join(p if i % 2 else (kata(p) if re.search('[ァ-ヶ]', p) and len(p) > 1 else p) for i, p in enumerate(parts))
    return r if r != n else n + 'ス'

# ── 能力値
POS = {'PG': 1, 'SG': 2, 'SF': 3, 'PF': 4, 'C': 5}
KEYS = ['ins', 'mid', 'tri', 'ft', 'pas', 'hnd', 'def', 'stl', 'blk', 'reb', 'spd', 'jmp', 'sta']
#        1番から5番までの、総合力からの差
SHAPE = {1: [-4, 2, 3, 4, 9, 9, 0, 5, -28, -22, 8, -2, 4], 2: [-1, 3, 5, 4, 1, 4, 0, 3, -22, -16, 5, 2, 3], 3: [1, 1, 2, 0, -4, -2, 2, 1, -12, -6, 1, 3, 2], 4: [4, -2, -4, -4, -8, -11, 2, -5, 0, 5, -5, 3, 0], 5: [7, -9, -20, -10, -13, -22, 3, -10, 9, 10, -13, 2, -3]}
def base(o, pos, key): return {k: o + d + (h(key, k) % 9) - 4 for k, d in zip(KEYS, SHAPE[pos])}
# 主な選手の、髪型・ひげ・肌の色などのおおまかな特徴（写真は使わない）
LOOKS = {}
lkey = lambda k: re.sub(r'\s', '', k) if re.search('[ぁ-ヶ一-龥]', k) else unicodedata.normalize('NFKD', k).encode('ascii', 'ignore').decode().lower()
if os.path.exists(f'{R}/private/looks.txt'):
    for l in open(f'{R}/private/looks.txt', encoding='utf8'):
        if '=' in l and l[0] != '#': k, v = l.rsplit('=', 1); LOOKS[lkey(k)] = (v.strip().split(',') + ['', '', ''])[:7]
# 上書き：髪型・体つき・ひげの形・肌を、種類ごとに名前を並べて書く
OVER = [{}, {}, {}, {}]
if os.path.exists(f'{R}/private/looks2.txt'):
    sec = -1
    for l in open(f'{R}/private/looks2.txt', encoding='utf8'):
        if l[0] == '[': sec += 1
        elif '=' in l and l[0] != '#': k, v = l.strip().split('=', 1); OVER[sec].update({lkey(n): int(k) for n in v.split('|')})
FALLBACK = {0: [2, 6, 13, 12, 14, 5, 10, 16, 11, 1], 1: [2, 16, 13, 6, 1, 2, 16, 12, 10, 11], 2: [1, 12, 8, 5, 4, 7, 3, 9, 14, 0, 17], 3: [1, 12, 8, 4, 9, 7, 3, 0, 17, 14, 15]}
def dress(t):
    """同じチームの中で、髪型・ひげ・体つきの組み合わせが重ならないように決める。特徴が分かる選手を先に決める"""
    n = {}; seen = set()
    for p in sorted(t['players'], key=lambda p: '_k' not in p or p['_k'] is None):
        key, k = p.pop('_key'), p.pop('_k'); jp = p.pop('_jp'); s = p['skin']; big = p['pos'] in ('PF', 'C'); lk = lkey(key)
        if k: st, be, ba, fa = k
        else:
            L = FALLBACK[1 if jp else 0 if s <= 1 else 2 if s == 2 else 3]; st = OVER[0].get(lk); ba = int(h(key, 'band') % 100 < 9); fa = h(key, 'jaw') % 4
            if st is None: st = min(range(len(L)), key=lambda i: (n.get(L[i], 0) + i * .13 + (h(key, str(i)) % 100) / 60, i)); st = L[st]
            be = (.3 if h(key, 'be') % 100 < 22 else 0) if jp else 0 if h(key, 'be') % 100 < 30 else .35 + (h(key, 'bd') % 60) / 100
        st = OVER[0].get(lk, st); bt = OVER[2].get(lk, [1, 2, 4, 1, 2, 3][h(key, 'bt') % 6] if be else 0)
        bs = [-1, 0, 1, 2, 3, 0, 3, 1] if big else [-1, 0, 1, -2, 0, 1, -1, 3]; bu = OVER[1].get(lk, bs[h(key, 'bu') % 8]); i = 0
        while (st, bt, bu, s) in seen and i < 12:  # 重なったら、体つきかひげの形を変える
            i += 1
            if lk not in OVER[1]: bu = bs[(h(key, 'bu') + i) % 8]
            elif lk not in OVER[2]: be = be or .4; bt = [1, 2, 4, 3][i % 4]
        seen.add((st, bt, bu, s)); n[st] = n.get(st, 0) + 1; p['look'] = [st, round(be, 2), ba, fa, bu, bt]
used = set(); KNOWN = set()
def pack(no, name, pos, cm, r, key, jp):
    lk = lkey(key); KNOWN.add(lk); s = [OVER[3][lk]] if lk in OVER[3] else [0, 1, 1, 1] if jp else [0, 1, 2, 3, 4, 3, 4, 2] if re.search('[ァ-ヶ一-龥]', key) else [2, 3, 3, 4]
    d = dict(no=no, name=name, pos=pos, cm=cm, r=[clamp(r[k]) for k in KEYS], skin=s[h(key, 'skin') % len(s)], hair=h(key, 'hair') % 6)
    d |= dict(_key=key, _k=None, _jp=jp)
    if lk in LOOKS:
        used.add(lk); sk, st, be, ba, hc, fa, ht = LOOKS[lk]; d['cm'] = int(ht or cm); d['skin'] = int(sk); d['hair'] = int(hc or 0); d['_k'] = [int(st), float(be), int(ba), int(fa or 0)]  # 髪型、ひげ、ヘアバンド、輪郭
    return d
def label(p): return ['PG', 'SG', 'SF', 'PF', 'C'][p - 1]

teams = []; bad = []; own = {}  # own＝自分用データ（本物の名前）。private/ の中だけに書き出す
real = {re.sub(r'\s*\(.*', '', p['name']) for t in src['nba'] for p in t['players']} | {r[1] for c in src['bl'] for r in c['rows']}
def uniq(n, seen):
    a = alias(n)
    while a in real or a in seen: a += 'ス' if isk(a[-1]) else '也'
    seen.add(a); return a
clean = lambda e: re.sub(r'\s*\(.*', '', e)
norm = lambda e: unicodedata.normalize('NFKD', clean(e)).encode('ascii', 'ignore').decode().lower()
T = {k: {norm(x) for x in v} for k, v in tiers.items()}
for name, id, fake, short, code, conf, c1, c2 in mp['nba']:
    t = next(x for x in src['nba'] if x['name'] == name); ps = []; seen = set(); rn = {}; own[id] = dict(name=name, short=name.split('・')[-1], code=id.upper(), players=rn)
    for p in t['players']:
        e, cm = norm(p['en'] or p['name']), p['h'] or 200
        big = 'C' in p['pos']; g = p['pos'].startswith('G')
        pos = 5 if big and cm >= 206 else 4 if big else (1 if cm <= 191 else 2 if '/' not in p['pos'] or cm < 198 else 3) if g else (4 if cm >= 204 else 3)
        o = 93 if e in T['S'] else 87 if e in T['A'] else 80 if e in T['B'] else 69 + h(e) % 7
        r = base(o, pos, e)
        if e in T['3']: r['tri'] = max(r['tri'], 90 if e != 'stephen curry' else 99); r['ft'] = max(r['ft'], 86)
        if e in T['P']: r['pas'] = max(r['pas'], 92)
        if e in T['D']: r['def'] = max(r['def'], 91); r['stl'] += 6
        r['reb'] += (cm - 200) / 2; r['blk'] += (cm - 200) / 2
        fk = uniq(p['name'], seen); rn[fk] = clean(p['name']); ps.append(pack(p['no'], fk, label(pos), cm, r, e, False) | {'_o': o})
    teams.append(dict(id=id, league='NBA', conf={'E': '東', 'W': '西'}[conf], name=fake, short=short, code=code, c1=c1, c2=c2, players=ps))
f = lambda s: float(s.replace('%', '') or 0) if re.match(r'-?[\d.]+%?$', s) else 0.0
BASE = {'PREMIER': 57, 'ONE': 51, 'NEXT': 45}
for c in src['bl']:
    id, fake, short, code, c2 = mp['bl'][c['name']]; ps = []; seen = set(); rn = {}; own[id] = dict(name=c['name'], short=mp['bl_short'].get(c['name'], c['name']), code=code, players=rn)
    for r0 in c['rows']:
        if len(r0) < 33: bad.append((c['name'], r0[:3])); continue
        no, nm, pos = r0[0], r0[1], r0[4]
        v = [f(x) for x in r0]; mn, ppg, p2, a3, p3, fta, ft, orb, reb, ast, to, st, bl, eff = v[7], v[8], v[14], v[16], v[17], v[19], v[20], v[21], v[23], v[24], v[25], v[26], v[27], v[31]
        mins = float(r0[7].split(':')[0]) if ':' in r0[7] else mn
        l = [POS[x] for x in re.split('/', pos) if x in POS] or [3]; ps_ = max(l) if reb > 6 or bl > .8 else min(l)
        k36 = 30 / max(mins, 6); conf = min(1, mins * v[5] / 200)  # 出場が少ない選手は平均に寄せる
        b = BASE[c['lg']]; o = b + min(19, eff * .85) + min(5, mins / 6)
        r = base(o, ps_, nm); mix = lambda k, x: r.__setitem__(k, r[k] * (1 - .6 * conf) + x * .6 * conf)
        top = b + 24
        if a3 > .8: mix('tri', b + (p3 - 28) * 1.7 + min(10, a3 * 1.6))
        elif v[5] > 5: r['tri'] = min(r['tri'], b - 16)
        if fta > .5: mix('ft', ft)
        mix('ins', b - 2 + (p2 - 45) * .8 + ppg * k36 * .5); mix('pas', min(top, b - 6 + ast * k36 * 4)); mix('reb', min(top + 6, b - 14 + reb * k36 * 3.4)); mix('stl', min(top, b - 6 + st * k36 * 12)); mix('blk', min(top + 4, b - 20 + bl * k36 * 22))
        jp = bool(re.search('[一-龥]', nm)); cm = [181, 188, 194, 199, 205][ps_ - 1] + (0 if jp else 5) + h(nm, 'cm') % 7 - 3
        fk = uniq(nm, seen); rn[fk] = nm; ps.append(pack(no, fk, label(ps_), cm, r, nm, jp) | {'_o': o})
    teams.append(dict(id=id, league=c['lg'], conf=c['sec'].replace('地区', ''), name=fake, short=short, code=code, c1=c['color'].lower(), c2=c2, players=ps))
def lineup(t):
    """総合力の高い順に、5つのポジションへ割り振る"""
    ps = sorted(t['players'], key=lambda p: -p['_o'])
    t['players'] = ps; five = ps[:5]
    for want in (4, 5):  # 大きい選手を最低2人
        n = sum(p['pos'] in ('PF', 'C') for p in five)
        if n < 2:
            q = next((p for p in ps[5:] if p not in five and p['pos'] in ('PF', 'C')), None); w = [p for p in five if p['pos'] not in ('PF', 'C')]
            if q and w: five.remove(w[-1]); five.append(q)
    if not any(p['pos'] in ('PG', 'SG') for p in five):
        q = next((p for p in ps if p not in five and p['pos'] in ('PG', 'SG')), None)
        if q: five.pop(); five.append(q)
    five.sort(key=lambda p: (POS[p['pos']], p['cm']))
    t['players'] = five + [p for p in ps if p not in five]
    for p in t['players']: p.pop('_o', None)
for t in teams: lineup(t); dress(t)
assert len({t['id'] for t in teams}) == len(teams) and len({t['code'] for t in teams}) == len(teams)
for t in teams: assert len(t['players']) >= 9, (t['name'], len(t['players']))
for t in teams:
    for p in t['players']: assert p['name'] not in real, p
with open(f'{R}/src/data/teams.json', 'w', encoding='utf8') as o: o.write('[\n' + ',\n'.join(json.dumps(t, ensure_ascii=False, separators=(',', ':')) for t in teams) + '\n]\n')
print('特徴を付けた選手', len(used), '名簿にいない', sorted(set(LOOKS) - used), '上書きの名前ちがい', sorted(k for o in OVER for k in o if k not in KNOWN))
print(len(teams), sum(len(t['players']) for t in teams), '読めなかった行', bad[:5])
# 自分用データ。private/emblems/<NBAチームのid>.svg か .png があれば、エンブレムも入れる
n = 0
for t in teams:
    for ext, mime in (('svg', 'svg+xml'), ('png', 'png')):
        f = f"{R}/private/emblems/{t['id']}.{ext}"
        if t['league'] == 'NBA' and 'logo' not in own[t['id']] and os.path.exists(f): own[t['id']]['logo'] = f'data:image/{mime};base64,' + base64.b64encode(open(f, 'rb').read()).decode(); n += 1
with open(f'{R}/private/five-odyssey-own.json', 'w', encoding='utf8') as o: json.dump({'format': 'five-odyssey-own-1', 'teams': own}, o, ensure_ascii=False, separators=(',', ':'))
print('自分用データ', len(own), 'チーム', sum(len(t['players']) for t in own.values()), '人 エンブレム', n)
