import { FormEvent, useState } from 'react';
import { Btn, Card, Field, inp } from '../components/ui';
import { CertificateInfo, connectReal, ConnectInput, DeviceProtocol, probeDeviceCertificate, RealConnection } from '../services/real';

export default function Connect({ onConnected }: { onConnected: (connection: RealConnection) => void }) {
  const [ip, setIp] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [protocol, setProtocol] = useState<DeviceProtocol>('https');
  const [port, setPort] = useState('443');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<ConnectInput | null>(null);
  const [certificate, setCertificate] = useState<CertificateInfo | null>(null);

  async function finishConnection(input: ConnectInput, tlsPin = '') {
    const connection = await connectReal(input, tlsPin);
    setPassword('');
    setCertificate(null);
    setPending(null);
    onConnected(connection);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const input: ConnectInput = { ip: ip.trim(), username: username.trim(), password, protocol, port };
    try {
      if (protocol === 'https') {
        const info = await probeDeviceCertificate(input);
        setPending(input);
        setCertificate(info);
      } else {
        await finishConnection(input);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'تعذر الاتصال. تحقق من بيانات الجهاز والشبكة.');
    } finally {
      setBusy(false);
    }
  }

  async function approveCertificate() {
    if (!pending || !certificate || busy) return;
    setBusy(true);
    setError('');
    try { await finishConnection(pending, certificate.sha256); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'تعذر تسجيل الدخول إلى العلبة.'); }
    finally { setBusy(false); }
  }

  function cancelCertificate() {
    setCertificate(null);
    setPending(null);
    setPassword('');
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 p-4" dir="rtl">
      <section className="w-full max-w-md space-y-4">
        <div className="text-center">
          <div className="text-2xl font-bold text-blue-400">NanoLink</div>
          <h1 className="mt-2 text-xl font-bold">الاتصال بعلبة الشبكة</h1>
          <p className="mt-2 text-sm text-slate-300">أدخل بيانات العلبة التي تملك صلاحية إدارتها. سيقرأ التطبيق معلوماتها بعد نجاح المصادقة.</p>
        </div>
        <Card>
          <form className="space-y-4" onSubmit={submit}>
            <Field label="عنوان IP للعلبة">
              <input autoFocus required inputMode="decimal" autoComplete="off" className={inp} dir="ltr" placeholder="192.168.1.20" value={ip} onChange={(event) => setIp(event.target.value)} />
            </Field>
            <Field label="اسم المستخدم">
              <input required autoComplete="username" className={inp} dir="ltr" value={username} onChange={(event) => setUsername(event.target.value)} />
            </Field>
            <Field label="كلمة المرور">
              <input required type="password" autoComplete="current-password" className={inp} dir="ltr" value={password} onChange={(event) => setPassword(event.target.value)} />
            </Field>
            <button type="button" className="text-sm text-blue-300 underline" onClick={() => setShowAdvanced((value) => !value)}>
              {showAdvanced ? 'إخفاء إعدادات الاتصال' : 'إعدادات الاتصال المتقدمة'}
            </button>
            {showAdvanced && <div className="grid grid-cols-2 gap-3">
              <Field label="البروتوكول">
                <select className={inp} value={protocol} onChange={(event) => { const value = event.target.value as DeviceProtocol; setProtocol(value); setPort(value === 'https' ? '443' : '80'); }}>
                  <option value="https">HTTPS — مشفر</option>
                  <option value="http">HTTP — غير مشفر</option>
                </select>
              </Field>
              <Field label="المنفذ">
                <input required inputMode="numeric" className={inp} dir="ltr" value={port} onChange={(event) => setPort(event.target.value)} />
              </Field>
              {protocol === 'http' && <p className="col-span-2 rounded-lg bg-amber-500/10 p-2 text-xs text-amber-200">تنبيه: HTTP يرسل بيانات الدخول دون تشفير. استخدمه فقط على شبكة موثوقة، وفضّل HTTPS متى أمكن.</p>}
            </div>}
            {error && <div role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
            <Btn disabled={busy}>{busy ? 'جارٍ التحقق من الجهاز...' : 'اتصال وفحص الدخول'}</Btn>
          </form>
        </Card>
        <p className="text-center text-xs text-slate-500">كلمة المرور لا تُرسل إلى خدمة خارجية ولا تُحفظ في التخزين الدائم. في HTTPS، لا تُرسل كلمة المرور إلا بعد موافقتك على بصمة شهادة هذا الجهاز.</p>
      </section>

      {certificate && pending && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4" role="dialog" aria-modal="true" aria-labelledby="certificate-title">
        <Card className="w-full max-w-lg space-y-4 border-amber-500/40">
          <div>
            <h2 id="certificate-title" className="text-lg font-bold text-amber-200">تأكيد شهادة HTTPS للعلبة</h2>
            <p className="mt-2 text-sm text-slate-200">Android لا يثق تلقائيًا بشهادة هذه العلبة، ولا توجد جهة خارجية تتحقق من هويتها عند أول اتصال. لم تُرسل كلمة المرور بعد. وافق فقط إذا كنت متأكدًا أن هذا عنوان جهازك وعلى شبكة موثوقة؛ سيُثبّت التطبيق البصمة لهذه الجلسة ويرفض أي شهادة مختلفة.</p>
          </div>
          <div className="space-y-2 rounded-lg bg-slate-950 p-3 text-xs">
            <div><span className="text-slate-400">عنوان الجهاز: </span><b dir="ltr">{pending.ip}</b></div>
            <div className="break-all"><span className="text-slate-400">Subject: </span><span dir="ltr">{certificate.subject}</span></div>
            <div className="break-all"><span className="text-slate-400">Issuer: </span><span dir="ltr">{certificate.issuer}</span></div>
            <div><span className="text-slate-400">صالحة حتى: </span><span dir="ltr">{certificate.validUntil}</span></div>
            <div className="break-all"><span className="text-slate-400">بصمة SHA-256: </span><b dir="ltr">{certificate.sha256.match(/.{1,4}/g)?.join(':')}</b></div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn onClick={approveCertificate} disabled={busy}>{busy ? 'جارٍ الاتصال...' : 'أثق بهذه الشهادة وأتابع'}</Btn>
            <Btn kind="sec" onClick={cancelCertificate} disabled={busy}>إلغاء وعدم إرسال كلمة المرور</Btn>
          </div>
        </Card>
      </div>}
    </main>
  );
}
