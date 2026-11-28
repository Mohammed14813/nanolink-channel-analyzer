import type { CampaignOutcome, ChannelUnitResult } from './campaign';
import { metricsOf, rankUnits, sharedBest } from './ranking';

const HEADERS = [
  'نوع السجل', 'وقت بدء القياس', 'القناة الأصلية MHz', 'القناة المختبرة MHz', 'اسم العلبة',
  'النتيجة', 'عودة المحطات', 'الموديل', 'إصدار البرنامج الثابت', 'التردد المقروء MHz',
  'عرض القناة MHz', 'الإشارة dBm', 'الضوضاء dBm', 'CCQ', 'TX للرابط', 'RX للرابط',
  'SpeedTest RX', 'SpeedTest TX', 'SpeedTest Total', 'الترتيب داخل العلبة',
  'درجة الترتيب (ليست نسبة مئوية)', 'أساس الترتيب', 'عدد العينات', 'أفضل قناة مشتركة MHz', 'ملاحظات',
];

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (typeof value === 'string') {
    text = text
      .replace(/\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b/g, 'XX:XX:XX:XX:XX:XX')
      .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, 'x.x.x.x');
  }
  // Prevent spreadsheet formula execution in names or device-provided error text.
  if (typeof value === 'string' && /^[\s]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function numberIn(value?: string): number | '' {
  const match = /-?\d+(?:[.,]\d+)?/.exec(value ?? '');
  return match ? Number(match[0].replace(',', '.')) : '';
}

function fieldValue(result: ChannelUnitResult, pattern: RegExp): string {
  return result.reading?.fields.find((field) => pattern.test(field.label))?.value ?? '';
}

function speedValue(result: ChannelUnitResult, pattern: RegExp): string {
  return result.speed?.values.find((value) => pattern.test(value.label))?.value ?? '';
}

/** One row per tested unit/channel sample, plus channel and network summary rows. Credentials and IP/MAC are excluded. */
export function buildCampaignCsv(outcome: CampaignOutcome, exportedAt = new Date()): string {
  const rows: string[] = [HEADERS.map(csvCell).join(',')];
  const rankings = rankUnits(outcome);
  const rankByChannel = new Map<string, { rank: number; score: number; basis: string; samples: number }>();
  for (const unit of rankings) {
    unit.ranked.forEach((item, index) => rankByChannel.set(`${unit.unitKey}\u0000${item.frequencyMHz}`, {
      rank: index + 1, score: item.score, basis: item.basis === 'speed' ? 'سرعة Speed Test' : 'جودة الرابط', samples: item.samples,
    }));
  }
  const best = sharedBest(rankings);
  const exportTime = exportedAt.toISOString();
  const push = (values: unknown[]) => {
    if (values.length !== HEADERS.length) throw new Error('CSV row has an invalid number of columns.');
    rows.push(values.map(csvCell).join(','));
  };

  for (const run of outcome.runs) {
    if (!run.units.length) {
      const row = Array<unknown>(HEADERS.length).fill('');
      row[0] = 'حالة قناة'; row[1] = run.startedAt || exportTime; row[2] = outcome.originalMHz;
      row[3] = run.frequencyMHz; row[6] = run.recovered ? 'نعم' : 'لا';
      row[23] = best?.frequencyMHz ?? '';
      row[24] = run.error ?? 'لم تُسجّل نتائج أجهزة لهذه القناة.';
      push(row);
      continue;
    }

    for (const result of run.units) {
      const metrics = metricsOf(result);
      const rank = rankByChannel.get(`${result.unitKey}\u0000${run.frequencyMHz}`);
      const noise = numberIn(fieldValue(result, /noise|ضوضاء/i));
      push([
        'قياس', run.startedAt || exportTime, outcome.originalMHz, run.frequencyMHz, result.unitName,
        result.ok ? 'نجاح' : 'فشل', run.recovered ? 'نعم' : 'لا',
        result.reading?.model ?? '', result.reading?.firmware ?? '', result.reading?.frequencyMHz ?? '',
        result.reading?.widthMHz ?? '', metrics.signal ?? '', noise, metrics.ccq ?? '', metrics.tx ?? '', metrics.rx ?? '',
        speedValue(result, /^rx|down|download|تنزيل/i),
        speedValue(result, /^tx|(^|\W)up|upload|رفع/i),
        speedValue(result, /^total/i), rank?.rank ?? '', rank?.score ?? '', rank?.basis ?? '', rank?.samples ?? '',
        best?.frequencyMHz ?? '', result.error ?? run.error ?? '',
      ]);
    }
  }

  const summary = Array<unknown>(HEADERS.length).fill('');
  summary[0] = 'ملخص الحملة'; summary[1] = exportTime; summary[2] = outcome.originalMHz ?? '';
  summary[5] = outcome.aborted ? 'توقفت/لم تكتمل' : 'انتهت';
  summary[6] = outcome.untouched ? 'لم يتغير' : outcome.restored ? 'أُعيدت وتحقق منها' : 'لم يُتأكد من الإرجاع';
  summary[23] = best?.frequencyMHz ?? '';
  summary[24] = [outcome.aborted, outcome.restoreError].filter(Boolean).join(' | ');
  push(summary);

  if (best) {
    const recommendation = Array<unknown>(HEADERS.length).fill('');
    recommendation[0] = 'توصية الشبكة'; recommendation[1] = exportTime;
    recommendation[3] = best.frequencyMHz; recommendation[5] = 'أفضل قناة مشتركة';
    recommendation[20] = `أسوأ ترتيب ${best.worstRank}؛ متوسط الترتيب ${best.averageRank}`;
    recommendation[23] = best.frequencyMHz;
    push(recommendation);
  }

  return `\uFEFF${rows.join('\r\n')}\r\n`;
}
