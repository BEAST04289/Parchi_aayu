import { DRUGS } from '../data';
import { normTokens } from '../verify/normalize';

export type SpeechLang = 'hi' | 'en' | 'hinglish';

/** Map UI language selector to faster-whisper language query param (never literal 'hinglish'). */
export function resolveWhisperLanguage(language: SpeechLang | 'auto'): 'hi' | 'en' | 'auto' {
  return language === 'hi' || language === 'en' ? language : 'auto';
}

/**
 * Context-aware vocabulary prompt (inspired by WisprFlow custom dictionaries):
 * primes Whisper's autoregressive decoder with Indian OPD medicine names and question-specific terms.
 * Strictly sanitizes and caps patient-contributed terms so speech can never inject prompt instructions.
 */
export function buildClinicalPrompt(language: SpeechLang, vocabulary: string[], questionCandidate?: string | null): string {
  const safeTerms = vocabulary
    .map((v) => v.replace(/[^\p{L}\p{N}. \-]/gu, '').trim().slice(0, 40))
    .filter((v) => v.length >= 2);
  const drugs = [...new Set(safeTerms)].slice(0, 30).join(', ').slice(0, 360);
  const qHint =
    questionCandidate === 'onset_missing' || questionCandidate === 'stopped_medicine_details'
      ? 'चार दिन से, तीन दिन पहले, कल से, दो हफ्ते से, एक महीने से, days ago, weeks, stopped.'
      : questionCandidate === 'medicine_old_or_new'
        ? 'पुरानी दवा, नई दवा, 25 mg, 50 mg, मिलीग्राम, BD, OD.'
        : 'पेट में दर्द, बुखार, खांसी, सीने में दर्द, सफेद गोली, दवा बंद कर दी.';
  if (language === 'en') {
    return `Indian outpatient medical intake. Common terms: ${qHint}${drugs ? ` Medicines: ${drugs}.` : ''}`;
  }
  if (language === 'hinglish') {
    return `Patient speaking Hinglish (mix of Hindi and English) in an Indian clinic. Phrases: ${qHint}${drugs ? ` Medicines: ${drugs}.` : ''}`;
  }
  return `भारतीय क्लिनिक में मरीज हिंदी में बात कर रहा है। ${qHint}${drugs ? ` दवाइयाँ / medicines: ${drugs}.` : ''}`;
}

export interface FlowEditResult {
  raw: string;
  cleaned: string;
  changed: boolean;
  backtrackDetected: boolean;
  pivotPhrase: string | null;
}

const FILLER_EDGE = /^(?:(?:uh+|um+|uhh+|umm+|er+|erm+|ah+|हम्म+|आह+|मतलब)\s*[,।.]*\s+)+/iu;
const FILLER_MID = /\s+(?:uh+|um+|uhh+|umm+|er+|erm+)(?=\s|$)/giu;
const BACKTRACK_CUE = /(अरे नहीं|नहीं[, ]+बल्कि|सॉरी|माफ कीजिए|गलती से|sorry\b|actually\b|no[, ]+wait\b|i mean\b|rather\b|correction\b)/iu;

/**
 * WisprFlow-inspired deterministic transcript cleanup ("Flow Auto-Edit"):
 *  - Always returns and preserves the exact `raw` string separately.
 *  - Removes isolated conversational filler hesitations ("uh", "um", "हम्म").
 *  - Standardizes explicit spoken dosage words ("25 मिलीग्राम" / "25 milligram" -> "25 mg")
 *    without ever guessing or rewriting ambiguous units like "ml".
 *  - Detects mid-utterance self-corrections ("backtracks") so read-back flags them for confirmation.
 */
export function cleanSpokenTranscript(raw: string): FlowEditResult {
  const input = raw.trim();
  if (!input) {
    return { raw, cleaned: '', changed: false, backtrackDetected: false, pivotPhrase: null };
  }

  let s = input.replace(FILLER_EDGE, '').replace(FILLER_MID, '');
  // Only normalize explicit "milligram(s)" / "मिलीग्राम" after numbers; never rewrite "ml".
  s = s.replace(/(\d+(?:\.\d+)?)\s*(?:milligrams?|milli\s+grams?|मिलीग्राम|मिली\s*ग्राम)(?![\p{L}\p{N}])/giu, '$1 mg');
  s = s.replace(/(\d+(?:\.\d+)?)\s*(?:micrograms?|माइक्रोग्राम)(?![\p{L}\p{N}])/giu, '$1 mcg');
  s = s.replace(/\s{2,}/g, ' ').trim();

  const m = s.match(BACKTRACK_CUE);
  return {
    raw: input,
    cleaned: s || input,
    changed: (s || input) !== input,
    backtrackDetected: !!m,
    pivotPhrase: m ? m[0] : null,
  };
}

/**
 * WisprFlow-inspired Auto-Learning Custom Dictionary:
 * strictly extracts known medication dictionary matches (and never arbitrary patient prose)
 * from a confirmed patient/staff correction within the same encounter, with tight count/size bounds.
 */
export function extractLearnedDictionaryTerms(previousText: string | null | undefined, correctedText: string | null | undefined): string[] {
  if (!correctedText) return [];
  const prevNorm = normTokens(previousText ?? '').join(' ');
  const corrTokens = normTokens(correctedText);
  const out = new Set<string>();

  for (const d of DRUGS) {
    const dNorm = normTokens(d.name);
    if (dNorm.length && dNorm.every((t) => corrTokens.includes(t)) && !prevNorm.includes(dNorm.join(' '))) {
      out.add(d.name);
    }
    for (const a of d.aliases) {
      const aNorm = normTokens(a);
      if (aNorm.length && aNorm.every((t) => corrTokens.includes(t))) {
        out.add(d.name);
      }
    }
  }
  return [...out].slice(0, 8);
}
