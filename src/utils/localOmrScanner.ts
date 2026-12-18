import type {
  AnswerOption,
  DetectedAnswer,
  ScanConfidence,
  ScanDetectionResponse,
} from '../types';

interface Point {
  x: number;
  y: number;
}

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const CANONICAL_W = 1240;
const CANONICAL_H = 1754;
const CANONICAL_TL: Point = {x: 66, y: 66};
const CANONICAL_TR: Point = {x: 1174, y: 66};
const CANONICAL_BL: Point = {x: 66, y: 1688};
const CANONICAL_BR: Point = {x: 1174, y: 1688};

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar untuk pemindaian OMR lokal.'));
    img.src = src;
  });
}

function detectPaperBoundingBox(gray: Uint8Array, w: number, h: number): Rect {
  let minX = w;
  let maxX = 0;
  let minY = h;
  let maxY = 0;

  const stepX = Math.max(1, Math.floor(w / 100));
  const stepY = Math.max(1, Math.floor(h / 100));

  // Find paper edges by luminance threshold
  let sum = 0;
  for (let i = 0; i < w * h; i += 10) sum += gray[i];
  const avgLum = sum / ((w * h) / 10);
  const paperThreshold = Math.max(80, Math.min(210, Math.round(avgLum * 0.85)));

  let detectedPixels = 0;
  for (let y = 0; y < h; y += stepY) {
    for (let x = 0; x < w; x += stepX) {
      if (gray[y * w + x] >= paperThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        detectedPixels++;
      }
    }
  }

  if (detectedPixels < (w * h) * 0.15 || maxX - minX < w * 0.4 || maxY - minY < h * 0.4) {
    // Fallback to full image with 3% margin
    return {
      x0: Math.round(w * 0.03),
      y0: Math.round(h * 0.03),
      x1: Math.round(w * 0.97),
      y1: Math.round(h * 0.97),
    };
  }

  return {
    x0: Math.max(0, minX),
    y0: Math.max(0, minY),
    x1: Math.min(w, maxX),
    y1: Math.min(h, maxY),
  };
}

function findCornerFiducial(
  gray: Uint8Array,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  threshold: number,
): Point | null {
  const qw = x1 - x0;
  const qh = y1 - y0;
  if (qw <= 10 || qh <= 10) return null;
  const visited = new Uint8Array(qw * qh);

  let bestScore = -Infinity;
  let bestPoint: Point | null = null;

  const targetX = x0 === 0 ? 0 : w;
  const targetY = y0 === 0 ? 0 : h;

  const queueX = new Int32Array(qw * qh);
  const queueY = new Int32Array(qw * qh);

  for (let ly = 2; ly < qh - 2; ly += 2) {
    for (let lx = 2; lx < qw - 2; lx += 2) {
      const idx = ly * qw + lx;
      if (visited[idx]) continue;
      const gx = x0 + lx;
      const gy = y0 + ly;
      if (gray[gy * w + gx] >= threshold) continue;

      let head = 0;
      let tail = 0;
      queueX[tail] = lx;
      queueY[tail] = ly;
      tail++;
      visited[idx] = 1;

      let sumX = 0;
      let sumY = 0;
      let minX = lx;
      let maxX = lx;
      let minY = ly;
      let maxY = ly;
      let touchesOuterEdge = false;

      while (head < tail) {
        const cx = queueX[head];
        const cy = queueY[head];
        head++;

        const absX = x0 + cx;
        const absY = y0 + cy;
        if (absX <= 1 || absX >= w - 2 || absY <= 1 || absY >= h - 2) {
          touchesOuterEdge = true;
        }

        sumX += cx;
        sumY += cy;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];
        for (const [nx, ny] of neighbors) {
          if (nx < 0 || nx >= qw || ny < 0 || ny >= qh) continue;
          const nIdx = ny * qw + nx;
          if (visited[nIdx]) continue;
          if (gray[(y0 + ny) * w + (x0 + nx)] < threshold) {
            visited[nIdx] = 1;
            queueX[tail] = nx;
            queueY[tail] = ny;
            tail++;
          }
        }
      }

      if (touchesOuterEdge) continue;

      const area = tail;
      const bw = maxX - minX + 1;
      const bh = maxY - minY + 1;
      const aspect = Math.min(bw, bh) / Math.max(bw, bh);
      const fillRatio = area / (bw * bh);
      const minArea = Math.max(20, w * h * 0.00008);
      const maxArea = w * h * 0.02;

      if (area >= minArea && area <= maxArea && aspect > 0.45 && fillRatio > 0.4) {
        const cxGlobal = x0 + sumX / area;
        const cyGlobal = y0 + sumY / area;
        const distToCorner = Math.hypot(cxGlobal - targetX, cyGlobal - targetY);
        const score = fillRatio * 1000 - distToCorner * 0.4;
        if (score > bestScore) {
          bestScore = score;
          bestPoint = {x: cxGlobal, y: cyGlobal};
        }
      }
    }
  }

  return bestPoint;
}

function mapCanonicalToRect(
  p: Point,
  rect: Rect,
): Point {
  const u = (p.x - CANONICAL_TL.x) / (CANONICAL_TR.x - CANONICAL_TL.x);
  const v = (p.y - CANONICAL_TL.y) / (CANONICAL_BL.y - CANONICAL_TL.y);

  return {
    x: rect.x0 + u * (rect.x1 - rect.x0),
    y: rect.y0 + v * (rect.y1 - rect.y0),
  };
}

