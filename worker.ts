export interface WorkerEnv {
  GEMINI_API_KEY?: string;
  ASSETS: {
    fetch: (request: Request) => Promise<Response>;
  };
}

type ScanRequestBody = {
  imageBase64?: unknown;
  mimeType?: unknown;
  questionCount?: unknown;
  optionCount?: unknown;
  examTitle?: unknown;
};

const VALID_ANSWERS_4 = new Set(['A', 'B', 'C', 'D', 'KOSONG', 'GANDA']);
const VALID_ANSWERS_5 = new Set(['A', 'B', 'C', 'D', 'E', 'KOSONG', 'GANDA']);

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

async function handleScanLjk(request: Request, env: WorkerEnv): Promise<Response> {
  if (!env.GEMINI_API_KEY) {
    return jsonResponse(
      {
        error:
          'GEMINI_API_KEY belum ditambahkan di Cloudflare Worker Secrets. Gunakan Mode OMR Offline atau tambahkan secret GEMINI_API_KEY.',
      },
      500,
    );
  }

  let body: ScanRequestBody;
  try {
    body = (await request.json()) as ScanRequestBody;
  } catch {
    return jsonResponse({error: 'Body JSON tidak valid.'}, 400);
  }

  const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
  const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'image/jpeg';
  const questionCount = Number(body.questionCount);
  const optionCount = Number(body.optionCount) === 5 ? 5 : 4;
  const examTitle = typeof body.examTitle === 'string' ? body.examTitle.slice(0, 120) : 'Ujian Sekolah';

  if (!rawBase64 || rawBase64.length < 100) {
    return jsonResponse({error: 'Gambar lembar jawaban tidak valid atau kosong.'}, 400);
  }

  if (!Number.isInteger(questionCount) || questionCount < 10 || questionCount > 50) {
    return jsonResponse({error: 'Jumlah soal harus antara 10 sampai 50.'}, 400);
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

  const apiRes = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/interactions',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.GEMINI_API_KEY,
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify({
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
              studentName: {type: 'string'},
              studentClass: {type: 'string'},
              studentSubject: {type: 'string'},
              answers: {type: 'array', items: {type: 'string'}},
              uncertainNumbers: {type: 'array', items: {type: 'integer'}},
              confidence: {type: 'string', enum: ['tinggi', 'sedang', 'perlu_cek']},
              notes: {type: 'string'},
            },
            required: [
              'studentName',
              'studentClass',
              'studentSubject',
              'answers',
              'uncertainNumbers',
              'confidence',
              'notes',
            ],
          },
        },
        store: false,
      }),
    },
  );

  const rawText = await apiRes.text();
  if (!apiRes.ok) {
    if (apiRes.status === 403 || apiRes.status === 400) {
      return jsonResponse({error: 'Kunci API Gemini tidak valid atau ditolak.'}, apiRes.status);
    }
    if (apiRes.status === 429) {
      return jsonResponse(
        {error: 'Kuota API Gemini sedang penuh. Gunakan Mode OMR Offline atau coba lagi nanti.'},
        429,
      );
    }
    return jsonResponse({error: `Pemindaian gagal (${apiRes.status}): ${rawText.slice(0, 200)}`}, 502);
  }

  const interaction = JSON.parse(rawText) as {
    output_text?: string;
    outputs?: Array<{type?: string; text?: string}>;
  };
  const outputText =
    interaction.output_text?.trim() ||
    interaction.outputs?.find((o) => o.type === 'text')?.text?.trim();

  if (!outputText) {
    return jsonResponse({error: 'Model tidak mengembalikan hasil pembacaan LJK.'}, 502);
  }

  const parsed = JSON.parse(outputText) as {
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

  return jsonResponse({
    studentName: String(parsed.studentName ?? '').trim().slice(0, 100),
    studentClass: String(parsed.studentClass ?? '').trim().slice(0, 30),
    studentSubject: String(parsed.studentSubject ?? '').trim().slice(0, 60),
    answers: normalizedAnswers,
    uncertainNumbers,
    confidence,
    notes: String(parsed.notes ?? '').trim().slice(0, 300),
  });
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return jsonResponse({
        ok: true,
        runtime: 'cloudflare-worker',
        aiConfigured: Boolean(env.GEMINI_API_KEY),
      });
    }

    if (url.pathname === '/api/scan-ljk' && request.method === 'POST') {
      try {
        return await handleScanLjk(request, env);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Kesalahan server Worker.';
        return jsonResponse({error: `Pemindaian gagal: ${msg}`}, 500);
      }
    }

    return env.ASSETS.fetch(request);
  },
};
