import { TEAMS } from '../data/teams.ts';
import * as K from '../modes/club.ts';
import type { Club, CP } from '../modes/club.ts';
import { alive, type Comp } from '../modes/comp.ts';
import { dropComp, dropMid, loadClub, loadMid, saveClub } from '../save.ts';
import { saveSettings, settings } from '../settings.ts';
import type { Match } from '../sim/match.ts';
import { STATS, type SkillId, type TeamData } from '../sim/types.ts';
import { bracketView, leaderView, schedule, standings } from './comp.ts';
import { esc, type Nav } from './dom.ts';

type H = Record<string, () => void>;
export interface ClubDeps {
  ui: Nav; title: () => void; ask: (q: string, note: string, yes: string, ok: () => void, no: () => void) => void;
  choice: <T extends string>(h: H, id: string, label: string, now: T, opts: [T, string][], set: (v: T) => void) => string;
  minRow: (h: H, now: number, l: number[], set: (v: number) => void, back: () => void) => string;
  crest: (t: TeamData) => string; roster: () => TeamData[]; pickTeam: (now: TeamData, ok: (t: TeamData) => void, back: () => void) => void; start: () => string;
  play: (c: Club, m: Match | null, team: (id: string) => TeamData) => void;
  /** 自動で決めて、ハイライトを見せる */
  watch: (c: Club, m: Match | null, team: (id: string) => TeamData) => void;
}
const btn = (id: string, n: string, cls = '', off = false) => `<button class="btn ${cls}" data-nav="${id}" ${off ? 'disabled' : ''}><span>${n}</span></button>`;
/** 億円の数を読みやすく */
export const yen = (v: number) => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return a >= 1 ? `${s}${a >= 100 ? Math.round(a) : a.toFixed(1)}億円` : `${s}${Math.round(a * 100) * 100}万円`; };
const LABEL: Record<(typeof STATS)[number], string> = { ins: 'ゴール下', mid: '中距離', tri: '3ポイント', ft: 'フリースロー', pas: 'パス', hnd: 'ドリブル', def: '守備', stl: 'スティール', blk: 'ブロック', reb: 'リバウンド', spd: '速さ', jmp: 'ジャンプ', sta: '持久力' };
const SKILL: [SkillId, string][] = [['easy', '弱い'], ['normal', '普通'], ['hard', '強い']];
const room = (d: number) => (d >= 7 ? '◎' : d >= 3 ? '○' : d >= 1 ? '△' : '−');

/** 経営モードの画面 */
export class ClubUI {
  private d: ClubDeps; private c: Club | null = null; private tab = 'home'; private sub = 'fa'; private gsub = 'tbl'; private moving = 0; private you = ''; private give: number[] = []; private get: number[] = []; private yrs = 2; private sort = 'ovr';
  private set = { me: '', n: 8, laps: 2 as 1 | 2, min: 1 };
  constructor(d: ClubDeps) { this.d = d; }
  private show(html: string, h: H, back: () => void, first?: string) { this.d.ui.show(html, h, back, first); }
  private name(p: CP) { return K.nameOf(p, this.d.roster()); }
  private base(id: string) { return this.d.roster().find((t) => t.id === id)!; }
  private key(k: string) { const c = this.c!, p = Object.values(c.ps).find((q) => q.n === k); if (p) return this.name(p); for (const t of this.d.roster()) { const q = t.players.find((x) => (x.key ?? x.name) === k); if (q) return q.name; } return k; }
  private text(s: string) { return esc(s.replace(/«([^|»]*)\|([^»]*)»/g, (_, src: string, n: string) => K.nameOf({ src, n } as CP, this.d.roster()))); }
  /** 今の名簿のチーム */
  private teams() { const c = this.c!, m = new Map<string, TeamData>(); return (id: string) => { let t = m.get(id); if (!t) m.set(id, t = c.sq[id] ? K.teamData(c, id, this.d.roster()) : this.base(id)); return t; }; }
  private mid(): Match | null { const c = this.c!; if (c.phase !== 'season' || !c.comp || !K.next(c)) return null; const T = this.teams(); return loadMid(c.comp, c.teams.map(T), 'club'); }
  menu() { this.c = loadClub(); this.moving = 0; if (this.c) this.view(); else this.setup(); }
  /** 変えて、保存して、描き直す */
  private act(f: (c: Club) => void, then: () => void = () => this.view()) { const c = this.c!; f(c); if (saveClub(c)) then(); else this.d.ask('保存できませんでした', '端末の空きを確かめてください。このまま閉じると、進めた分が消えます。', 'わかりました', then, then); }

