import {GoogleGenAI} from '@google/genai';
import 'dotenv/config';
import express from 'express';
import {createServer as createHttpServer} from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

type ScanRequestBody = {
  imageBase64?: unknown;
  mimeType?: unknown;
  questionCount?: unknown;
  optionCount?: unknown;
  examTitle?: unknown;
};

const VALID_ANSWERS_4 = new Set(['A', 'B', 'C', 'D', 'KOSONG', 'GANDA']);
const VALID_ANSWERS_5 = new Set(['A', 'B', 'C', 'D', 'E', 'KOSONG', 'GANDA']);

function createGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
  });
}

async function startServer(): Promise<void> {
  const app = express();
  const httpServer = createHttpServer(app);
  app.use(express.json({limit: '15mb'}));

  app.get('/api/health', (_req, res) => {
    res.json({ok: true, aiConfigured: Boolean(process.env.GEMINI_API_KEY)});
  });

  app.post('/api/scan-ljk', async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Kunci API Gemini belum dikonfigurasi pada server (Settings > Secrets).',
      });
      return;
    }

    const body = req.body as ScanRequestBody;
    const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';
    const questionCount = Number(body.questionCount);
    const optionCount = Number(body.optionCount) === 5 ? 5 : 4;
    const examTitle = typeof body.examTitle === 'string' ? body.examTitle.slice(0, 120) : 'Ujian Sekolah';

    if (!rawBase64 || rawBase64.length < 100) {
      res.status(400).json({error: 'Gambar lembar jawaban tidak valid atau kosong.'});
      return;
    }

    if (!Number.isInteger(questionCount) || questionCount < 10 || questionCount > 50) {
      res.status(400).json({error: 'Jumlah soal harus antara 10 sampai 50.'});
      return;
    }

    const cleanBase64 = rawBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const allowedOptions = optionCount === 5 ? 'A, B, C, D, atau E' : 'A, B, C, atau D';

    const promptText = [
      `Anda adalah mesin pembaca LJK (Lembar Jawaban Komputer/Kertas) presisi tinggi untuk ujian sekolah: "${examTitle}".`,
      `Lembar jawaban ini memiliki tepat ${questionCount} soal pilihan ganda dengan opsi ${allowedOptions}.`,
      `Tugas Anda:`,
      `1. Baca identitas siswa di bagian atas lembar jika tertulis (studentName, studentClass, studentSubject / Mapel). Jika tidak terlihat atau kosong, isi string kosong "".`,
      `2. Periksa setiap nomor soal secara berurutan dari nomor 1 sampai nomor ${questionCount} (perhatikan susunan multi-kolom seperti 1-15, 16-30, dst).`,
      `3. Untuk setiap nomor, tentukan huruf jawaban yang paling jelas diisi/dihitamkan/disilang/dilingkari oleh siswa (${allowedOptions}).`,
      `4. Gunakan "KOSONG" jika tidak ada pilihan yang diisi pada nomor tersebut, atau "GANDA" jika siswa mengisi dua atau lebih pilihan secara jelas tanpa coretan pembatalan.`,
      `5. Jika ada nomor yang tanda isinya meragukan, buram, atau terpotong bayangan, masukkan nomor soal tersebut (angka 1..${questionCount}) ke dalam array uncertainNumbers.`,
      `6. Kembalikan array answers dengan panjang TEPAT ${questionCount} elemen.`,
    ].join('\n');

    const ai = createGeminiClient();

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'Anda adalah sistem pemindai OMR LJK ujian sekolah yang teliti dan akurat. Selalu keluarkan JSON sesuai skema tanpa teks tambahan.',
        input: [
          {
            type: 'image',
            mime_type: mimeType === 'image/png' ? 'image/png' : 'image/jpeg',
            data: cleanBase64,
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        generation_config: {
          thinking_level: 'low',
        },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              studentName: {
                type: 'string',
                description: 'Nama lengkap siswa yang terbaca pada lembar jawaban, atau string kosong jika tidak ada.',
              },
              studentClass: {
                type: 'string',
                description: 'Kelas siswa yang terbaca (misal 8A), atau string kosong.',
              },
              studentSubject: {
                type: 'string',
                description: 'Nama mata pelajaran (Mapel) yang terbaca, atau string kosong.',
              },
              answers: {
                type: 'array',
                items: {
                  type: 'string',
                },
                description: `Daftar jawaban terurut nomor 1..${questionCount}, bernilai A/B/C/D${optionCount === 5 ? '/E' : ''}/KOSONG/GANDA.`,
              },
              uncertainNumbers: {
                type: 'array',
                items: {
                  type: 'integer',
                },
                description: 'Daftar nomor soal (1-indexed) yang pembacaannya kurang yakin atau buram.',
              },
              confidence: {
                type: 'string',
                enum: ['tinggi', 'sedang', 'perlu_cek'],
                description: 'Tingkat keyakinan pembacaan keseluruhan foto LJK.',
              },
              notes: {
                type: 'string',
                description: 'Catatan singkat kondisi foto (misal pencahayaan baik, sudut miring, atau ada coretan).',
              },
            },
            required: ['studentName', 'studentClass', 'studentSubject', 'answers', 'uncertainNumbers', 'confidence', 'notes'],
          },
        },
        store: false,
      });

      const rawOutput = interaction.output_text?.trim();
      if (!rawOutput) {
        res.status(502).json({error: 'Model tidak mengembalikan hasil pembacaan LJK.'});
        return;
      }

      const parsed = JSON.parse(rawOutput) as {
        studentName?: string;
        studentClass?: string;
        studentSubject?: string;
        answers?: string[];
        uncertainNumbers?: number[];
        confidence?: string;
        notes?: string;
      };

      const validSet = optionCount === 5 ? VALID_ANSWERS_5 : VALID_ANSWERS_4;
      const rawAnswers = Array.isArray(parsed.answers) ? parsed.answers : [];
      const normalizedAnswers: string[] = [];

      for (let i = 0; i < questionCount; i++) {
        const val = String(rawAnswers[i] ?? 'KOSONG').trim().toUpperCase();
        normalizedAnswers.push(validSet.has(val) ? val : 'KOSONG');
      }

      const uncertainNumbers = Array.isArray(parsed.uncertainNumbers)
        ? parsed.uncertainNumbers
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= questionCount)
        : [];

      const confidence =
        parsed.confidence === 'tinggi' || parsed.confidence === 'sedang' || parsed.confidence === 'perlu_cek'
          ? parsed.confidence
          : uncertainNumbers.length > 3
            ? 'perlu_cek'
            : uncertainNumbers.length > 0
              ? 'sedang'
              : 'tinggi';

      res.json({
        studentName: String(parsed.studentName ?? '').trim().slice(0, 100),
        studentClass: String(parsed.studentClass ?? '').trim().slice(0, 30),
        studentSubject: String(parsed.studentSubject ?? '').trim().slice(0, 60),
        answers: normalizedAnswers,
        uncertainNumbers,
        confidence,
        notes: String(parsed.notes ?? '').trim().slice(0, 300),
      });
    } catch (error) {
      console.error('Gemini LJK scan error:', error);
      const message = error instanceof Error ? error.message : 'Gagal memindai lembar jawaban.';
      if (message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')) {
        res.status(403).json({
          error: 'Akses API Gemini ditolak. Periksa GEMINI_API_KEY di panel Settings > Secrets.',
        });
        return;
      }
      if (message.includes('RESOURCE_EXHAUSTED') || message.includes('429')) {
        res.status(429).json({
          error: 'Kuota pemindaian API sedang penuh. Silakan tunggu sebentar lalu coba lagi.',
        });
        return;
      }
      res.status(500).json({error: `Pemindaian gagal: ${message}`});
    }
  });

  if (!isProduction) {
    const {createServer} = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createServer({
      server: {
        middlewareMode: true,
        hmr: !disableHmr,
        ws: {server: httpServer},
        watch: disableHmr ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Korektor LJK Sekolah server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
