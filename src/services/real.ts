import { Capacitor, registerPlugin } from '@capacitor/core';

export type DeviceProtocol = 'https' | 'http';
export interface ConnectInput {
  ip: string;
  username: string;
  password: string;
  protocol: DeviceProtocol;
  port: string;
}
export interface CertificateInfo {
  sha256: string;
  subject: string;
  issuer: string;
  validUntil: string;
}
export interface AirOsSnapshot {
  model: string;
  family: 'M2' | 'M5' | 'غير معروف';
  firmware: string;
  status: Record<string, unknown>;
  publicInfo: Record<string, unknown>;
  readAt: string;
}
export interface RealConnection {
  ip: string;
  protocol: DeviceProtocol;
  port: number;
  family: AirOsSnapshot['family'];
  model: string;
  firmware: string;
  initialSnapshot: AirOsSnapshot;
  readStatus: () => Promise<AirOsSnapshot>;
}
interface NativeResponse { data: unknown; status: number; headers: Record<string, string>; }
interface AirOsNativePlugin {
  probeCertificate(options: { url: string }): Promise<CertificateInfo>;
  request(options: { url: string; method: 'GET' | 'POST'; headers: Record<string, string>; data?: string; tlsPin?: string }): Promise<NativeResponse>;
}
const AirOsHttp = registerPlugin<AirOsNativePlugin>('AirOsHttp');

