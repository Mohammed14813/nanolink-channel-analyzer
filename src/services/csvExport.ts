import { Capacitor, registerPlugin } from '@capacitor/core';

interface CsvExportPlugin {
  saveCsv(options: { filename: string; content: string }): Promise<{ location: string }>;
}

const CsvExport = registerPlugin<CsvExportPlugin>('CsvExport');

/** Save to Android Downloads when the native plugin is present, otherwise trigger a browser download. */
export async function saveCsvFile(filename: string, content: string): Promise<string> {
  if (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('CsvExport')) {
    const result = await CsvExport.saveCsv({ filename, content });
    return result.location;
  }

  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return `تم تنزيل ${filename}`;
}
