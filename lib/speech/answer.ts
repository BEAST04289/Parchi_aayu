import 'server-only';
import { db } from '../db';
import { getSource } from '../repo';
import { extractAnswer } from './extract-local';
import { extractDeterministicAnswer, type DeterministicItem } from './extract-rules';
import { ProviderError } from '../pipeline/errors';
import { quoteFoundIn } from '../verify/normalize';
import { candidateText } from '../data';

export { extractDeterministicAnswer, type DeterministicItem };

/**
 * Extracts atomic facts from a typed answer or speech transcript.
 * Uses local/cloud LLM extraction when reachable, and falls back deterministically
 * (strictly quote-verified) when no LLM is running in keyless Docker/local mode.
 */
export async function processAnswerText(sourceId: string): Promise<void> {
  const s = await getSource(sourceId);
  if (!s) return;
  const text = s.kind === 'typed' ? s.typed_text : s.transcript_hi;
  if (!text) return;
  const d = await db();
  let questionContext = 'Initial question: आज आपको क्या परेशानी है? (What problem brings you here today?)';
  if (s.question_id) {
    const [q] = await d.query<{ candidate_id: string; reason: string }>('select candidate_id, reason from questions where id = $1', [s.question_id]);
    const t = q ? candidateText(q.candidate_id) : null;
    if (t) questionContext = `${q.candidate_id}: ${t.hi} (${t.en}). ${q.reason}`;
  }

  let items: DeterministicItem[] = [];
  let createdBy = 'system';
  try {
    items = (await extractAnswer(text, questionContext)).items;
  } catch (e) {
    if (!(e instanceof ProviderError && ['config', 'local_unavailable', 'local_error', 'timeout', 'invalid_response'].includes(e.kind))) {
      console.error('[processAnswerText]', (e as Error).message);
    }
    items = extractDeterministicAnswer(text);
    createdBy = 'rule-fallback';
  }
  if (items.length === 0) {
    items = extractDeterministicAnswer(text);
    createdBy = 'rule-fallback';
  }
  if (items.length === 0) return;

  await d.tx(async (q) => {
    for (const it of items) {
      const found = quoteFoundIn(it.quote, text);
      const needsMedVerify = it.kind === 'med_reported_taking' && /(unknown|अज्ञात|unidentified|name)/i.test(`${it.value} ${it.value_en}`);
      const checkState = !found || needsMedVerify ? 'pending_check' : 'source_matched';
      const reasons = !found
        ? ['Quote not found in the patient’s words']
        : needsMedVerify
          ? ['Medicine name not established; verify with patient or strip/prescription']
          : [];
      await q.query(
        `insert into facts (encounter_id, source_id, kind, value, value_en, quote, evidence, check_state, reasons, subject, assertion, temporality, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,'patient',$10,$11,$12)`,
        [
          s.encounter_id,
          s.id,
          it.kind,
          it.value,
          it.value_en,
          it.quote,
          s.kind === 'clip' ? 'clip' : 'text',
          checkState,
          reasons,
          it.assertion,
          it.temporality,
          createdBy,
        ],
      );
    }
  });
}
