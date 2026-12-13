import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const COMPRESS_SCRIPT = path.join(__dirname, 'compress_webp.py');

function loadLocalEnv() {
  const roots = [process.cwd(), path.resolve(__dirname, '../../../..')];
  for (const root of roots) {
    for (const file of ['.env.local', '.env']) {
      const envPath = path.join(root, file);
      if (!fs.existsSync(envPath)) continue;
      for (const rawLine of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eq = line.indexOf('=');
        if (eq <= 0) continue;
        const key = line.slice(0, eq).trim();
        const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
        if (key && !(key in process.env)) process.env[key] = val;
      }
    }
  }
}

function resolveGenAI() {
  const candidates = [
    path.join(process.cwd(), 'package.json'),
    path.resolve(__dirname, '../../../../package.json')
  ];
  for (const pkgPath of candidates) {
    if (fs.existsSync(pkgPath)) {
      const req = createRequire(pkgPath);
      try {
        return req('@google/genai').GoogleGenAI;
      } catch {
        // try next candidate
      }
    }
  }
  throw new Error('Could not resolve @google/genai from workspace package.json');
}

function parseArgs(argv) {
  const opts = {
    prompts: null,
    outDir: null,
    target: 'explanation',
    clearOpposite: false,
    model: process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-lite-image',
    fallbackModels: ['gemini-3.1-flash-image', 'gemini-2.5-flash-image'],
    concurrency: 3,
    delayMs: 500,
    maxKb: 50,
    targetPx: 640,
    limit: Infinity,
    ids: null,
    skipUpload: false,
    dryRun: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--prompts') opts.prompts = argv[++i];
    else if (a === '--out-dir') opts.outDir = argv[++i];
    else if (a === '--target') opts.target = argv[++i];
    else if (a === '--clear-opposite') opts.clearOpposite = true;
    else if (a === '--model') opts.model = argv[++i];
    else if (a === '--concurrency') opts.concurrency = Number(argv[++i]) || 3;
    else if (a === '--delay-ms') opts.delayMs = Number(argv[++i]) || 500;
    else if (a === '--max-kb') opts.maxKb = Number(argv[++i]) || 50;
    else if (a === '--size') opts.targetPx = Number(argv[++i]) || 640;
    else if (a === '--limit') opts.limit = Number(argv[++i]) || Infinity;
    else if (a === '--ids') opts.ids = new Set(argv[++i].split(',').map((s) => s.trim()).filter(Boolean));
    else if (a === '--skip-upload') opts.skipUpload = true;
    else if (a === '--dry-run') opts.dryRun = true;
  }

  if (opts.target !== 'explanation' && opts.target !== 'question') {
    throw new Error(`Invalid --target "${opts.target}". Must be "explanation" or "question".`);
  }
  return opts;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadManifest(manifestPath) {
  return fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : {};
}

function saveManifest(manifestPath, manifest) {
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
}

function emitSql(sqlPath, manifest, target, clearOpposite) {
  const entries = Object.values(manifest)
    .filter((entry) => entry.cloudinary_url)
    .sort((a, b) => String(a.v1_id).localeCompare(String(b.v1_id), undefined, { numeric: true }));

  if (entries.length === 0) return 0;

  const targetCol = target === 'explanation' ? 'explanation_image_url' : 'question_image_url';
  const oppositeCol = target === 'explanation' ? 'question_image_url' : 'explanation_image_url';

  const valueLines = entries
    .map((e) => `  ('${e.v1_id.replace(/'/g, "''")}', '${e.cloudinary_url.replace(/'/g, "''")}')`)
    .join(',\n');

  const clearClause = clearOpposite ? `,\n    ${oppositeCol} = NULL` : '';

  const sql = `UPDATE public.questions AS q
SET ${targetCol} = v.url${clearClause},
    updated_at = NOW()
FROM (VALUES
${valueLines}
) AS v(v1_id, url)
WHERE q.v1_id = v.v1_id
RETURNING q.v1_id, q.${targetCol} IS NOT NULL AS has_target_image;
`;
  fs.writeFileSync(sqlPath, sql);
  return entries.length;
}

async function generateSingleImage(ai, modelCandidates, prompt) {
  let lastError;
  for (const model of modelCandidates) {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      try {
        const imageConfig = model.includes('gemini-2.5')
          ? { aspectRatio: '1:1' }
          : { aspectRatio: '1:1', imageSize: '1K' };

        const res = await ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            responseModalities: ['IMAGE'],
            imageConfig
          }
        });

        const parts = res?.candidates?.[0]?.content?.parts || [];
        const imgPart = parts.find((p) => p?.inlineData?.data);
        if (!imgPart) {
          throw new Error(`No inline image returned by ${model} (finishReason=${res?.candidates?.[0]?.finishReason})`);
        }
        return {
          buffer: Buffer.from(imgPart.inlineData.data, 'base64'),
          mimeType: imgPart.inlineData.mimeType || 'image/png',
          modelUsed: model
        };
      } catch (err) {
        lastError = err;
        const msg = String(err?.message || err);
        const isNotFound = msg.includes('404') || msg.toLowerCase().includes('not found');
        if (isNotFound) break;

        const isRateOrTransient =
          msg.includes('429') ||
          msg.includes('503') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('UNAVAILABLE');
        if (isRateOrTransient && attempt < 4) {
          const waitMs = Math.min(30000, 2000 * 2 ** (attempt - 1));
          console.warn(`[retry ${attempt}] ${model}: ${msg.slice(0, 120)} -> waiting ${waitMs}ms`);
          await sleep(waitMs);
          continue;
        }
        break;
      }
    }
  }
  throw lastError || new Error('Image generation failed across all candidate models');
}

