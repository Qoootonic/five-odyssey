import { describe, expect, it } from 'vitest';
import { applyOwn, countOwn, OWN_FORMAT, parseOwn } from '../src/data/own.ts';
import { TEAMS } from '../src/data/teams.ts';
import { lookOf } from '../src/render/body.ts';
const logo = 'data:image/png;base64,iVBORw0KGgo=';
const nba = TEAMS[0], bl = TEAMS.find((t) => t.league !== 'NBA')!;
const file = (o: object = {}) => JSON.stringify({ format: OWN_FORMAT, teams: { [nba.id]: { name: 'テスト市・チーム', short: 'チーム', code: 'TST', logo, players: { [nba.players[0].name]: '本物・太郎', 居ない選手: 'x' }, ...o }, [bl.id]: { name: 'Bのチーム', short: 'B', code: 'BBB', logo, players: {} }, nazo: { name: 'a', short: 'a', code: 'a', players: {} } } });
describe('自分用データ', () => {
  it('表示だけが変わり、能力・見た目・元の名簿は変わらない', () => {
    const before = JSON.stringify(TEAMS), d = parseOwn(file(), TEAMS)!, l = applyOwn(TEAMS, d), p = l[0].players[0];
    expect(l[0].name).toBe('テスト市・チーム'); expect(l[0].key).toBe(nba.code); expect(p.name).toBe('本物・太郎'); expect(p.r).toEqual(nba.players[0].r);
    expect(lookOf(p)).toEqual(lookOf(nba.players[0])); expect(l[0].players[1]).toBe(nba.players[1]); expect(l[1]).toBe(TEAMS[1]); expect(JSON.stringify(TEAMS)).toBe(before);
  });
  it('エンブレムはNBAだけ。名簿にないものは捨てる', () => { const d = parseOwn(file(), TEAMS)!; expect(d.teams[bl.id].logo).toBeUndefined(); expect(countOwn(d)).toEqual({ teams: 2, players: 1, logos: 1 }); });
  it('おかしなファイルは受け付けない', () => {
    for (const s of ['', '{', 'null', '[]', '{"teams":{}}', JSON.stringify({ format: OWN_FORMAT, teams: {} })]) expect(parseOwn(s, TEAMS)).toBeNull();
    for (const bad of ['https://example.com/a.png', 'data:text/html;base64,AAAA', 'data:image/png;base64,"onerror=']) expect(parseOwn(file({ logo: bad }), TEAMS)!.teams[nba.id].logo).toBeUndefined();
    expect(parseOwn(file({ name: 5 }), TEAMS)!.teams[nba.id]).toBeUndefined();
  });
  it('公開する名簿に、自分用の印が入っていない', () => { for (const t of TEAMS) { expect(t.key ?? t.logo).toBeUndefined(); for (const p of t.players) expect(p.key).toBeUndefined(); } });
});
