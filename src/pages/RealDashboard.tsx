import { useState } from 'react';
import { Btn, Card } from '../components/ui';
import StationsPanel from '../components/StationsPanel';
import { AirOsSnapshot, RealConnection } from '../services/real';

const labels: Record<string, string> = {
  uptime: 'مدة التشغيل',
  hostname: 'اسم الجهاز',
  board: 'الموديل',
  boardname: 'الموديل',
  firmware: 'إصدار النظام',
  version: 'إصدار النظام',
  essid: 'اسم الشبكة اللاسلكية',
  frequency: 'التردد',
  channel: 'القناة',
  signal: 'قوة الإشارة',
  noise: 'مستوى التشويش',
  ccq: 'CCQ',
  tx_rate: 'معدل الإرسال TX',
  rx_rate: 'معدل الاستقبال RX',
  txrate: 'معدل الإرسال TX',
  rxrate: 'معدل الاستقبال RX',
  noise_floor: 'Noise Floor',
  airmax: 'airMAX',
  mode: 'وضع الشبكة',
  clients: 'الأجهزة المتصلة',
};

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function readFields(data: Record<string, unknown>) {
  const found: Array<{ label: string; value: string }> = [];
  const seen = new Set<string>();
  const walk = (value: unknown) => {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(walk); return; }
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const normalized = key.toLowerCase().replace(/[^a-z0-9_]/g, '');
      const label = labels[normalized];
      if (label && !seen.has(label) && (typeof item !== 'object' || item === null)) {
        found.push({ label, value: displayValue(item) });
        seen.add(label);
      }
      if (typeof item === 'object' && item !== null) walk(item);
    }
  };
  walk(data);
  return found;
}

export default function RealDashboard({ connection, onDisconnect }: { connection: RealConnection; onDisconnect: () => void }) {
  const [snapshot, setSnapshot] = useState<AirOsSnapshot>(connection.initialSnapshot);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showRaw, setShowRaw] = useState(false);
  const fields = readFields(snapshot.status);

  async function safeScan() {
    if (busy) return;
    setBusy(true);
    setError('');
    try { setSnapshot(await connection.readStatus()); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'تعذر قراءة الحالة الحالية.'); }
    finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white" dir="rtl">
      <div className="mx-auto max-w-4xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div><div className="text-lg font-bold text-blue-400">NanoLink</div><h1 className="text-xl font-bold">اتصال مباشر بالعلبة</h1></div>
          <Btn kind="sec" onClick={onDisconnect}>قطع الاتصال</Btn>
        </header>
        <Card className="space-y-2">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
            <span>العنوان: <b dir="ltr">{connection.ip}</b></span>
            <span>الموديل المكتشف: <b>{snapshot.model || connection.model}</b></span>
            <span>العائلة: <b>{snapshot.family || connection.family}</b></span>
            <span>إصدار النظام: <b>{snapshot.firmware || connection.firmware}</b></span>
            <span>نمط المصادقة: <b>{connection.flavor === 'v8' ? 'airOS 8 (API)' : 'airOS 5/6 (login.cgi)'}</b></span>
          </div>
          <div className="text-xs text-emerald-300">تم اجتياز تسجيل الدخول وقراءة بيانات مباشرة من الجهاز.</div>
          <div className="text-xs text-slate-400">آخر تحديث: {new Date(snapshot.readAt).toLocaleString('ar')}</div>
        </Card>
        <section className="grid gap-4 md:grid-cols-2">
          <Card className="space-y-3">
            <div><h2 className="font-bold">الفحص الآمن — دون فصل</h2><p className="mt-1 text-sm text-slate-300">يعيد قراءة الحالة الحالية من العلبة فقط. لا يغيّر القناة ولا الإعدادات.</p></div>
            <Btn onClick={safeScan} disabled={busy}>{busy ? 'جارٍ قراءة الحالة...' : 'فحص آمن الآن'}</Btn>
          </Card>
          <Card className="space-y-3">
            <div><h2 className="font-bold">فحص الطيف — قد يفصل الرابط اللاسلكي</h2><p className="mt-1 text-sm text-slate-300">airView في أجهزة M-series قد يوقف اتصال الواي فاي طوال الاختبار، رغم بقاء العلبة مشغّلة. لن يُشغّل هذا الفحص قبل تأكيد آلية الإيقاف واستعادة الاتصال على هذا الطراز.</p></div>
            <Btn kind="red" disabled>فحص القنوات مع فصل مؤقت — غير مفعّل بعد</Btn>
          </Card>
        </section>
        {!!snapshot.warnings?.length && <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">{snapshot.warnings.map((warning) => <p key={warning} dir="auto">{warning}</p>)}</div>}
        {error && <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
        <Card>
          <div className="mb-3 flex items-center justify-between gap-3"><h2 className="font-bold">البيانات التي قرأها التطبيق</h2><button className="text-xs text-blue-300 underline" onClick={() => setShowRaw((value) => !value)}>{showRaw ? 'إخفاء الاستجابة الأصلية' : 'عرض الاستجابة الأصلية للتشخيص'}</button></div>
          {fields.length ? <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{fields.map((field) => <div key={field.label} className="rounded-lg bg-slate-900 p-3"><div className="text-xs text-slate-400">{field.label}</div><div className="mt-1 break-all text-sm font-semibold" dir="auto">{field.value}</div></div>)}</div> : <p className="text-sm text-slate-400">لم يتوفر حقل حالة معروف بعد. يمكن فتح الاستجابة الأصلية للمساعدة في توافق إصدار airOS.</p>}
          {showRaw && <pre dir="ltr" className="mt-3 max-h-96 overflow-auto rounded-lg bg-slate-950 p-3 text-xs text-slate-300">{JSON.stringify({ publicInfo: snapshot.publicInfo, status: snapshot.status }, null, 2)}</pre>}
        </Card>
        <Card><StationsPanel snapshot={snapshot} connection={connection} /></Card>
        <p className="text-center text-xs text-slate-500">بيانات الدخول تبقى في ذاكرة التطبيق مؤقتًا لإبقاء جلسة الاتصال، وتُمحى عند قطع الاتصال أو إغلاق التطبيق.</p>
      </div>
    </main>
  );
}
