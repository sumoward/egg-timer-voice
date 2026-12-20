import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const IGNORED_DIRS = new Set(['.git', 'node_modules', 'docs']);
const TEXT_EXTS = new Set(['.js', '.json', '.css', '.html', '.yml', '.yaml']);

function walk(dir, results = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (IGNORED_DIRS.has(entry.name)) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, results);
    } else {
      results.push(full);
    }
  }
  return results;
}

const errors = [];
const files = walk(ROOT);

for (const file of files) {
  const rel = path.relative(ROOT, file);
  const ext = path.extname(file).toLowerCase();

  if (ext === '.js') {
    try {
      execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
    } catch (err) {
      errors.push(`Syntax error in ${rel}: ${err.stderr?.toString() || err.message}`);
    }
  }

  if (ext === '.json') {
    try {
      JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      errors.push(`Invalid JSON in ${rel}: ${err.message}`);
    }
  }

  if (TEXT_EXTS.has(ext)) {
    const content = fs.readFileSync(file, 'utf8');
    if (content.length > 0 && !content.endsWith('\n')) {
      errors.push(`Missing trailing newline in ${rel}`);
    }
    const lines = content.split('\n');
    lines.forEach((line, index) => {
      if (/[ \t]+$/.test(line)) {
        errors.push(`Trailing whitespace in ${rel}:${index + 1}`);
      }
      if (rel.startsWith('src/') && /\bconsole\.log\s*\(/.test(line)) {
        errors.push(`Disallowed console.log in ${rel}:${index + 1}`);
      }
    });
  }
}

// Validate smart-speaker skill schemas contain required intents and presets
const alexaModel = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'skill/alexa-interaction-model.json'), 'utf8'),
);
const alexaIntents = new Set(
  (alexaModel?.interactionModel?.languageModel?.intents ?? []).map((i) => i.name),
);
for (const required of [
  'StartEggIntent',
  'StartIceBathIntent',
  'TimeRemainingIntent',
  'PauseTimerIntent',
  'ResumeTimerIntent',
  'CancelTimerIntent',
  'StopAlarmIntent',
]) {
  if (!alexaIntents.has(required)) {
    errors.push(`Alexa interaction model missing intent: ${required}`);
  }
}

const googleSchema = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'skill/google-actions-schema.json'), 'utf8'),
);
const googleEntities = Object.keys(
  googleSchema?.types?.Doneness?.synonym?.entities ?? {},
);
for (const preset of ['soft', 'medium', 'hard']) {
  if (!googleEntities.includes(preset)) {
    errors.push(`Google Actions schema missing Doneness entity: ${preset}`);
  }
}

if (errors.length > 0) {
  process.stderr.write(`Lint failed with ${errors.length} issue(s):\n`);
  for (const err of errors) {
    process.stderr.write(`  - ${err}\n`);
  }
  process.exit(1);
}

process.stdout.write(`Lint passed (${files.length} files checked).\n`);
