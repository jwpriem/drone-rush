import { CanvasTexture, SRGBColorSpace } from 'three';
import { PALETTE } from './palette';

export const ATLAS = { cols: 4, rows: 3 };
const W = 384;
const H = 256;

type Draw = (c: CanvasRenderingContext2D) => void;

const wings: Draw = (c) => {
  for (const s of [-1, 1]) {
    c.save();
    c.translate(W / 2, H / 2);
    c.scale(s, 1);
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.moveTo(12, -20 + i * 16);
      c.lineTo(150 - i * 24, -78 + i * 26);
      c.lineTo(118 - i * 20, -34 + i * 22);
      c.lineTo(12, -6 + i * 16);
      c.fill();
    }
    c.restore();
  }
  c.beginPath();
  c.arc(W / 2, H / 2 - 34, 17, 0, 7);
  c.fill();
};
const chevrons: Draw = (c) => {
  for (let i = 0; i < 3; i++) {
    c.globalAlpha = 0.4 + i * 0.3;
    c.beginPath();
    const x = 90 + i * 74;
    for (const [px, py] of [[0, 60], [36, 60], [86, 128], [36, 196], [0, 196], [50, 128]]) c.lineTo(x + px, py);
    c.fill();
  }
  c.globalAlpha = 1;
};
const burst: Draw = (c) => {
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const r = i % 2 ? 80 : 128;
    c.beginPath();
    c.moveTo(W / 2 + Math.cos(a) * 22, H / 2 + Math.sin(a) * 22);
    c.lineTo(W / 2 + Math.cos(a - 0.05) * r * 1.2, H / 2 + Math.sin(a - 0.05) * r * 0.85);
    c.lineTo(W / 2 + Math.cos(a + 0.09) * r * 1.1, H / 2 + Math.sin(a + 0.09) * r * 0.8);
    c.fill();
  }
};
const blueprint: Draw = (c) => {
  c.lineWidth = 6;
  for (const [x, y] of [[96, 74], [288, 74], [96, 182], [288, 182]]) {
    c.beginPath();
    c.arc(x, y, 34, 0, 7);
    c.stroke();
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(W / 2, H / 2);
    c.stroke();
  }
  c.fillRect(W / 2 - 24, H / 2 - 44, 48, 88);
};
const words = (a: string, b: string): Draw => (c) => {
  c.save();
  c.transform(1, 0, -0.2, 1, 26, 0);
  c.font = '900 104px "Arial Black", Impact, sans-serif';
  c.textAlign = 'center';
  c.fillText(a, W / 2, 124, 320);
  c.font = '900 58px "Arial Black", Impact, sans-serif';
  c.fillText(b, W / 2, 200, 300);
  c.restore();
};
const target: Draw = (c) => {
  c.lineWidth = 9;
  for (const r of [34, 66, 98]) {
    c.beginPath();
    c.arc(W / 2, H / 2, r, 0.3, 5.8);
    c.stroke();
  }
  c.fillRect(W / 2 - 4, 8, 8, 70);
  c.fillRect(W / 2 - 4, 178, 8, 70);
  c.fillRect(40, H / 2 - 4, 90, 8);
  c.fillRect(254, H / 2 - 4, 90, 8);
};
const bars: Draw = (c) => {
  for (let i = 0; i < 14; i++) {
    const h = 40 + 140 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6));
    c.fillRect(44 + i * 21, 216 - h, 13, h);
  }
};
const planet: Draw = (c) => {
  c.beginPath();
  c.arc(W / 2, H / 2, 62, 0, 7);
  c.fill();
  c.lineWidth = 11;
  c.beginPath();
  c.ellipse(W / 2, H / 2, 142, 32, -0.35, 0, 7);
  c.stroke();
};
const circuit: Draw = (c) => {
  c.lineWidth = 7;
  for (let i = 0; i < 6; i++) {
    const y = 42 + i * 34;
    c.beginPath();
    c.moveTo(34, y);
    c.lineTo(120 + i * 18, y);
    c.lineTo(160 + i * 18, y + (i % 2 ? 30 : -22));
    c.lineTo(338, y + (i % 2 ? 30 : -22));
    c.stroke();
    c.fillRect(330, y + (i % 2 ? 22 : -30), 18, 18);
  }
};

const DESIGNS: [Draw, string, string][] = [
  [wings, PALETTE.magenta, '#ff9ad0'], [chevrons, '#0fb7c4', '#b6fff8'], [wings, PALETTE.orange, '#ffd29a'],
  [burst, '#b63cff', '#8ff6ff'], [words('RUSH', 'AERO LEAGUE'), PALETTE.magenta, '#ffffff'], [blueprint, '#0a8fa8', '#9dfcff'],
  [target, '#d8257f', '#ffd0ea'], [bars, '#0fb7c4', '#dcfffb'], [planet, PALETTE.orange, '#fff0c8'],
  [circuit, '#6a35d8', '#ff8ad2'], [words('NEON', 'SKYLINE 88'), '#0a8fa8', '#eaffff'], [burst, PALETTE.orange, '#fff3b0'],
];

export function createBillboardAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = W * ATLAS.cols;
  canvas.height = H * ATLAS.rows;
  const c = canvas.getContext('2d')!;
  DESIGNS.forEach(([draw, back, front], i) => {
    c.save();
    c.translate((i % ATLAS.cols) * W, Math.floor(i / ATLAS.cols) * H);
    c.beginPath();
    c.rect(0, 0, W, H);
    c.clip();
    const g = c.createLinearGradient(0, 0, W * 0.6, H);
    g.addColorStop(0, back);
    g.addColorStop(1, '#2a1250');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.fillStyle = c.strokeStyle = front;
    draw(c);
    c.globalAlpha = 0.7;
    c.lineWidth = 5;
    c.strokeRect(12, 12, W - 24, H - 24);
    c.restore();
  });
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