  // ───────── 始める
  private setup() {
    const s = this.set, h: H = { back: this.d.title }, re = () => this.setup(); s.me ||= this.d.start(); const my = this.base(s.me), lg = K.leagueOf(my.league), all = TEAMS.filter((t) => K.leagueOf(t.league) === lg).length, sizes = [...new Set([8, 16, all - (all % 2)])].filter((n) => n <= all); if (!sizes.includes(s.n)) s.n = 8;
    h.me = () => this.d.pickTeam(my, (t) => { s.me = t.id; re(); }, re); h.go = () => { dropComp('club'); this.c = K.newClub({ me: s.me, n: s.n, min: s.min, seed: (Math.random() * 1e9) | 0 }); this.c.laps = s.laps; this.tab = 'home'; this.act(() => {}); };
    this.show(`<section class="screen over csetup"><div class="head"><h2>経営モード</h2><span class="grow"></span><small>1年に${(s.n - 1) * s.laps}試合＋プレーオフ</small></div><div class="panel conf"><p>チームを任され、年俸の上限の中で強くしていきます。試合は自分で遊んでも、自動で決めてハイライトだけ見てもかまいません。</p><div class="row"><span class="lab">チーム</span>${btn('me', `<span class="mine">${this.d.crest(my)}${esc(my.name)}</span>`)}</div>
      ${this.d.choice(h, 'n', 'チームの数', String(s.n), sizes.map((n) => [String(n), String(n)]), (v) => { s.n = +v; if (s.n > 8) s.laps = 1; re(); })}${this.d.choice(h, 'laps', '対戦', String(s.laps), [['1', '1回ずつ'], ['2', '2回ずつ']], (v) => { s.laps = v === '2' ? 2 : 1; re(); })}
      ${this.d.minRow(h, s.min, [1, 3, 5, 10], (v) => { s.min = v; re(); }, re)}${this.d.choice(h, 'skill', '相手の強さ', settings.skill, SKILL, (v) => { settings.skill = v; saveSettings(); re(); })}
      <p>お金、年齢、契約はこのゲームのための設定で、本物とは関係ありません。</p></div><div class="row">${btn('back', 'もどる')}${btn('go', 'この内容で始める', 'primary')}</div></section>`, h, this.d.title, document.querySelector('.csetup') ? undefined : 'go');
  }

