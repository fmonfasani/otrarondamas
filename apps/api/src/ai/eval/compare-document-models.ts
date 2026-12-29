/**
 * D-ALTA-03 (SSD-CAT-ALTA-001 §34): compares AI models reading real supplier documents, before
 * choosing one. Runs on the server that has the key, inside the API image, over a folder of photos
 * the Owner copies there (they carry fiscal data: they never go to the repository).
 *
 *   Estimate only (counts the input tokens, spends nothing but that free count):
 *     node --loader ./apps/api/esm-loader.mjs apps/api/dist/src/ai/eval/compare-document-models.js /fotos
 *   Run and save every answer to /fotos/resultados-<fecha>.json:
 *     ... compare-document-models.js /fotos --correr
 *   Other models: --modelos=claude-haiku-5-5,claude-sonnet-5-6 (the default).
 *
 * Each photo is one document. It reports, per model: lines read, whether they add up to the
 * printed total (the automatic check), quantities left unsure, seconds, tokens and cost.
 *
 * Plan v2 stage I «Juego de prueba»: with an `esperado.json` in the folder (what a person wrote
 * down from each photo: header, total and each line's code, quantity and price), the saved
 * answers are scored line by line, offline, with no key and no cost:
 *     ... compare-document-models.js /fotos --comparar=/fotos/resultados-<fecha>.json
 * A run with --correr scores its answers too when that file is there.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import * as path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { AnthropicProvider } from '../anthropic.provider';
import type { AiFile, AiFileType } from '../ai-provider';
import { AiReadingError } from '../ai-provider';
import {
  READING_INSTRUCTIONS,
  READING_SCHEMA,
  cleanReading,
  type Reading,
} from '../../purchases/document-reading';
import { scoreLine, scoreReading, type ExpectedDocument } from './score-reading';

/** US$ per million tokens (input, output), Anthropic's price list of 2026-12. Check before trusting. */
const PRICES: Record<string, [number, number]> = {
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-sonnet-5-6': [2, 10],
  'claude-opus-5-6': [4, 20],
};
/** Expected output per document (lines plus the model's thinking), for the estimate only. */
const EXPECTED_OUTPUT: Record<string, number> = {
  'claude-haiku-5-5': 2500,
  'claude-sonnet-5-6': 3500,
  'claude-opus-5-6': 4000,
};
/** The API takes images up to 5 MB; phone photos sent by WhatsApp weigh far less. */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const TYPES: Record<string, AiFileType> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

const cost = (model: string, input: number, output: number) => {
  const [inPrice, outPrice] = PRICES[model] ?? [0, 0];
  return (input * inPrice + output * outPrice) / 1e6;
};
const usd = (value: number) => `US$ ${value.toFixed(4)}`;

function photosIn(folder: string): Array<{ name: string; file: AiFile }> {
  return readdirSync(folder)
    .filter((name) => TYPES[path.extname(name).toLowerCase()])
    .sort((a, b) => a.localeCompare(b))
    .flatMap((name) => {
      const full = path.join(folder, name);
      const type = TYPES[path.extname(name).toLowerCase()];
      if (type !== 'application/pdf' && statSync(full).size > MAX_IMAGE_BYTES) {
        console.log(
          `Salteo ${name}: pesa más de 5 MB (mandala achicada, por ejemplo por WhatsApp).`,
        );
        return [];
      }
      return [{ name, file: { mimeType: type, data: readFileSync(full) } }];
    });
}

function content(file: AiFile): Anthropic.ContentBlockParam[] {
  const data = file.data.toString('base64');
  const block: Anthropic.ContentBlockParam =
    file.mimeType === 'application/pdf'
      ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
      : { type: 'image', source: { type: 'base64', media_type: file.mimeType, data } };
  return [block, { type: 'text', text: READING_INSTRUCTIONS }];
}

async function estimate(
  client: Anthropic,
  models: string[],
  photos: Array<{ name: string; file: AiFile }>,
) {
  let total = 0;
  for (const model of models) {
    let input = 0;
    for (const photo of photos) {
      const counted = await client.messages.countTokens({
        model,
        messages: [{ role: 'user', content: content(photo.file) }],
      });
      input += counted.input_tokens;
    }
    const output = (EXPECTED_OUTPUT[model] ?? 4000) * photos.length;
    const value = cost(model, input, output);
    total += value;
    console.log(
      `${model}: ${photos.length} fotos, ${input} tokens de entrada, ~${output} de salida → ~${usd(value)}`,
    );
  }
  console.log(`Total estimado: ~${usd(total)}. Para correrlo de verdad, agregá --correr.`);
}

