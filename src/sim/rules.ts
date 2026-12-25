/**
 * コートの寸法とルール。
 * NBA：2026-27 NBA公式ルールブック（official.nba.com）。FIBA：Bリーグ公式のルール解説（2026-27）と、FIBA 2026年版の変更点の発表で確認
 */
export type RuleId = 'NBA' | 'FIBA';
export interface Rules {
  id: RuleId;
  /** コートの半分の長さと幅(m) */
  hl: number; hw: number;
  /** リングの中心から端の線まで */
  rim: number;
  arc: number; /** 3点の線がまっすぐになる所の、中央からの距離 */ corner: number;
  /** 制限区域の幅の半分、フリースローの線（端の線から）、ノーチャージ半円、中央の円 */
  lane: number; ft: number; ra: number; circle: number;
  foulOut: number;
  /** このチームファウル数から、相手にフリースロー */
  bonus: number; bonusOt: number;
  /** 終盤（残り2分）に入ってからは、2つ目から */
  late2: boolean;
  /** 公式の1クォーターの分数。短い試合では、残り2分の決まりも同じ割合で縮める */
  official: number;
  ftSec: number;
  /** 守備の3秒 */
  def3: boolean;
  /** ジャンプボールの後は、交互にボールを得る */
  arrow: boolean;
  /** 攻撃側のファウルもチームファウルに数える */
  offTeam: boolean;
  /** 得点の後に時計が止まるのを、各クォーターの最後の1分にも当てはめる */
  stopAll: boolean;
  /** リングを背にしたドリブルは5秒まで */
  back5: boolean;
  /** 近くで守られて、ボールを持ったままは5秒まで */
  held5: boolean;
}
export const RIM_Y = 3.05, RIM_R = 0.2286, BALL_R = 0.12;
export const RULES: Record<RuleId, Rules> = {
  NBA: { id: 'NBA', hl: 14.325, hw: 7.62, rim: 1.6, arc: 7.24, corner: 6.7, lane: 2.44, ft: 5.79, ra: 1.22, circle: 1.83, foulOut: 6, bonus: 5, bonusOt: 4, late2: true, official: 12, ftSec: 10, def3: true, arrow: false, offTeam: false, stopAll: true, back5: true, held5: false },
  FIBA: { id: 'FIBA', hl: 14, hw: 7.5, rim: 1.575, arc: 6.75, corner: 6.6, lane: 2.45, ft: 5.8, ra: 1.25, circle: 1.8, foulOut: 5, bonus: 5, bonusOt: 5, late2: false, official: 10, ftSec: 5, def3: false, arrow: true, offTeam: true, stopAll: false, back5: false, held5: true },
};