  // ───────── 本体
  private view() {
    const c = this.c!, h: H = { back: this.d.title }, mid = this.mid(), T = this.teams(), L = { team: T, crest: this.d.crest }, tabs = [['home', '本部'], ['sq', '選手'], ['mk', '移籍'], ['game', '順位と日程'], ['fac', '運営'], ['hist', '記録']];
    for (const [t] of tabs) h[`t-${t}`] = () => { this.tab = t; this.moving = 0; this.view(); document.querySelector('.clubv .body')?.scrollTo(0, 0); };
    const pay = K.payroll(c), over = pay > K.cap(c), chips = `<div class="chips"><b>${this.d.crest(T(c.me))}${esc(T(c.me).short)}　${c.year}年目</b><span>資金 <b class="${c.cash < 0 ? 'bad' : ''}">${yen(c.cash)}</b></span><span>年俸 <b class="${over ? 'bad' : ''}">${yen(pay)}</b> ／ 上限 ${yen(K.cap(c))}</span><span>人気 <b>${Math.round(c.fan)}</b></span><span>信頼 <b class="${c.trust < 25 ? 'bad' : ''}">${c.trust}</b></span></div>`;
    const cur = this.tab, body = cur === 'sq' ? this.squad(h) : cur === 'mk' ? this.market(h, !!mid) : cur === 'game' ? this.games(h, L) : cur === 'fac' ? this.office(h) : cur === 'hist' ? this.history() : this.home(h, !!mid), top = this.top(h, mid, T), old = document.querySelector('.clubv .body'), at = old ? [old.scrollLeft, old.scrollTop] : [0, 0];
    this.show(`<section class="screen over compv clubv"><div class="head"><span class="row">${tabs.map(([t, l]) => btn(`t-${t}`, l, t === cur ? 'on' : '')).join('')}</span><span class="grow"></span>${btn('back', 'もどる')}</div>${chips}${top}<div class="body">${body}</div></section>`, h, this.d.title, document.querySelector('.clubv') ? undefined : h.go ? 'go' : 't-home');
    document.querySelector('.clubv .body')?.scrollTo(at[0], at[1]);
  }
  /** 上の帯。今の時期に次にすること */
  private top(h: H, mid: Match | null, T: (id: string) => TeamData) {
    const c = this.c!, bar = (t: string, note: string, b: string) => `<div class="nextg"><b>${t}</b><small>${note}</small><div class="row">${b}</div></div>`;
    if (c.phase === 'pre') { const no = K.cannotStart(c); h.go = () => { const go = () => this.act((q) => { K.startSeason(q, q.laps); this.tab = 'home'; }); if (K.payroll(c) > K.cap(c)) this.d.ask('年俸が上限を超えています', `このまま始めると、シーズンの終わりに、超えた分の1.5倍の税がかかります（今なら${yen(K.forecast(c).tax)}）。`, '始める', go, () => this.view()); else go(); }; return bar('シーズンの準備', no || `選手を入れ替えられます。今年の目標は${K.goalNow(c)}位以内です。`, btn('go', 'シーズンを始める', 'primary', !!no)); }
    if (c.phase === 'season') {
      const n = K.next(c), q = c.comp!; if (n) { h.auto = () => { if (c.sq[c.me].length < 5) return; this.d.watch(c, mid, T); }; h.go = () => { if (c.sq[c.me].length < 5) return; this.d.play(c, mid, T); }; const s = (id: string) => `${this.d.crest(T(id))}<span>${esc(T(id).short)}</span>`; return `<div class="nextg"><div class="vsn">${s(n.home)}<b>対</b>${s(n.away)}</div><small>${n.name}　${n.note}　${n.home === c.me ? '自分のコート' : '相手のコート'}　目標${c.goal}位以内</small><div class="row">${btn('auto', '自動で決める')}${btn('go', mid ? '試合の続きから' : '試合へ', 'primary')}</div></div>`; }
      h.go = () => this.act((k) => K.rush(k, false)); return bar(alive(q) ? '相手の組が終わるのを待っています' : 'プレーオフが続いています', '自分の試合は、もうありません。', btn('go', '最後まで進める', 'primary'));
    }
    if (c.phase === 'sum') { h.go = () => this.act((k) => { K.toSummer(k); this.tab = 'home'; }); const s = c.sum, x = c.hist[0]; return `<div class="champ">${this.d.crest(T(x.champ))}<div><b>優勝　${esc(T(x.champ).name)}</b><p>あなた　${x.rank}位${x.res === `${x.rank}位` ? '' : `・${x.res}`}（目標${c.goal}位）　収支 ${yen(x.profit)}　信頼 ${s && s.trust >= 0 ? '+' : ''}${s?.trust ?? 0}</p></div><span class="grow"></span>${btn('go', '次へ', 'primary')}</div>`; }
    if (c.phase === 'renew') { h.go = () => { const go = () => this.act((k) => { K.toDraft(k); K.draftOn(k); this.tab = 'home'; }); if (c.exp.length) this.d.ask(`更新していない${c.exp.length}人と別れますか？`, 'その選手は、よそのチームと交渉できるようになります。', 'ドラフトへ進む', go, () => this.view()); else go(); }; return bar('契約の更新', c.exp.length ? `契約が切れる選手が${c.exp.length}人います。` : '更新は終わりました。', btn('go', 'ドラフトへ', 'primary')); }
    if (c.phase === 'draft') { if (!K.turn(c)) { h.go = () => this.act((k) => { K.toPre(k); this.tab = 'mk'; this.sub = 'fa'; }); return bar('ドラフト終了', '次は、自由契約の選手との交渉です。', btn('go', '来季の準備へ', 'primary')); } h.go = () => this.act((k) => { K.draftPick(k, K.draftBest(k)[0].id); K.draftOn(k); }); return bar(`全体${c.draft!.at + 1}番目の指名`, 'あなたの番です。選手を押すと、くわしく見られます。', btn('go', 'おまかせで指名', 'primary')); }
    return bar('解任されました', '信頼がなくなりました。声をかけてくれたチームから選べます。', K.offers(c).map((t, i) => { h[`job${i}`] = () => this.act((k) => { K.takeJob(k, t); this.tab = 'home'; }); return btn(`job${i}`, `<span class="mine">${this.d.crest(T(t))}${esc(T(t).short)}</span>`); }).join(''));
  }
  private row(h: H, p: CP, tag: string, cols: string[], open: () => void, cls = '') { const id = `p-${p.id}`; h[id] = open; return `<button class="pl ${cls}" data-nav="${id}"><i>${tag}</i><b>${p.pos}</b><strong>${esc(this.name(p))}</strong>${cols.map((x) => `<span>${x}</span>`).join('')}</button>`; }
  private headRow(cols: string[], name = '選手') { return `<div class="pl hd"><i></i><b></b><strong>${name}</strong>${cols.map((x) => `<span>${x}</span>`).join('')}</div>`; }
  private home(h: H, mid: boolean) {
    const c = this.c!; if (c.phase === 'renew') {
      const left = K.cap(c) - K.kept(c); return `<p>残る選手の年俸は${yen(K.kept(c))}です。上限まで<b class="${left < 0 ? 'bad' : ''}">${yen(left)}</b>。更新だけは上限を2割まで超えられますが、超えた分には税がかかります。</p>${c.exp.length ? this.headRow(['年齢', '総合', '伸び', '今の年俸', '希望']) + c.exp.map((i) => c.ps[i]).sort((a, b) => K.ovr(b) - K.ovr(a)).map((p) => this.row(h, p, '', [`${p.age}歳`, `<b>${K.ovr(p)}</b>`, room(p.pot - K.ovr(p)), yen(p.sal), yen(K.renewAsk(c, p))], () => this.player(p))).join('') : ''}`;
    }
    if (c.phase === 'draft') { const d = c.draft!, log = d.log.slice(-10).reverse().map(([t, i], k) => `<span>${d.log.length - k}位　${esc(this.base(t).short)}　${c.ps[i] ? esc(this.name(c.ps[i])) : ''}</span>`).join(''); return `${K.turn(c) ? `${this.headRow(['年齢', '身長', '今の力', '将来'], '候補（スカウトの見立て）')}${K.draftBest(c).slice(0, 30).map((p) => { const [a, b] = K.seen(p); return this.row(h, p, '', [`${p.age}歳`, `${p.cm}cm`, `<b>${a}</b>`, `<b>${b}</b>`], () => this.player(p)); }).join('')}` : ''}${log ? `<h3>指名の結果</h3><div class="log">${log}</div>` : ''}`; }
    const f = K.forecast(c); if (c.phase === 'season') { h.rl = () => this.d.ask('リーグ戦の終わりまで進めますか？', '自分の試合も、自動で決まります。', '進める', () => { dropMid('club'); this.act((k) => K.rush(k, true)); }, () => this.view()); }
    h.skill = () => { settings.skill = SKILL[(SKILL.findIndex((s) => s[0] === settings.skill) + 1) % 3][0]; saveSettings(); this.view(); }; h.fresh = () => this.d.ask('経営を最初から始めますか？', '今の記録は消えます。', '最初から始める', () => { dropComp('club'); this.c = null; this.setup(); }, () => this.view());
    const last = K.mine(c).slice(-5).reverse(), T = (id: string) => this.base(id);
    return `<div class="two2"><div><h3>お知らせ</h3><div class="log">${c.news.slice(0, 8).map((s) => `<span>${this.text(s)}</span>`).join('')}</div>${last.length ? `<h3>最近の試合</h3><div class="log">${last.map((m) => `<span>${m.s[0] > m.s[1] ? '○' : '●'} ${m.s[0]} - ${m.s[1]}　${esc(T(m.opp).short)}${m.home ? '' : '（相手のコート）'}</span>`).join('')}</div>` : ''}</div><div><h3>1年の見通し</h3><table class="ctb"><tbody>${[['入場料とグッズ', f.gate], ['スポンサーと分配金', f.sponsor], ['選手の年俸', -f.pay], ['施設の維持', -f.up], ...(f.tax ? [['上限を超えた分の税', -f.tax]] : []), ['差し引き', f.net]].map(([n, v]) => `<tr><th>${n}</th><td>${yen(v as number)}</td></tr>`).join('')}</tbody></table>
      <div class="menu etc">${c.phase === 'season' && c.comp!.phase === 'league' ? btn('rl', 'リーグ戦の終わりまで進める') : ''}${btn('skill', `相手の強さ：${SKILL.find((s) => s[0] === settings.skill)![1]}`, '', mid)}${btn('fresh', '最初から始める')}</div></div></div>`;
  }
  private gp(p: CP) { const c = this.c!; for (const t of c.teams) { const s = c.comp?.stats[`${t}|${p.n}`]; if (s && c.sq[t].includes(p.id)) return s; } return null; }
  private squad(h: H) {
    const c = this.c!, l = K.squadOf(c, c.me); h.best = () => this.act((k) => K.arrange(k, k.me)); h.stop = () => { this.moving = 0; this.view(); };
    return `<div class="row">${this.moving ? `<b>入れ替える相手を選んでください</b>${btn('stop', 'やめる')}` : `<small>上の5人が先発、9人目までが主な控えです。　チームの総合 <b>${K.power(c, c.me)}</b>（${K.rankOfPower(c)}番目）</small>${btn('best', 'おまかせで並べる')}`}</div>${this.headRow(['年齢', '総合', '伸び', '年俸', '契約', '得点'])}${l.map((p, i) => { const s = this.gp(p); return this.row(h, p, i < 5 ? '先発' : i < 9 ? '控え' : '', [`${p.age}歳`, `<b>${K.ovr(p)}</b>`, room(p.pot - K.ovr(p)), yen(p.sal), p.yrs ? `${p.yrs}年` : '切れ', s ? (s[1] / s[0]).toFixed(1) : '-'], () => { if (this.moving) { const a = this.moving; this.moving = 0; this.act((k) => K.swap(k, a, p.id)); } else this.player(p); }, `${i === 4 || i === 8 ? 'cut' : ''} ${p.id === this.moving ? 'sel' : ''}`); }).join('')}`;
  }
  private market(h: H, mid: boolean) {
    const c = this.c!; h['s-fa'] = () => { this.sub = 'fa'; this.view(); }; h['s-tr'] = () => { this.sub = 'tr'; this.view(); }; const head = `<div class="row">${btn('s-fa', '自由契約の選手', this.sub === 'fa' ? 'on' : '')}${btn('s-tr', '選手の交換', this.sub === 'tr' ? 'on' : '')}`;
    if (mid) return `${head}</div><p>途中の試合があります。終わらせてから入れ替えてください。</p>`; if (!K.open(c)) return `${head}</div><p>今は入れ替えの期間ではありません。シーズンの準備中と、リーグ戦の7割までの間にできます。</p>`;
    if (this.sub === 'fa') {
      const by: Record<string, (p: CP) => number> = { ovr: (p) => -K.ovr(p), ask: (p) => K.ask(c, p), age: (p) => p.age }; for (const k in by) h[`o-${k}`] = () => { this.sort = k; this.view(); }; const l = c.fa.map((i) => c.ps[i]).sort((a, b) => by[this.sort](a) - by[this.sort](b) || K.ovr(b) - K.ovr(a));
      return `${head}<span class="grow"></span>${[['ovr', '総合順'], ['ask', '安い順'], ['age', '若い順']].map(([k, n]) => btn(`o-${k}`, n, k === this.sort ? 'on' : '')).join('')}</div>${this.headRow(['年齢', '総合', '伸び', '希望', '見込み'])}${l.map((p) => { const ch = K.chance(c, p); return this.row(h, p, '', [`${p.age}歳`, `<b>${K.ovr(p)}</b>`, room(p.pot - K.ovr(p)), yen(K.ask(c, p)), ch ? (ch > 0.85 ? '◎' : ch > 0.55 ? '○' : '△') : '×'], () => this.player(p), K.whyNot(c, p) ? 'dim' : ''); }).join('')}`;
    }
    const T = this.teams(); if (!c.teams.includes(this.you) || this.you === c.me) { this.you = c.teams.find((t) => t !== c.me)!; } this.give = this.give.filter((i) => c.sq[c.me].includes(i)); this.get = this.get.filter((i) => c.sq[this.you].includes(i)); const others = c.teams.filter((t) => t !== c.me), turn = (d: number) => () => { this.you = others[(others.indexOf(this.you) + d + others.length) % others.length]; this.get = []; this.view(); }; h.prev = turn(-1); h.nxt = turn(1);
    const j = K.judge(c, this.you, this.give, this.get), col = (id: string, l: number[], k: string) => `<div><h3>${this.d.crest(T(id))}${esc(T(id).short)}<small>年俸 ${yen(K.payroll(c, id))}</small></h3>${K.squadOf(c, id).sort((a, b) => K.ovr(b) - K.ovr(a)).map((p) => { h[`${k}-${p.id}`] = () => { const i = l.indexOf(p.id); if (i >= 0) l.splice(i, 1); else { if (l.length >= 3) l.shift(); l.push(p.id); } this.view(); }; return `<button class="pl t ${l.includes(p.id) ? 'sel' : ''}" data-nav="${k}-${p.id}"><b>${p.pos}</b><strong>${esc(this.name(p))}</strong><span>${p.age}歳</span><span><b>${K.ovr(p)}</b></span><span class="up">${room(p.pot - K.ovr(p))}</span><span>${yen(p.sal)}・${p.yrs}年</span></button>`; }).join('')}</div>`;
    h.deal = () => this.d.ask('この交換を行いますか？', `出す：${this.give.map((i) => esc(this.name(c.ps[i]))).join('、')}<br>もらう：${this.get.map((i) => esc(this.name(c.ps[i]))).join('、')}`, '交換する', () => this.act((k) => { if (K.trade(k, this.you, this.give, this.get)) { this.give = []; this.get = []; } }), () => this.view());
    return `${head}<span class="grow"></span>${btn('prev', '← 前のチーム')}${btn('nxt', '次のチーム →')}</div><div class="deal"><span>${j.why}</span><i style="--v:${Math.min(100, (j.rate / 1.08) * 100)}%" class="${j.ok ? 'ok' : ''}"></i>${btn('deal', '交換する', 'primary', !j.ok)}</div><small>どちらも3人まで選べます。相手は、能力、若さ、割安な契約を見て決めます。</small><div class="two2">${col(c.me, this.give, 'g')}${col(this.you, this.get, 'r')}</div>`;
  }
  private games(h: H, L: { team: (id: string) => TeamData; crest: (t: TeamData) => string }) {
    const c = this.c!, q = c.comp; if (!q) { const l = [...c.teams].sort((a, b) => K.power(c, b) - K.power(c, a)); return `<h3>今のチームの強さ</h3><table class="ctb"><thead><tr><th>チーム</th><td>総合</td><td>年俸</td></tr></thead><tbody>${l.map((t, i) => `<tr class="${t === c.me ? 'mineq' : ''}"><th>${i + 1}　${L.crest(L.team(t))}${esc(L.team(t).name)}</th><td>${K.power(c, t)}</td><td>${yen(K.payroll(c, t))}</td></tr>`).join('')}</tbody></table>`; }
    const V: [string, string, (q: Comp) => string][] = [['tbl', '順位表', (x) => standings(x, L)], ['ko', 'プレーオフ', (x) => bracketView(x, L)], ['day', '日程と結果', (x) => schedule(x, L)], ['lead', '選手の成績', (x) => leaderView(x, L)]]; for (const [k] of V) h[`g-${k}`] = () => { this.gsub = k; this.view(); };
    return `<div class="row">${V.map(([k, n]) => btn(`g-${k}`, n, k === this.gsub ? 'on' : '')).join('')}</div>${V.find((v) => v[0] === this.gsub)![2](q)}`;
  }
  private office(h: H) {
    const c = this.c!, off = c.phase === 'fired', fac = K.FACS.map(([f, n, note]) => { h[`b-${f}`] = () => this.d.ask(`${n}を良くしますか？`, `${yen(K.buildCost(c, f))}かかります。工事は1年に1つだけです。`, '工事する', () => this.act((k) => K.build(k, f)), () => this.view()); const max = c.fac[f] >= 5; return `<div class="row"><span class="lab">${n}</span><b>レベル${c.fac[f]}</b><small>${note}</small><span class="grow"></span>${btn(`b-${f}`, max ? '最高です' : c.built ? '今年は工事済み' : yen(K.buildCost(c, f)), '', off || max || !!c.built || c.cash < K.buildCost(c, f))}</div>`; }).join('');
    const book = Object.entries(c.book).filter(([, v]) => v); return `<div class="panel conf">${this.d.choice(h, 'ticket', '入場料', String(c.ticket), [['0', '安い'], ['1', 'ふつう'], ['2', '高い']], (v) => this.act((k) => { k.ticket = +v as 0 | 1 | 2; }))}<p>客席の埋まり具合は今${Math.round(K.crowd(c) * 100)}%。安くすると人気が上がりやすく、高くすると下がりやすくなります。</p>
      ${this.d.choice(h, 'train', '練習の方針', c.train, K.TRAINS.map(([k, n]) => [k, n]), (v) => this.act((k) => { k.train = v; }))}<p>シーズンの後に、選んだ所が伸びやすくなります。その分、ほかは伸びにくくなります。</p><h3>施設</h3>${fac}</div>${book.length ? `<h3>今年のお金の動き</h3><table class="ctb"><tbody>${book.map(([n, v]) => `<tr><th>${n}</th><td>${yen(v)}</td></tr>`).join('')}<tr class="mineq"><th>合計</th><td>${yen(book.reduce((s, [, v]) => s + v, 0))}</td></tr></tbody></table>` : ''}`;
  }
  private history() {
    const c = this.c!; if (!c.hist.length) return '<p>1年目が終わると、ここに記録が残ります。</p>'; const n = c.hist.filter((x) => x.champ === x.team).length;
    return `<p>優勝 <b>${n}</b>回</p><table class="ctb"><thead><tr><th>年</th><td>チーム</td><td>順位</td><td>勝敗</td><td>結果</td><td>優勝</td><td>最優秀選手</td><td>収支</td></tr></thead><tbody>${c.hist.map((x) => `<tr class="${x.champ === x.team ? 'mineq' : ''}"><th>${x.year}年目</th><td>${esc(this.base(x.team).short)}</td><td>${x.rank}位</td><td>${x.w}-${x.l}</td><td>${x.res}</td><td>${esc(this.base(x.champ).short)}</td><td>${x.mvp ? esc(this.key(x.mvp.split('|')[1])) : '-'}</td><td>${yen(x.profit)}</td></tr>`).join('')}</tbody></table>`;
  }
  /** 選手1人の画面 */
  private player(p: CP) {
    const c = this.c!, back = () => this.view(), h: H = { back }, own = c.sq[c.me].includes(p.id), fa = c.fa.includes(p.id), pool = !!c.draft?.pool.includes(p.id), exp = c.exp.includes(p.id), lock = !!this.mid(), s = this.gp(p), [see, fut] = K.seen(p); let act = '', note = '';
    const years = (pay: number) => this.d.choice(h, 'y', '契約の年数', String(this.yrs), [['1', '1年'], ['2', '2年'], ['3', '3年'], ['4', '4年']], (v) => { this.yrs = +v; this.player(p); }) + `<p>年俸 <b>${yen(pay)}</b>　合計 ${yen(pay * this.yrs)}</p>`;
    if (exp) { const pay = K.renewAsk(c, p), no = K.kept(c) + pay > K.cap(c) * K.HARD && pay > K.minPay(c) * 1.02; act = years(pay) + btn('do', no ? '上限を2割より多く超えます' : '契約を更新する', 'primary', no); h.do = () => this.act((k) => K.renew(k, p.id, this.yrs)); }
    else if (pool) { act = K.turn(c) === c.me ? btn('do', 'この選手を指名する', 'primary') : ''; h.do = () => this.act((k) => { K.draftPick(k, p.id); K.draftOn(k); }); note = 'スカウトの見立てなので、実際とは差があります。'; }
    else if (fa) { const why = lock ? '途中の試合が終わってからにしてください' : K.whyNot(c, p), ch = K.chance(c, p); act = years(K.ask(c, p)) + btn('do', why || '契約を申し込む', 'primary', !!why); note = why ? '' : `応じる見込みは${ch > 0.85 ? '高い' : ch > 0.55 ? 'まずまず' : '低め'}です。断られると、今年はもう交渉できません。`;
      h.do = () => { let ok = false; this.act((k) => { ok = K.sign(k, p.id, this.yrs); }, () => this.d.ui.show(`<section class="screen over"><h2>${ok ? '契約成立' : '断られました'}</h2><p>${esc(this.name(p))}${ok ? 'がチームに加わりました。' : 'は、今年は交渉に応じません。'}</p>${btn('ok', 'わかりました', 'primary')}</section>`, { ok: back }, back)); }; }
    else if (own) { const cut = K.open(c) && !lock; h.mv = () => { this.moving = p.id; this.tab = 'sq'; this.view(); }; h.cut = () => this.d.ask(`${esc(this.name(p))}を放出しますか？`, `契約の解除に${yen(K.cutCost(p))}かかります。`, '放出する', () => this.act((k) => K.release(k, p.id)), () => this.player(p)); act = `<div class="row">${btn('mv', '出る順番を入れ替える', '', lock)}${btn('cut', `放出する（${yen(K.cutCost(p))}）`, '', !cut || (c.phase === 'season' && c.sq[c.me].length <= K.MIN))}</div>`; note = lock ? '途中の試合があるので、今は変えられません。' : ''; }
    const val = (i: number) => (pool ? Math.max(25, Math.min(99, p.r[i] + (p.e?.[0] ?? 0))) : p.r[i]);
    this.show(`<section class="screen over playerv"><div class="head"><h2>${esc(p.no)}　${esc(this.name(p))}</h2><span class="grow"></span>${btn('back', 'もどる')}</div><div class="chips"><span>${p.pos}</span><span>${p.cm}cm</span><span>${p.age}歳</span><span>総合 <b>${pool ? see : K.ovr(p)}</b></span><span>${pool ? `将来 <b>${fut}</b>` : `伸びしろ <b>${room(p.pot - K.ovr(p))}</b>`}</span>${p.sal ? `<span>${yen(p.sal)}${p.yrs ? `・残り${p.yrs}年` : '・契約切れ'}</span>` : ''}${s ? `<span>今季 ${(s[1] / s[0]).toFixed(1)}得点・${(s[2] / s[0]).toFixed(1)}リバウンド・${(s[3] / s[0]).toFixed(1)}アシスト</span>` : ''}</div>
      <div class="abil">${STATS.map((k, i) => `<span>${LABEL[k]}<i style="--v:${val(i)}%"></i><b>${val(i)}</b></span>`).join('')}</div><div class="acts">${note ? `<p>${note}</p>` : ''}${act}</div></section>`, h, back, h.do ? 'do' : 'back');
  }
}