interface InkAnalysis {
  meanLum: number;
  darkPixelRatio: number;
}

function analyzeSquareBoxInk(
  gray: Uint8Array,
  w: number,
  h: number,
  center: Point,
  halfBoxSize: number,
  inkThreshold: number,
): InkAnalysis {
  const boxInt = Math.max(3, Math.round(halfBoxSize));
  let total = 0;
  let lumSum = 0;
  let darkCount = 0;

  for (let dy = -boxInt; dy <= boxInt; dy++) {
    const py = Math.round(center.y + dy);
    if (py < 0 || py >= h) continue;
    for (let dx = -boxInt; dx <= boxInt; dx++) {
      const px = Math.round(center.x + dx);
      if (px < 0 || px >= w) continue;
      const lum = gray[py * w + px];
      lumSum += lum;
      total++;
      if (lum < inkThreshold) {
        darkCount++;
      }
    }
  }

  return {
    meanLum: total > 0 ? lumSum / total : 255,
    darkPixelRatio: total > 0 ? darkCount / total : 0,
  };
}

export async function scanLjkLocally(
  imageDataUrl: string,
  questionCount: number,
  optionCount: 4 | 5,
): Promise<ScanDetectionResponse> {
  const img = await loadImageElement(imageDataUrl);
  const targetW = 1000;
  const scale = targetW / img.width;
  const w = targetW;
  const h = Math.round(img.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas browser tidak tersedia.');

  ctx.drawImage(img, 0, 0, w, h);
  const {data} = ctx.getImageData(0, 0, w, h);

  const gray = new Uint8Array(w * h);
  let sumLum = 0;
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    gray[i] = lum;
    sumLum += lum;
  }

  const meanLum = sumLum / (w * h);
  const paperRect = detectPaperBoundingBox(gray, w, h);

  const letters: AnswerOption[] = optionCount === 5 ? ['A', 'B', 'C', 'D', 'E'] : ['A', 'B', 'C', 'D'];
  const colCount = questionCount > 30 ? 3 : 2;
  const colSize = Math.ceil(questionCount / colCount);
  const gridTop = 340;
  const gridWidth = CANONICAL_W - 272;
  const colWidth = gridWidth / colCount;
  const rowHeight = Math.min(62, Math.floor((CANONICAL_H - 440) / colSize));

  const scaleX = (paperRect.x1 - paperRect.x0) / CANONICAL_W;
  const halfBox = Math.max(4, Math.round(11 * scaleX));

  // Paper background white reference
  let paperWhiteSum = 0;
  let paperWhiteCount = 0;
  for (let y = paperRect.y0 + 10; y < paperRect.y1 - 10; y += Math.max(1, Math.floor((paperRect.y1 - paperRect.y0) / 10))) {
    for (let x = paperRect.x0 + 10; x < paperRect.x1 - 10; x += Math.max(1, Math.floor((paperRect.x1 - paperRect.x0) / 10))) {
      paperWhiteSum += gray[y * w + x];
      paperWhiteCount++;
    }
  }
  const paperWhite = paperWhiteCount > 0 ? paperWhiteSum / paperWhiteCount : Math.max(200, meanLum * 1.2);
  const inkThreshold = Math.min(190, Math.max(80, Math.round(paperWhite * 0.76)));

  const answers: DetectedAnswer[] = [];
  const uncertainNumbers: number[] = [];

  for (let i = 0; i < questionCount; i++) {
    const colIdx = Math.floor(i / colSize);
    const rowIdx = i % colSize;
    const startX = 136 + colIdx * colWidth;
    const cy = gridTop + rowIdx * rowHeight + 22;

    const analyses = letters.map((_, lIdx) => {
      const cx = startX + 94 + lIdx * 48;
      const mapped = mapCanonicalToRect({x: cx, y: cy}, paperRect);
      return analyzeSquareBoxInk(gray, w, h, mapped, halfBox, inkThreshold);
    });

    const markedOptions = analyses
      .map((a, idx) => ({
        letter: letters[idx],
        darkRatio: a.darkPixelRatio,
        meanLum: a.meanLum,
      }))
      .filter((item) => item.darkRatio >= 0.08 || item.meanLum < paperWhite * 0.86);

    if (markedOptions.length === 0) {
      answers.push('KOSONG');
      uncertainNumbers.push(i + 1);
    } else if (markedOptions.length > 1) {
      answers.push('GANDA');
      uncertainNumbers.push(i + 1);
    } else {
      answers.push(markedOptions[0].letter);
      if (markedOptions[0].darkRatio < 0.14 && markedOptions[0].meanLum > paperWhite * 0.78) {
        uncertainNumbers.push(i + 1);
      }
    }
  }

  const notes = 'Pemindaian LJK Offline mendeteksi kotak jawaban silang (X) secara otomatis.';

  return {
    studentName: '',
    studentClass: '',
    studentSubject: '',
    answers,
    uncertainNumbers,
    confidence: uncertainNumbers.length > 5 ? 'perlu_cek' : uncertainNumbers.length > 0 ? 'sedang' : 'tinggi',
    notes,
  };
}
