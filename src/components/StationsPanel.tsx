import { useMemo, useState } from 'react';
import { AirOsSnapshot, RealConnection } from '../services/real';
import { SpeedTestResult } from '../services/airOsSpeedTest';
import { AirOsStation, extractStations, getSnapshotValue } from '../services/stations';

interface Credentials { username: string; password: string; }

function Metric({ label, value, ltr = false }: { label: string; value: string; ltr?: boolean }) {
  return <div className="rounded-lg bg-slate-950/70 p-2">
    <div className="text-[11px] text-slate-400">{label}</div>
    <div className="mt-1 break-all text-sm font-semibold" dir={ltr ? 'ltr' : 'auto'}>{value || '—'}</div>
  </div>;
}

function StationCard({ station, credentials, onChange }: {
  station: AirOsStation;
  credentials: Credentials;
  onChange: (next: Credentials) => void;
}) {
  const ready = Boolean(credentials.username.trim() && credentials.password);
  return <article className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/70 p-4">
    <header className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="font-bold">{station.name}</h3>
        <div className="mt-1 text-xs text-slate-400" dir="ltr">MAC: {station.mac}</div>
      </div>
      <span className={`rounded-full px-2 py-1 text-xs ${ready ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-700 text-slate-300'}`}>
        {ready ? 'جاهز للاختبار' : 'سيُتجاوز حتى إدخال البيانات'}
      </span>
    </header>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <Metric label="IP الأخير" value={station.ip} ltr />
      <Metric label="إشارة TX" value={station.txSignal} />
      <Metric label="إشارة RX" value={station.rxSignal} />
      <Metric label="التشويش" value={station.noise} />
      <Metric label="معدل TX/RX" value={station.rxRate ? `${station.txRate || '—'} / ${station.rxRate}` : station.txRate} />
      <Metric label="CCQ" value={station.ccq} />
      <Metric label="المسافة" value={station.distance} />
      <Metric label="زمن الاتصال" value={station.connectedFor} />
      <Metric label="Latency" value={station.latency} />
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-xs text-slate-300">اسم مستخدم هذه العلبة
        <input autoComplete="off" spellCheck={false} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-blue-400" dir="ltr" value={credentials.username} onChange={(event) => onChange({ ...credentials, username: event.target.value })} />
      </label>
      <label className="block text-xs text-slate-300">كلمة مرور هذه العلبة
        <input type="password" autoComplete="new-password" className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-blue-400" dir="ltr" value={credentials.password} onChange={(event) => onChange({ ...credentials, password: event.target.value })} />
      </label>
    </div>
    <p className="text-[11px] text-slate-500">بيانات الدخول لهذه المحطة تبقى في ذاكرة هذه الجلسة فقط، ولا تُجرّب على محطة أخرى.</p>
  </article>;
}

interface ReportRow { stationId: string; result?: SpeedTestResult; error?: string; state: 'running' | 'done' | 'error'; }

