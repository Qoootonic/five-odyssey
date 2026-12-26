/** 時計とクォーターの書き方。画面を使わない所からも呼べるように分けてある */
export const qName = (q: number) => (q > 4 ? `延長${q > 5 ? q - 4 : ''}` : `${q}Q`);
export const clockText = (s: number) => (s < 60 ? (Math.ceil(s * 10) / 10).toFixed(1) : `${Math.floor(Math.ceil(s) / 60)}:${String(Math.ceil(s) % 60).padStart(2, '0')}`);
