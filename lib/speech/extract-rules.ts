import { DRUGS } from '../data';
import { normTokens, findRun } from '../verify/normalize';
import type { FactKind } from '../types';

export interface DeterministicItem {
  kind: FactKind;
  value: string;
  value_en: string;
  quote: string;
  assertion: 'present' | 'denied' | 'uncertain';
  temporality: 'current' | 'historical' | 'unknown';
}

const ONSET_PATTERN = /(\b\d+\s*(?:दिनों|दिन|हफ्त[ेा]?|हफ़्त[ेा]?|महीन[ेा]?|साल|घंट[ेा]?|days?|weeks?|months?|years?|hours?|dinon|dino|din|hafte?|mahine?)(?:\s*(?:से|पहले|ago|se|pehle))?|(?:चार|तीन|दो|पाँच|पांच|छह|सात|आठ|दस|एक|four|three|two|five|six|seven|eight|ten)\s*(?:दिनों|दिन|हफ्त[ेा]?|हफ़्त[ेा]?|महीन[ेा]?|days?|weeks?|months?)(?:\s*(?:से|पहले|ago|se|pehle))?|कल\s*से|परसों\s*से|सुबह\s*से|आज\s*से|kal\s*se|parson\s*se|for\s+\d+\s*(?:days?|weeks?|months?)|since\s+yesterday|from\s+yesterday)/iu;
const WHITE_TABLET_PATTERN = /(सफेद\s*गोली|सफ़ेद\s*गोली|safed\s*goli|white\s*(?:tablet|pill))/iu;
const STOPPED_MED_PATTERN = /(पहले\s*वाली\s*दवा(?:\s*अब)?\s*(?:नहीं\s*ले\s*रह[ाी]|बंद\s*(?:कर\s*दी|की)|छोड़\s*दी)|पुरानी\s*दवा\s*(?:बंद(?:\s*कर\s*दी|\s*की)?|नहीं\s*ले\s*रह[ाी])|दवा\s*(?:बंद\s*कर\s*दी|बंद\s*की|छोड़\s*दी)|pehle\s*wali\s*dawa(?:\s*ab)?\s*(?:nahi\s*le\s*rah[ai]|band(?:\s*kar\s*di|\s*ki)?)|dawa\s*band\s*(?:kar\s*di|ki)|stopped\s*(?:taking\s*)?(?:my\s*)?(?:old\s*)?(?:medicine|meds|tablet|pill|it)|medicine\s*(?:kal\s*se\s*)?band\s*kar\s*di)/iu;
const NEGATED_STOP_PATTERN = /(बंद\s*नहीं\s*की|नहीं\s*बंद\s*की|अभी\s*भी\s*ले\s*रह[ाी]|band\s*nahi\s*ki|nahi[, ]+.*band\s*nahi|abhi\s*bhi\s*le\s*rah[ai]|still\s*taking|did\s*not\s*stop|haven't\s*stopped)/iu;
const NEGATED_CLAUSE = /(?:^|[।.!?\n,])[^।.!?\n]*(?:\b(?:no|not|never|denies|without|nahi|nahin)\b|नहीं|नही)[^।.!?\n]*$/iu;

const SYMPTOM_PATTERNS: { re: RegExp; en: string }[] = [
  { re: /(पेट\s*में\s*(?:तेज\s*)?दर्द|pet\s*(?:mein|me)\s*dard|stomach\s*(?:pain|ache)|abdominal\s*pain)/iu, en: 'Stomach pain' },
  { re: /(पेट\s*में\s*जलन|pet\s*(?:mein|me)\s*jalan|acidity|burning\s*stomach)/iu, en: 'Stomach burning / acidity' },
  { re: /(बुखार|तेज\s*बुखार|bukhar|bukhaar|fever)/iu, en: 'Fever' },
  { re: /(खांसी|खाँसी|khansi|cough)/iu, en: 'Cough' },
  { re: /(सिर\s*(?:में\s*)?दर्द|sir\s*(?:mein|me)\s*dard|headache)/iu, en: 'Headache' },
  { re: /(चक्कर|chakkar|dizziness|giddiness)/iu, en: 'Dizziness' },
  { re: /(कमजोरी|कमज़ोरी|kamzori|weakness)/iu, en: 'Weakness' },
  { re: /(उल्टी|ulti|vomiting)/iu, en: 'Vomiting' },
  { re: /(सीने\s*में\s*(?:तेज\s*|बहुत\s*)?(?:दर्द|दिक्कत)|छाती\s*में\s*(?:दर्द|दिक्कत)|seene\s*mein\s*(?:dard|dikkat)|chest\s*pain|pain\s+in\s+(?:my\s+|the\s+)?chest)/iu, en: 'Chest pain / discomfort' },
  { re: /(साँस\s*लेने\s*में\s*(?:तकलीफ|दिक्कत)|सांस\s*लेने\s*में\s*(?:तकलीफ|दिक्कत)|साँस\s*फूल\s*रही|सांस\s*फूल\s*रही|saans\s*lene\s*mein\s*(?:takleef|dikkat)|difficulty\s*(?:in\s*)?breathing|pain\s+.*in\s+my\s+breathing|breathless)/iu, en: 'Breathing difficulty' },
];

function clauseIsNegated(text: string, matchIndex: number, matchLen: number): boolean {
  const before = text.slice(0, matchIndex);
  const after = text.slice(matchIndex + matchLen).split(/[।.!?\n,]/)[0] ?? '';
  const clauseBefore = before.split(/[।.!?\n,]/).pop() ?? '';
  return /(?:^|\s)(?:no|not|never|without|denies|nahi|nahin)(?:\s|$)|नहीं|नही/iu.test(`${clauseBefore} ${after}`) || NEGATED_CLAUSE.test(before + text.slice(matchIndex, matchIndex + matchLen));
}

/**
 * Zero-LLM, quote-verified fallback extraction for keyless Docker & local runs.
 * Preserves negation ("मुझे बुखार नहीं है" -> assertion denied) and spoken backtracking
 * ("band kar di thi... nahi, band nahi ki" -> uncertain / still taking, never falsely stopped).
 */
export function extractDeterministicAnswer(text: string): DeterministicItem[] {
  const items: DeterministicItem[] = [];
  const norm = normTokens(text);

  const onset = text.match(ONSET_PATTERN);
  if (onset?.[0]) {
    items.push({
      kind: 'duration',
      value: onset[0].trim(),
      value_en: `Duration/timing: ${onset[0].trim()}`,
      quote: onset[0].trim(),
      assertion: 'present',
      temporality: 'current',
    });
  }

  for (const sym of SYMPTOM_PATTERNS) {
    const m = text.match(sym.re);
    if (m?.[0] && m.index !== undefined) {
      const denied = clauseIsNegated(text, m.index, m[0].length);
      items.push({
        kind: 'complaint',
        value: denied ? `${m[0].trim()} (नहीं)` : m[0].trim(),
        value_en: denied ? `Denies ${sym.en.toLowerCase()}` : sym.en,
        quote: m[0].trim(),
        assertion: denied ? 'denied' : 'present',
        temporality: 'current',
      });
    }
  }

  // Named drug mention from seed list (only when explicitly spoken/written).
  let namedDrug: string | null = null;
  const stopNegated = NEGATED_STOP_PATTERN.test(text);
  for (const d of DRUGS) {
    const candidates = [d.name, ...d.aliases];
    for (const c of candidates) {
      const toks = normTokens(c);
      if (toks.length && findRun(norm, toks) >= 0) {
        const rx = new RegExp(c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const m = text.match(rx);
        if (m?.[0]) {
          namedDrug = d.name;
          const strengthMatch = text.match(/\b(\d+(?:\.\d+)?\s*(?:mg|mcg|ml|मिलीग्राम))\b/iu);
          items.push({
            kind: 'med_reported_taking',
            value: strengthMatch ? `${d.name} ${strengthMatch[1]}` : d.name,
            value_en: `Patient mentions ${d.name}${strengthMatch ? ` ${strengthMatch[1]}` : ''}`,
            quote: m[0],
            assertion: !stopNegated && STOPPED_MED_PATTERN.test(text) ? 'denied' : 'present',
            temporality: !stopNegated && STOPPED_MED_PATTERN.test(text) ? 'historical' : 'current',
          });
          break;
        }
      }
    }
    if (namedDrug) break;
  }

  if (!namedDrug && stopNegated) {
    const m = text.match(NEGATED_STOP_PATTERN)!;
    items.push({
      kind: 'med_reported_taking',
      value: 'दवा अभी भी ले रहे हैं (बोलते समय सुधार — नाम अज्ञात)',
      value_en: 'Patient clarifies still taking medicine (backtrack in speech; name unknown — verify)',
      quote: m[0].trim(),
      assertion: 'uncertain',
      temporality: 'current',
    });
  } else if (!namedDrug && STOPPED_MED_PATTERN.test(text)) {
    const m = text.match(STOPPED_MED_PATTERN)!;
    const timingNote = onset?.[0] ? ` (${onset[0].trim()})` : '';
    items.push({
      kind: 'med_reported_taking',
      value: `पुरानी दवा बंद कर दी${timingNote} — नाम अज्ञात`,
      value_en: `Stopped previously used medicine${timingNote}; medicine name unknown (needs verification)`,
      quote: m[0].trim(),
      assertion: 'denied',
      temporality: 'historical',
    });
  }

  if (!namedDrug && WHITE_TABLET_PATTERN.test(text)) {
    const m = text.match(WHITE_TABLET_PATTERN)!;
    items.push({
      kind: 'med_reported_taking',
      value: 'अज्ञात सफेद गोली (नाम नहीं पता)',
      value_en: 'Unidentified white tablet (medicine name unknown)',
      quote: m[0].trim(),
      assertion: 'present',
      temporality: 'current',
    });
  }

  if (!namedDrug && !WHITE_TABLET_PATTERN.test(text) && !STOPPED_MED_PATTERN.test(text) && !stopNegated) {
    const doseOnly = text.match(/\b(\d+(?:\.\d+)?\s*(?:mg|mcg|मिलीग्राम))(?:\s*(?:की\s*(?:गोली|दवा)|goli|tablet|pill|dawa|medicine))?/iu);
    if (doseOnly?.[0]) {
      items.push({
        kind: 'med_reported_taking',
        value: `${doseOnly[1]} गोली/दवा (नाम अज्ञात)`,
        value_en: `Unnamed ${doseOnly[1]} medicine (name not stated)`,
        quote: doseOnly[0].trim(),
        assertion: 'present',
        temporality: 'current',
      });
    }
  }

  return items;
}