function isPrivateIPv4(value: string): boolean {
  const parts = value.trim().split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) return false;
  const [a, b] = parts.map(Number);
  return a === 10 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31 || a === 169 && b === 254;
}
function validateInput(input: ConnectInput): number {
  if (!isPrivateIPv4(input.ip)) throw new Error('أدخل عنوان IPv4 خاصًا بالشبكة المحلية، مثل 192.168.1.20 أو 10.0.0.5.');
  if (!input.username.trim()) throw new Error('أدخل اسم المستخدم.');
  if (!input.password) throw new Error('أدخل كلمة المرور.');
  const port = Number(input.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('رقم المنفذ غير صالح.');
  if (!Capacitor.isNativePlatform()) throw new Error('لحماية بيانات الدخول، الاتصال المباشر متاح من تطبيق Android المثبّت فقط.');
  return port;
}
function flattenValues(value: unknown, path = ''): Array<[string, string]> {
  if (value === null || value === undefined) return [];
  if (typeof value !== 'object') return [[path.toLowerCase(), String(value)]];
  if (Array.isArray(value)) return value.flatMap((item, index) => flattenValues(item, `${path}.${index}`));
  return Object.entries(value as Record<string, unknown>).flatMap(([key, item]) => flattenValues(item, path ? `${path}.${key}` : key));
}
function findValue(data: Record<string, unknown>, keyPattern: RegExp): string {
  return flattenValues(data).find(([key, value]) => keyPattern.test(key) && value.trim() !== '')?.[1] ?? '';
}
function detectFamily(model: string, details: Record<string, unknown>): AirOsSnapshot['family'] {
  const text = `${model} ${flattenValues(details).map(([, value]) => value).join(' ')}`.toLowerCase();
  if (/nanostation\s*m\s*2|\bm2\b|airgrid\s*m2|rocket\s*m2|bullet\s*m2/.test(text)) return 'M2';
  if (/nanostation\s*m\s*5|\bm5\b|airgrid\s*m5|rocket\s*m5|bullet\s*m5|nanobridge\s*m5/.test(text)) return 'M5';
  return 'غير معروف';
}
function errorForNetwork(error: unknown, protocol: DeviceProtocol): Error {
  const raw = error instanceof Error ? error.message : String(error);
  const requestContext = raw.match(/\[(?:GET|POST) ([^\]]+)\]/i)?.[1];
  if (/HTTP 304/i.test(raw)) {
    const route = requestContext ? ` على المسار ${requestContext}` : '';
    return new Error(`رد الجهاز بالرمز 304 Not Modified${route}. هذا ليس تحويلًا مثل 302؛ لا توجد بيانات جديدة في الرد. إذا تكرر بعد تعطيل التخزين المؤقت، أرسل هذه الرسالة كاملة.`);
  }
  if (/HTTP 302/i.test(raw)) return new Error('العلبة أعادت توجيه الطلب (HTTP 302). غالبًا تفرض HTTPS؛ اختر HTTPS والمنفذ 443 من إعدادات الاتصال.');
  if (/certificate changed after approval/i.test(raw)) return new Error('تغيّرت شهادة العلبة بين الفحص ومحاولة الدخول. أعد المحاولة؛ لم تُرسل بيانات الدخول عبر الشهادة الجديدة.');
  if (/SSLHandshakeException|CertPathValidatorException|certificate|trust anchor|SSLHandshake/i.test(raw)) {
    return new Error(`تعذر إكمال مصافحة HTTPS مع شهادة العلبة. التطبيق يتعامل مع التحذير تلقائيًا ولا يحتاج موافقة يدوية. التفاصيل التقنية: ${raw}`);
  }
  if (/ConnectException|ECONNREFUSED|Connection refused/i.test(raw)) return new Error(`تم الوصول إلى الشبكة لكن المنفذ ${protocol === 'https' ? '443/HTTPS' : '80/HTTP'} يرفض الاتصال. تحقق من منفذ الإدارة والبروتوكول.`);
  if (/SocketTimeoutException|timeout|timed out/i.test(raw)) {
    const stage = requestContext ? ` أثناء طلب ${requestContext}` : ' أثناء فحص شهادة HTTPS قبل تسجيل الدخول';
    return new Error(`انتهت المهلة${stage}. المنفذ 443 يرد على فحص TCP، لكن طلب التطبيق لم يكتمل. أرسل هذه الرسالة كاملة للتشخيص.`);
  }
  if (/UnknownHostException|unable to resolve/i.test(raw)) return new Error('تعذر العثور على عنوان الجهاز. راجع عنوان IP.');
  if (/failed to fetch|network|cleartext/i.test(raw)) return new Error(protocol === 'https'
    ? 'تعذر إكمال اتصال HTTPS. تحقق من منفذ الإدارة أو أعد تأكيد شهادة الجهاز.'
    : 'تعذر إكمال اتصال HTTP. تحقق من الشبكة ومنفذ الإدارة.');
  return new Error(raw || 'تعذر الاتصال بالجهاز.');
}
function parseSetCookie(headers: Record<string, string>): string {
  const raw = Object.entries(headers).find(([key]) => key.toLowerCase() === 'set-cookie')?.[1] ?? '';
  return raw.split(/,\s*(?=[!#$%&'*+\-.^_`|~0-9A-Za-z]+=)/).map((part) => part.split(';', 1)[0].trim()).filter(Boolean).join('; ');
}
function parseJsonPayload(data: unknown): Record<string, unknown> {
  let parsed = data;
  if (typeof data === 'string') {
    try { parsed = JSON.parse(data); }
    catch { throw new Error('استجاب الجهاز بصفحة HTML بدل بيانات الحالة. قد يكون إصدار airOS قديمًا أو لم تكتمل المصادقة.'); }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('صيغة استجابة airOS غير مدعومة.');
  const result = parsed as Record<string, unknown>;
  const rc = findValue(result, /(^|\.)rc$/i).toLowerCase();
  if (rc && !['ok', 'success', '0'].includes(rc)) throw new Error('رفض الجهاز الطلب. تحقق من بيانات الدخول أو صلاحيات الحساب.');
  return result;
}

export async function probeDeviceCertificate(input: ConnectInput): Promise<CertificateInfo> {
  const port = validateInput(input);
  if (input.protocol !== 'https') throw new Error('فحص الشهادة متاح عند اختيار HTTPS فقط.');
  try {
    // This request reads only the certificate and sends no username or password.
    return await AirOsHttp.probeCertificate({ url: `https://${input.ip}:${port}/` });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw errorForNetwork(new Error(`[GET / certificate-probe] ${detail}`), 'https');
  }
}

export async function connectReal(input: ConnectInput, tlsPin = ''): Promise<RealConnection> {
  const port = validateInput(input);
  if (input.protocol === 'https' && !/^[A-Fa-f0-9]{64}$/.test(tlsPin)) throw new Error('يلزم تأكيد شهادة HTTPS الخاصة بالعلبة قبل تسجيل الدخول.');
  const baseUrl = `${input.protocol}://${input.ip}:${port}`;
  let sessionCookie = '';
  const request = async (path: string, method: 'GET' | 'POST' = 'GET', body?: string, contentType = 'application/json'): Promise<Record<string, unknown>> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Cache-Control': 'no-cache, no-store',
      Pragma: 'no-cache',
    };
    if (body !== undefined) headers['Content-Type'] = contentType;
    if (sessionCookie) headers.Cookie = sessionCookie;
    let response: NativeResponse;
    try {
      response = await AirOsHttp.request({
        url: `${baseUrl}${path}`, method, headers, data: body,
        tlsPin: input.protocol === 'https' ? tlsPin : undefined,
      });
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`[${method} ${path}] ${detail}`);
    }
    const refreshedCookie = parseSetCookie(response.headers ?? {});
    if (refreshedCookie) sessionCookie = refreshedCookie;
    if (response.status === 401 || response.status === 403) throw new Error('رفض الجهاز تسجيل الدخول. تحقق من اسم المستخدم وكلمة المرور.');
    if (response.status === 302) throw new Error(`[${method} ${path}] HTTP 302 redirect`);
    if (response.status === 304) throw new Error(`[${method} ${path}] HTTP 304 Not Modified`);
    if (response.status < 200 || response.status >= 300) throw new Error(`[${method} ${path}] رد الجهاز برمز HTTP ${response.status}.`);
    return parseJsonPayload(response.data);
  };
  const authenticate = async () => {
    let login: Record<string, unknown>;
    try {
      login = await request('/api/auth', 'POST', JSON.stringify({ username: input.username.trim(), password: input.password }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/HTTP (400|405|415)/.test(message)) throw error;
      login = await request('/api/auth', 'POST', new URLSearchParams({ username: input.username.trim(), password: input.password }).toString(), 'application/x-www-form-urlencoded; charset=UTF-8');
    }
    const authError = findValue(login, /(^|\.)(error|message)$/i);
    if (authError && /invalid|incorrect|failed|denied|خطأ/i.test(authError)) throw new Error('اسم المستخدم أو كلمة المرور غير صحيحين.');
  };
  try {
    await authenticate();
    const [publicInfo, status] = await Promise.all([request('/api/info/public'), request('/status.cgi')]);
    const model = findValue(publicInfo, /(^|\.)(board|boardname|model|devicemodel|product)$/i)
      || findValue(status, /(^|\.)(board|boardname|model|devicemodel|product)$/i) || 'لم يحدده الجهاز';
    const firmware = findValue(publicInfo, /(^|\.)(firmware|version|fwversion|build)$/i)
      || findValue(status, /(^|\.)(firmware|version|fwversion|build)$/i) || 'غير متاح';
    const family = detectFamily(model, publicInfo);
    const snapshot: AirOsSnapshot = { model, family, firmware, status, publicInfo, readAt: new Date().toISOString() };
    return {
      ip: input.ip, protocol: input.protocol, port, family, model, firmware, initialSnapshot: snapshot,
      readStatus: async () => {
        try {
          await authenticate();
          const [nextPublicInfo, nextStatus] = await Promise.all([request('/api/info/public'), request('/status.cgi')]);
          const nextModel = findValue(nextPublicInfo, /(^|\.)(board|boardname|model|devicemodel|product)$/i)
            || findValue(nextStatus, /(^|\.)(board|boardname|model|devicemodel|product)$/i) || model;
          const nextFirmware = findValue(nextPublicInfo, /(^|\.)(firmware|version|fwversion|build)$/i)
            || findValue(nextStatus, /(^|\.)(firmware|version|fwversion|build)$/i) || firmware;
          return { model: nextModel, family: detectFamily(nextModel, nextPublicInfo), firmware: nextFirmware, publicInfo: nextPublicInfo, status: nextStatus, readAt: new Date().toISOString() };
        } catch (error) { throw errorForNetwork(error, input.protocol); }
      },
    };
  } catch (error) { throw errorForNetwork(error, input.protocol); }
}