async function run(
  models: string[],
  photos: Array<{ name: string; file: AiFile }>,
  folder: string,
) {
  const results: Array<Record<string, unknown>> = [];
  const totals: Record<string, { cost: number; closes: number; read: number; seconds: number }> =
    {};
  for (const model of models) {
    totals[model] = { cost: 0, closes: 0, read: 0, seconds: 0 };
    const provider = new AnthropicProvider({
      apiKey: process.env.ANTHROPIC_API_KEY ?? '',
      model,
      timeoutMs: 60_000,
      effort: 'medium',
    });
    for (const photo of photos) {
      const started = Date.now();
      try {
        const answer = await provider.extract({
          instructions: READING_INSTRUCTIONS,
          files: [photo.file],
          schema: READING_SCHEMA,
        });
        const seconds = (Date.now() - started) / 1000;
        const reading = cleanReading(answer.output);
        const sum = reading.renglones.reduce((s, l) => s + (l.importe ?? 0), 0);
        const closes =
          reading.total !== null &&
          Math.abs(sum - reading.total) <= Math.max(1, reading.total * 0.01);
        const spent = cost(model, answer.inputTokens, answer.outputTokens);
        Object.assign(totals[model], {
          cost: totals[model].cost + spent,
          closes: totals[model].closes + (closes ? 1 : 0),
          read: totals[model].read + (reading.legible ? 1 : 0),
          seconds: totals[model].seconds + seconds,
        });
        const unsure = reading.renglones.filter((l) => l.cantidad === null).length;
        console.log(
          `${model} · ${photo.name}: ${reading.renglones.length} renglones, suma ${sum.toFixed(2)} / total ${reading.total ?? '—'} ${closes ? 'CIERRA' : 'no cierra'}, ${unsure} cantidades dudosas, ${seconds.toFixed(1)} s, ${usd(spent)}`,
        );
        results.push({
          modelo: model,
          foto: photo.name,
          segundos: seconds,
          tokens: [answer.inputTokens, answer.outputTokens],
          cierra: closes,
          lectura: reading,
        });
      } catch (error) {
        const why =
          error instanceof AiReadingError ? `${error.failure}: ${error.message}` : String(error);
        console.log(`${model} · ${photo.name}: FALLÓ (${why})`);
        results.push({ modelo: model, foto: photo.name, error: why });
      }
    }
  }
  console.log('\nResumen');
  for (const model of models) {
    const t = totals[model];
    console.log(
      `${model}: leídas ${t.read}/${photos.length}, cierran ${t.closes}/${photos.length}, ${(t.seconds / Math.max(photos.length, 1)).toFixed(1)} s por foto, ${usd(t.cost)} en total`,
    );
  }
  const out = path.join(
    folder,
    `resultados-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`,
  );
  writeFileSync(out, JSON.stringify(results, null, 2));
  console.log(`Respuestas guardadas en ${out}`);
  if (expectedIn(folder)) {
    console.log('\nContra esperado.json');
    compare(folder, results);
  }
}

/** What a person wrote down from each photo, by file name, or null when there is no file. */
function expectedIn(folder: string): Record<string, ExpectedDocument> | null {
  const file = path.join(folder, 'esperado.json');
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Record<string, ExpectedDocument>;
  } catch {
    return null;
  }
}

/** Scores saved answers against `esperado.json`: offline, no key, no cost. */
function compare(folder: string, answers: Array<Record<string, unknown>>) {
  const expected = expectedIn(folder);
  if (!expected) throw new Error(`Falta ${path.join(folder, 'esperado.json')}.`);
  const totals = new Map<string, { lines: number; right: number; documents: number }>();
  for (const answer of answers) {
    const photo = String(answer.foto);
    const model = String(answer.modelo);
    const want = expected[photo];
    if (!want) continue;
    if (!answer.lectura) {
      console.log(`${model} · ${photo}: sin lectura (${String(answer.error ?? 'falló')})`);
      continue;
    }
    const score = scoreReading(want, answer.lectura as Reading);
    console.log(scoreLine(model, photo, score));
    for (const error of score.errores) console.log(`    ${error}`);
    const t = totals.get(model) ?? { lines: 0, right: 0, documents: 0 };
    const r = score.renglones;
    totals.set(model, {
      lines: t.lines + r.esperados,
      right: t.right + Math.min(r.cantidad, r.precio),
      documents: t.documents + 1,
    });
  }
  console.log('\nPor modelo (renglones con cantidad y precio bien)');
  for (const [model, t] of totals) {
    console.log(`${model}: ${t.right}/${t.lines} en ${t.documents} documentos`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const folder = args.find((a) => !a.startsWith('--'));
  const models = (
    args.find((a) => a.startsWith('--modelos='))?.slice('--modelos='.length) ??
    'claude-haiku-5-5,claude-sonnet-5-6'
  )
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  if (!folder) throw new Error('Indicá la carpeta con las fotos.');
  const saved = args.find((a) => a.startsWith('--comparar='))?.slice('--comparar='.length);
  if (saved) {
    compare(folder, JSON.parse(readFileSync(saved, 'utf8')) as Array<Record<string, unknown>>);
    return;
  }
  if (!process.env.ANTHROPIC_API_KEY) throw new Error('Falta ANTHROPIC_API_KEY en el entorno.');
  const photos = photosIn(folder);
  if (photos.length === 0) throw new Error('No hay fotos (JPG, PNG, WebP) ni PDF en esa carpeta.');
  if (args.includes('--correr')) await run(models, photos, folder);
  else await estimate(new Anthropic({ maxRetries: 2 }), models, photos);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
