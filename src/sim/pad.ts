/** 1人分の操作。ax・az はドリブル技の向き（タッチのフリック用。0 なら移動の向きを使う） */
export type Btn = 'pass' | 'shoot' | 'move' | 'lob';
export interface Pad { mx: number; mz: number; ax: number; az: number; pass: boolean; shoot: boolean; move: boolean; lob: boolean; dash: boolean; call: boolean }
export const emptyPad = (): Pad => ({ mx: 0, mz: 0, ax: 0, az: 0, pass: false, shoot: false, move: false, lob: false, dash: false, call: false });