async function uploadToCloudinary(webpPath, id, cloudName, uploadPreset, folder) {
  const bytes = fs.readFileSync(webpPath);
  const blob = new Blob([bytes], { type: 'image/webp' });
  const form = new FormData();
  form.append('file', blob, `${id}.webp`);
  form.append('upload_preset', uploadPreset);
  form.append('folder', folder);

  const endpoint = `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`;
  const resp = await fetch(endpoint, { method: 'POST', body: form });
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Cloudinary upload HTTP ${resp.status}: ${body.slice(0, 250)}`);
  }
  const data = await resp.json();
  return data.secure_url;
}

async function main() {
  loadLocalEnv();
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.prompts || !opts.outDir) {
    console.error('Usage: node bulk_question_images.mjs --prompts <audited_prompts.json> --out-dir <artifact_scratch_dir> [--target explanation|question] [--clear-opposite] [--limit 3] [--dry-run]');
    process.exit(1);
  }

  const outDir = path.resolve(opts.outDir);
  const rawDir = path.join(outDir, 'raw_images');
  const webpDir = path.join(outDir, 'webp_40_50kb');
  const manifestPath = path.join(outDir, 'pipeline_manifest.json');
  const sqlPath = path.join(outDir, `update_${opts.target}_images.sql`);

  const cloudName = process.env.VITE_CLOUDINARY_CLOUD_NAME || 'dfezveq3m';
  const uploadPreset = process.env.VITE_CLOUDINARY_UPLOAD_PRESET || 'mindflow_reels';
  const folder =
    opts.target === 'explanation'
      ? 'mindflow/gk-questions/explanation'
      : 'mindflow/gk-questions/question';

  const prompts = JSON.parse(fs.readFileSync(path.resolve(opts.prompts), 'utf8'));
  const manifest = loadManifest(manifestPath);

  let queue = prompts.filter((p) => {
    const id = p.v1_id || p.id;
    if (opts.ids && !opts.ids.has(id)) return false;
    const done = manifest[id];
    if (opts.skipUpload) return !done?.webp_path || !fs.existsSync(done.webp_path);
    return !done?.cloudinary_url;
  });

  if (Number.isFinite(opts.limit)) {
    queue = queue.slice(0, opts.limit);
  }

  console.log(JSON.stringify({
    mode: opts.dryRun ? 'DRY_RUN' : 'LIVE',
    targetColumn: opts.target === 'explanation' ? 'explanation_image_url' : 'question_image_url',
    clearOpposite: opts.clearOpposite,
    totalPrompts: prompts.length,
    pendingCount: queue.length,
    model: opts.model,
    fallbackModels: opts.fallbackModels,
    cloudinaryCloud: cloudName,
    cloudinaryPreset: uploadPreset,
    cloudinaryFolder: folder,
    maxKb: opts.maxKb,
    targetPx: opts.targetPx,
    hasApiKey: Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY)
  }, null, 2));

  if (opts.dryRun) return;

  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY (or GOOGLE_API_KEY) environment variable.');
  }

  fs.mkdirSync(rawDir, { recursive: true });
  fs.mkdirSync(webpDir, { recursive: true });

  const GoogleGenAI = resolveGenAI();
  const ai = new GoogleGenAI({ apiKey });
  const modelCandidates = [opts.model, ...opts.fallbackModels.filter((m) => m !== opts.model)];

  let cursor = 0;
  let success = 0;
  let failed = 0;

  async function worker() {
    while (cursor < queue.length) {
      const idx = cursor++;
      const item = queue[idx];
      const id = item.v1_id || item.id;
      const existing = manifest[id] || { v1_id: id };

      try {
        let webpPath = existing.webp_path;
        let modelUsed = existing.modelUsed;
        let webpInfo = existing.webp_info;

        if (!webpPath || !fs.existsSync(webpPath)) {
          const generated = await generateSingleImage(ai, modelCandidates, item.prompt);
          modelUsed = generated.modelUsed;
          const ext = generated.mimeType.includes('jpeg') ? 'jpg' : 'png';
          const rawPath = path.join(rawDir, `${id}.${ext}`);
          fs.writeFileSync(rawPath, generated.buffer);

          webpPath = path.join(webpDir, `${id}.webp`);
          const stdout = execFileSync('python', [
            COMPRESS_SCRIPT,
            rawPath,
            webpPath,
            '--max-kb',
            String(opts.maxKb),
            '--size',
            String(opts.targetPx)
          ], { encoding: 'utf8' });
          webpInfo = JSON.parse(stdout.trim());
        }

        let cloudinaryUrl = existing.cloudinary_url || null;
        if (!opts.skipUpload && !cloudinaryUrl) {
          cloudinaryUrl = await uploadToCloudinary(webpPath, id, cloudName, uploadPreset, folder);
        }

        manifest[id] = {
          v1_id: id,
          topic: item.topic || '',
          modelUsed,
          webp_path: webpPath,
          webp_info: webpInfo,
          cloudinary_url: cloudinaryUrl,
          updated_at: new Date().toISOString()
        };
        saveManifest(manifestPath, manifest);
        success += 1;
        console.log(`[OK ${idx + 1}/${queue.length}] ${id} (${webpInfo?.size_kb} KB, ${webpInfo?.dimensions}) -> ${cloudinaryUrl || webpPath}`);
      } catch (err) {
        failed += 1;
        manifest[id] = {
          ...existing,
          v1_id: id,
          error: String(err?.message || err),
          updated_at: new Date().toISOString()
        };
        saveManifest(manifestPath, manifest);
        console.error(`[FAIL ${idx + 1}/${queue.length}] ${id}:`, err?.message || err);
      }

      if (opts.delayMs > 0) await sleep(opts.delayMs);
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, opts.concurrency) }, () => worker()));
  const sqlRows = emitSql(sqlPath, manifest, opts.target, opts.clearOpposite);
  console.log(JSON.stringify({ finished: true, success, failed, sqlRows, sqlPath }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
