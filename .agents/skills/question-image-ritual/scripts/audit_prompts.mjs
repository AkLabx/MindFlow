import fs from 'node:fs';
import path from 'node:path';

const STYLE_SUFFIX =
  'Authentic editorial photojournalistic realism, 35mm documentary press photography, natural lighting, square 1:1 composition, strictly free of any text, words, letters, numbers, captions, signs, or watermarks.';

const STOPWORDS = new Set([
  'only', 'and', 'the', 'of', 'in', 'to', 'for', 'with', 'both', 'statement',
  'true', 'false', 'three', 'pairs', 'new', 'day', 'party', 'year', 'time',
  'city', 'state', 'india', 'indian', 'national', 'international', 'awards',
  'award', 'first', 'second', 'third', 'crore', 'lakh', 'years', 'ago',
  'neither', 'nor', 'none', 'above', 'following', 'given', 'which'
]);

const PINK_ELEPHANT_RE =
  /\b(?:zero|no|without|avoid|free of)\s+(?!text\b|words\b|letters\b|numbers\b|numeric\b|captions\b|signs\b|signboards?\b|logos?\b|watermarks?\b|faces?\b|flags?\b|banners?\b|labels?\b|posters?\b|badges?\b|emblems?\b|crests?\b|charts?\b|dates?\b|calendar\b|timeline\b|names?\b|titles?\b|prices?\b|stats?\b|percentages?\b|ranking\b|headlines?\b|serial\b|handwritten\b|party\b|foreign\b|host\b|readable\b|visible\b)[a-z][a-z0-9-]{2,}\b/gi;

function parseArgs(argv) {
  const opts = {
    questions: null,
    prompts: null,
    out: null,
    allowWarnings: false
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--questions') opts.questions = argv[++i];
    else if (a === '--prompts') opts.prompts = argv[++i];
    else if (a === '--out') opts.out = argv[++i];
    else if (a === '--allow-warnings') opts.allowWarnings = true;
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.questions || !opts.prompts || !opts.out) {
    console.error('Usage: node audit_prompts.mjs --questions <questions.json> --prompts <raw_prompts.json> --out <audited_prompts.json> [--allow-warnings]');
    process.exit(1);
  }

  const questions = JSON.parse(fs.readFileSync(path.resolve(opts.questions), 'utf8'));
  const rawPrompts = JSON.parse(fs.readFileSync(path.resolve(opts.prompts), 'utf8'));

  const qById = new Map(questions.map((q) => [q.v1_id || q.id, q]));
  const seenIds = new Set();
  const duplicateIds = [];
  const missingIds = [];
  const spoilerWarnings = [];
  const pinkWarnings = [];

  const audited = [];

  for (const item of rawPrompts) {
    const id = item.v1_id || item.id;
    if (!id) throw new Error('Prompt entry missing v1_id/id');
    if (seenIds.has(id)) duplicateIds.push(id);
    seenIds.add(id);

    const q = qById.get(id);
    if (!q) {
      missingIds.push(id);
      continue;
    }

    const rawScene = String(item.raw_scene || item.prompt || '').trim();
    const lowerScene = rawScene.toLowerCase();
    const stemLower = String(q.question || q.q || '').toLowerCase();
    const correctStr = String(q.correct || '');

    const answerTokens = correctStr
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !STOPWORDS.has(t) && !stemLower.includes(t));

    for (const tok of answerTokens) {
      if (lowerScene.includes(tok)) {
        spoilerWarnings.push({ v1_id: id, correct: correctStr, matchedToken: tok });
      }
    }

    const pinkMatches = rawScene.match(PINK_ELEPHANT_RE);
    if (pinkMatches) {
      pinkWarnings.push({ v1_id: id, matches: pinkMatches });
    }

    const finalPrompt = rawScene.includes('Authentic editorial photojournalistic realism')
      ? rawScene
      : `${rawScene.replace(/[.\s]+$/, '')}. ${STYLE_SUFFIX}`;

    audited.push({
      v1_id: id,
      id: q.id || undefined,
      topic: q.topic || '',
      subTopic: q.subTopic || '',
      prompt: finalPrompt,
      raw_scene: rawScene
    });
  }

  const report = {
    questionCount: questions.length,
    promptCount: audited.length,
    duplicateIds,
    missingIds,
    spoilerWarningsCount: spoilerWarnings.length,
    spoilerWarnings,
    pinkWarningsCount: pinkWarnings.length,
    pinkWarnings
  };

  console.log(JSON.stringify(report, null, 2));

  const hasErrors =
    duplicateIds.length > 0 ||
    missingIds.length > 0 ||
    (!opts.allowWarnings && (spoilerWarnings.length > 0 || pinkWarnings.length > 0));

  if (hasErrors) {
    console.error('Audit failed: resolve duplicateIds, missingIds, spoilerWarnings, or pinkWarnings before generating images.');
    process.exit(1);
  }

  fs.mkdirSync(path.dirname(path.resolve(opts.out)), { recursive: true });
  fs.writeFileSync(path.resolve(opts.out), JSON.stringify(audited, null, 2));
}

main();
