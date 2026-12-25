/** 効果音と歓声。録音は使わず、すべて計算で作る */
export type Sfx = 'dribble' | 'pass' | 'catch' | 'squeak' | 'swish' | 'rim' | 'board' | 'dunk' | 'block' | 'whistle' | 'whistleLong' | 'buzzer' | 'shotclock' | 'tick' | 'ok' | 'perfect' | 'cheer' | 'groan' | 'crowd';
const TAU = Math.PI * 2;

export function synth(name: Sfx, rate: number): Float32Array<ArrayBuffer>[] {
  let seed = 7;
  for (const c of name) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  const make = (sec: number, f: (t: number, i: number) => number) => { const o = new Float32Array(Math.round(sec * rate)); for (let i = 0; i < o.length; i++) o[i] = f(i / rate, i); return o; };
  /** 1つの山を持つ帯域通過フィルター */
  const band = (hz: number, q: number) => {
    const w = (TAU * hz) / rate, a = Math.sin(w) / (2 * q), c = Math.cos(w); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    return (x: number) => { const y = (a * (x - x2) + 2 * c * y1 - (1 - a) * y2) / (1 + a); x2 = x1; x1 = x; y2 = y1; y1 = y; return y; };
  };
  const blow = (sec: number, at = 0) => (t: number) => { // 玉の入った笛
    const u = t - at;
    if (u < 0 || u > sec) return 0;
    const e = Math.min(1, u / 0.012) * Math.min(1, (sec - u) / 0.05), trill = Math.sin(TAU * 38 * u);
    return e * (0.55 + 0.35 * trill) * (Math.sin(TAU * 2750 * u + 0.9 * trill) * 0.5 + Math.sin(TAU * 3080 * u - 0.7 * trill) * 0.3 + rnd() * 0.07);
  };
  switch (name) {
    // 床で弾むボール：低い胴鳴りと、革の短い当たり
    case 'dribble': { const b = band(520, 0.9); return [make(0.2, (t) => Math.sin(TAU * 88 * t + 5 * (1 - Math.exp(-t * 60))) * Math.exp(-t * 26) * 0.9 + b(rnd()) * Math.exp(-t * 110) * 1.1)]; }
    case 'pass': { const b = band(1400, 0.8); return [make(0.16, (t) => b(rnd()) * Math.min(1, t / 0.03) * Math.exp(-t * 26) * 0.8)]; }
    case 'catch': { const b = band(780, 1); return [make(0.1, (t) => b(rnd()) * Math.exp(-t * 60) * 1.9 + Math.sin(TAU * 150 * t) * Math.exp(-t * 60) * 0.4)]; }
    case 'squeak': return [make(0.13, (t) => Math.sin(TAU * (1900 * t + 2600 * t * t) + 1.5 * Math.sin(TAU * 170 * t)) * Math.sin((Math.PI * t) / 0.13) * 0.3)];
    // 網を抜ける音：高い擦れの後に、糸が跳ね返る
    case 'swish': { const b = band(4200, 0.6), c = band(2100, 0.8); return [make(0.5, (t) => { const n = rnd(); return b(n) * Math.min(1, t / 0.015) * Math.exp(-t * 11) * 1.1 + c(n) * (t > 0.09 ? Math.exp(-(t - 0.09) * 16) * 0.8 : 0); })]; }
    case 'rim': return [make(0.6, (t) => [412, 973, 1610, 2480].reduce((v, f, i) => v + Math.sin(TAU * f * t) * Math.exp(-t * (9 + i * 6)) * (0.42 / (i + 1)), 0) + rnd() * Math.exp(-t * 190) * 0.4)];
    case 'board': { const b = band(310, 1.2); return [make(0.3, (t) => b(rnd()) * Math.exp(-t * 30) * 1.8 + Math.sin(TAU * 176 * t) * Math.exp(-t * 21) * 0.6)]; }
    // ダンク：リングのきしみと、台全体が揺れる低い音
    case 'dunk': { const b = band(2600, 0.7); return [make(1.1, (t) => Math.sin(TAU * 54 * t + 8 * (1 - Math.exp(-t * 30))) * Math.exp(-t * 7) * 0.9 + [338, 797, 1330].reduce((v, f, i) => v + Math.sin(TAU * f * t * (1 + 0.004 * Math.sin(TAU * 11 * t))) * Math.exp(-t * (5 + i * 3)) * (0.34 / (i + 1)), 0) + b(rnd()) * Math.exp(-t * 14) * 0.7)]; }
    case 'block': { const b = band(640, 0.8); return [make(0.2, (t) => b(rnd()) * Math.exp(-t * 34) * 2.4 + Math.sin(TAU * 110 * t) * Math.exp(-t * 30) * 0.6)]; }
    // アリーナのブザー：濁った低い和音
    case 'buzzer': case 'shotclock': { const sec = name === 'buzzer' ? 1.5 : 0.7, f = name === 'buzzer' ? 233 : 311; return [make(sec, (t) => { let v = 0; for (let k = 1; k < 12; k += 1) v += Math.sin(TAU * f * k * t) / k + Math.sin(TAU * f * 1.012 * k * t) / k; return Math.tanh(v * 0.7) * 0.42 * Math.min(1, t / 0.01) * Math.min(1, (sec - t) / 0.04); })]; }
    case 'perfect': return [make(0.35, (t) => [1047, 1568, 2093].reduce((v, f, i) => v + (t > i * 0.04 ? Math.sin(TAU * f * t) * Math.exp(-(t - i * 0.04) * 13) : 0), 0) * 0.22)];
    case 'whistle': return [make(0.42, blow(0.38))];
    case 'whistleLong': return [make(0.95, blow(0.9))];
    case 'tick': return [make(0.035, (t) => Math.sin(TAU * 1250 * t) * Math.exp(-t * 130) * 0.5)];
    case 'ok': return [make(0.14, (t) => (Math.sin(TAU * 784 * t) * Math.exp(-t * 30) + (t > 0.045 ? Math.sin(TAU * 1175 * t) * Math.exp(-(t - 0.045) * 30) : 0)) * 0.4)];
    default: { // 大勢の声：母音の響きを持つざわめきを、ゆっくり揺らして重ねる
      const sec = name === 'crowd' ? 8 : name === 'cheer' ? 5 : 2.4, n = Math.round(sec * rate), fade = Math.round(0.8 * rate);
      return [0, 1].map(() => {
        const f = name === 'groan' ? [330, 560, 1050] : name === 'cheer' ? [620, 1080, 2300] : [430, 820, 1700];
        const bands = f.map((h) => band(h * (1 + rnd() * 0.05), 1.5)), low = band(190, 0.6);
        const waves = Array.from({ length: 7 }, () => ({ f: Math.max(1, Math.round((0.6 + Math.abs(rnd()) * 3) * sec)) / sec, p: rnd() * Math.PI, a: 0.05 + Math.abs(rnd()) * 0.05 }));
        const raw = make(sec + (name === 'crowd' ? 0.8 : 0), (t) => {
          const x = rnd(); let v = low(x) * 0.5;
          bands.forEach((b, i) => { v += b(x) * [1, 0.75, 0.4][i]; });
          const e = name === 'crowd' ? 1 : name === 'cheer' ? Math.min(1, t / 0.18) * Math.min(1, ((sec - t) / 3) ** 1.5) : Math.min(1, t / 0.12) * Math.exp(-t * 1.7) * Math.min(1, (sec - t) / 0.3);
          return v * e * (1 + waves.reduce((s, w) => s + Math.sin(TAU * w.f * t + w.p) * w.a, 0));
        });
        if (name !== 'crowd') return raw;
        const o = raw.slice(0, n); // 終わりを頭に重ねて、つなぎ目を消す
        for (let i = 0; i < fade; i++) { const k = i / fade; o[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k); }
        return o;
      });
    }
  }
}