export default function StationsPanel({ snapshot, connection }: { snapshot: AirOsSnapshot; connection: RealConnection }) {
  const stations = useMemo(() => extractStations(snapshot), [snapshot]);
  const [credentials, setCredentials] = useState<Record<string, Credentials>>({});
  const [skipMissing, setSkipMissing] = useState(true);
  const [showRaw, setShowRaw] = useState(false);
  const [report, setReport] = useState<ReportRow[]>([]);
  const [running, setRunning] = useState(false);
  const eligible = stations.filter((station) => {
    const value = credentials[station.id];
    return Boolean(value?.username.trim() && value?.password);
  });
  const frequency = getSnapshotValue(snapshot, [/(?:^|\.)(?:frequency|freq|frequency_mhz|channel_freq)(?:$|\.)/i]);
  const channel = getSnapshotValue(snapshot, [/(?:^|\.)(?:channel|channelnumber|chan)(?:$|\.)/i]);
  const width = getSnapshotValue(snapshot, [/(?:^|\.)(?:channelwidth|chanbw|bandwidth|channel_width)(?:$|\.)/i]);

  const update = (station: AirOsStation, next: Credentials) => {
    setCredentials((current) => ({ ...current, [station.id]: next }));
  };

  async function runAll() {
    if (running) return;
    const queue = stations.filter((station) => {
      if (!skipMissing) return true;
      const value = credentials[station.id];
      return Boolean(value?.username.trim() && value?.password && station.ip);
    });
    if (!queue.length) return;
    setRunning(true);
    setReport([]);
    try {
      for (const station of queue) {
        setReport((current) => [...current, { stationId: station.id, state: 'running' }]);
        const login = credentials[station.id];
        try {
          const result = await connection.runSpeedTest({ ip: station.ip, username: login.username, password: login.password });
          setReport((current) => current.map((row) => row.stationId === station.id ? { ...row, state: 'done', result } : row));
        } catch (reason) {
          const error = reason instanceof Error ? reason.message : 'فشل اختبار هذا الجهاز.';
          setReport((current) => current.map((row) => row.stationId === station.id ? { ...row, state: 'error', error } : row));
        }
      }
    } finally { setRunning(false); }
  }

  return <section className="space-y-4" aria-labelledby="stations-heading">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="stations-heading" className="text-lg font-bold">الأجهزة المرتبطة واختبار Speed</h2>
        <p className="mt-1 text-sm text-slate-400">عنوان IP يُقرأ من قائمة المحطات تلقائيًا. أدخل بيانات كل جهاز في بطاقته؛ لن تُستخدم بيانات جهاز لمحطة أخرى.</p>
      </div>
      <div className="rounded-lg border border-blue-400/20 bg-blue-400/10 px-3 py-2 text-sm">
        القناة الحالية: <b dir="ltr">{frequency || 'غير متاحة'}{frequency && !/mhz/i.test(frequency) ? ' MHz' : ''}</b>
        {channel && <span className="mr-3">رقم القناة: <b dir="ltr">{channel}</b></span>}
        {width && <span className="mr-3">عرضها: <b dir="ltr">{width}</b></span>}
      </div>
    </div>

    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-slate-900 p-3">
      <label className="flex items-center gap-2 text-sm text-slate-200">
        <input type="checkbox" checked={skipMissing} onChange={(event) => setSkipMissing(event.target.checked)} />
        تجاوز الأجهزة التي لم أُدخل لها بيانات دخول
      </label>
      <span className="text-xs text-slate-400">{eligible.length} بياناتها مكتملة من أصل {stations.length}</span>
    </div>

    {stations.length === 0 ? <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100">
      لم يتم العثور على سجلات محطات قابلة للتعرّف في بيانات الحالة التي أعادها الجهاز. لن أخمّن قائمة الأجهزة من بيانات غير مؤكدة. افتح الاستجابة الأصلية للتشخيص وأرسلها بعد حذف كلمات المرور وأي بيانات حساسة إذا رغبت بتوسيع التوافق.
    </div> : <div className="space-y-3">{stations.map((station) => <StationCard key={station.id} station={station} credentials={credentials[station.id] ?? { username: '', password: '' }} onChange={(next) => update(station, next)} />)}</div>}

    <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4">
      <h3 className="font-bold text-amber-100">تشغيل أداة Speed على الأجهزة</h3>
      <p className="text-sm text-amber-100/90">يكتشف التطبيق خيار Speed Test ونموذجه من صفحة airOS، ثم يملأ IP المحطة وبياناتها ويشغّل الاختبار بالتتابع. إذا لم يتعرّف بدقة على الصفحة أو الحقول، يوقف الإرسال ولا يستخدم طلبًا تخمينيًا.</p>
      <p className="text-xs text-amber-100/75">المحطات المؤهلة حاليًا: {eligible.length}. نتائج هذا التشغيل فقط، وكلمات المرور لا تُحفظ بعد إغلاق الجلسة.</p>
      <button type="button" onClick={runAll} disabled={running || eligible.length === 0} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{running ? 'جارٍ اختبار المحطات بالتتابع…' : 'تشغيل Speed للمحطات المجهزة'}</button>
      {!!report.length && <div className="space-y-2" aria-live="polite">{report.map((row) => {
        const station = stations.find((item) => item.id === row.stationId);
        return <div key={row.stationId} className="rounded-lg border border-slate-700 bg-slate-950/70 p-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2"><b>{station?.name ?? row.stationId}</b><span dir="ltr">{station?.ip || 'IP غير متاح'}</span></div>
          <div className="mt-1 text-[11px] text-slate-500" dir="ltr">MAC: {station?.mac ?? row.stationId}</div>
          {row.state === 'running' && <p className="mt-2 text-blue-200">الاختبار جارٍ…</p>}
          {row.state === 'error' && <p className="mt-2 text-red-200">{row.error}</p>}
          {row.result && <div className="mt-2 grid grid-cols-3 gap-2"><Metric label="RX" value={row.result.rx || 'غير موجود'} /><Metric label="TX" value={row.result.tx || 'غير موجود'} /><Metric label="Total" value={row.result.total || 'غير موجود'} /></div>}
        </div>;
      })}</div>}
      {!skipMissing && eligible.length < stations.length && <p className="text-xs text-amber-100">إيقاف خيار التجاوز لا يرسل طلبًا ببيانات فارغة؛ المحطات غير المجهّزة تبقى خارج الاختبار.</p>}
    </div>

    <details className="rounded-lg border border-slate-800 bg-slate-900/50 p-3" open={showRaw} onToggle={(event) => setShowRaw((event.currentTarget as HTMLDetailsElement).open)}>
      <summary className="cursor-pointer text-xs text-slate-400">عرض سجلات المحطات الخام للتوافق</summary>
      <pre dir="ltr" className="mt-3 max-h-72 overflow-auto whitespace-pre-wrap break-all text-[10px] text-slate-300">{JSON.stringify(stations.map((station) => station.raw), null, 2)}</pre>
    </details>
  </section>;
}
