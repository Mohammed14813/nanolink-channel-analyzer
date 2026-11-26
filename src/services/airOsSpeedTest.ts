export interface SpeedPageResponse {
  status: number;
  body: string;
  location?: string;
}
export interface SpeedTestTarget { ip: string; username: string; password: string; }
export interface SpeedTestResult { rx: string; tx: string; total: string; rawText: string; }
export type PageGet = (path: string) => Promise<SpeedPageResponse>;
export type FormPost = (path: string, data: string, timeoutMs: number) => Promise<SpeedPageResponse>;

function decode(value: string): string {
  return value.replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'").replace(/&lt;/gi, '<').replace(/&gt;/gi, '>');
}
function attrs(source: string): Record<string, string> {
  const result: Record<string, string> = {};
  const re = /([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) result[match[1].toLowerCase()] = decode(match[2] ?? match[3] ?? match[4] ?? '');
  return result;
}
function plainText(html: string): string {
  return decode(html.replace(/<script\b[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}
function localPath(value: string, current = '/index.cgi'): string {
  const base = new URL(current, 'http://air-os.local');
  const url = new URL(value || current, base);
  if (url.origin !== 'http://air-os.local') throw new Error('رفض التطبيق مسار أداة خارج العلبة المحلية.');
  return `${url.pathname}${url.search}`;
}
function optionForSpeed(html: string): string {
  const options = html.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi);
  for (const option of options) {
    if (/speed\s*test/i.test(plainText(option[2]))) return attrs(option[1]).value || '';
  }
  const links = html.matchAll(/<(?:a|iframe)\b([^>]*)>/gi);
  for (const link of links) {
    const a = attrs(link[1]);
    if (/speed\s*test/i.test(`${a.title ?? ''} ${a.href ?? ''} ${a.src ?? ''}`)) return a.href || a.src || '';
  }
  return '';
}
interface FormField { name: string; value: string; type: string; id: string; label: string; kind: 'input' | 'select' | 'textarea'; source: string; }
function fieldLabel(fragment: string, id: string, name: string): string {
  const labels = [...fragment.matchAll(/<label\b([^>]*)>([\s\S]*?)<\/label>/gi)];
  for (const m of labels) {
    const a = attrs(m[1]);
    if ((id && a.for === id) || (name && a.for === name)) return plainText(m[2]);
  }
  return '';
}
function readFields(form: string): FormField[] {
  const fields: FormField[] = [];
  const tags = /<(input|select|textarea)\b([^>]*)>(?:([\s\S]*?)<\/\1\s*>)?/gi;
  let m: RegExpExecArray | null;
  while ((m = tags.exec(form))) {
    const tag = m[1].toLowerCase() as FormField['kind'];
    const a = attrs(m[2]);
    if (!a.name || a.disabled !== undefined) continue;
    if (tag === 'input' && /^(?:submit|button|image|reset)$/i.test(a.type ?? '')) continue;
    let value = a.value ?? '';
    if (tag === 'select') {
      const choices = [...(m[3] ?? '').matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)].map((o) => attrs(o[1]).value ?? plainText(o[2]));
      const selected = [...(m[3] ?? '').matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)].find((o) => /\bselected\b/i.test(o[1]));
      value = selected ? (attrs(selected[1]).value ?? plainText(selected[2])) : choices[0] ?? '';
    } else if (tag === 'textarea') value = plainText(m[3] ?? '');
    fields.push({ name: a.name, value, type: a.type ?? '', id: a.id ?? '', label: fieldLabel(form, a.id ?? '', a.name), kind: tag, source: m[0] });
  }
  return fields;
}
function findField(fields: FormField[], kind: 'ip' | 'user' | 'password'): FormField | undefined {
  const semantic = (f: FormField) => `${f.name} ${f.id} ${f.label}`.toLowerCase();
  if (kind === 'password') return fields.find((f) => f.type === 'password') ?? fields.find((f) => /password|passwd|\bpass\b/.test(semantic(f)));
  if (kind === 'user') return fields.find((f) => /username|user_name|\buser\b|login/.test(semantic(f)) && f.type !== 'password');
  return fields.find((f) => /destination.*ip|remote.*ip|\bip\b|address|target/.test(semantic(f)));
}
function findRunControl(form: string): string {
  const candidates = [...form.matchAll(/<(?:button|input)\b([^>]*)>(?:([\s\S]*?)<\/button\s*>)?/gi)];
  for (const m of candidates) {
    const a = attrs(m[1]);
    const caption = `${a.value ?? ''} ${plainText(m[2] ?? '')} ${a.title ?? ''}`;
    if (/run\s*test|start\s*test|run\b/i.test(caption) && a.name) return `${encodeURIComponent(a.name)}=${encodeURIComponent(a.value ?? plainText(m[2] ?? ''))}`;
  }
  return '';
}
function resultValue(text: string, name: 'RX' | 'TX' | 'Total'): string {
  const pattern = new RegExp(`\\b${name}\\b\\s*[:=]?\\s*([0-9]+(?:\\.[0-9]+)?\\s*(?:K?bps|M?bps|Gbps)?)`, 'i');
  return pattern.exec(text)?.[1]?.trim() ?? '';
}

/** Discover the Speed Test page from airOS's own Tools menu, then submit only a recognized form. */
export async function runDiscoveredSpeedTest(getPage: PageGet, postForm: FormPost, target: SpeedTestTarget): Promise<SpeedTestResult> {
  if (!target.ip || !target.username.trim() || !target.password) throw new Error('أدخل IP واسم المستخدم وكلمة المرور الخاصة بهذه المحطة أولًا.');
  const shell = await getPage('/index.cgi');
  const route = optionForSpeed(shell.body);
  if (!route) throw new Error('لم أتعرف على خيار Speed Test في قائمة Tools التي أعادها الجهاز. لم تُرسل أي بيانات.');
  const pagePath = localPath(route);
  const page = await getPage(pagePath);
  const forms = [...page.body.matchAll(/<form\b([^>]*)>([\s\S]*?)<\/form>/gi)];
  const candidate = forms.find((f) => /speed\s*test/i.test(plainText(f[2]))) ?? (forms.length === 1 ? forms[0] : undefined);
  if (!candidate) throw new Error('ظهرت صفحة الأداة لكن نموذج Speed Test لم يكن قابلًا للتعرّف. لم تُرسل أي بيانات.');
  const formAttrs = attrs(candidate[1]);
  const method = (formAttrs.method ?? 'GET').toUpperCase();
  if (method !== 'POST') throw new Error('نموذج Speed Test لا يستخدم POST؛ أوقف التطبيق الإرسال لتجنّب تخمين سلوك الأداة.');
  const fields = readFields(candidate[2]);
  const ipField = findField(fields, 'ip');
  const userField = findField(fields, 'user');
  const passwordField = findField(fields, 'password');
  if (!ipField || !userField || !passwordField) throw new Error('تعذر تحديد حقول IP وUser وPassword بدقة من النموذج. لم تُرسل أي بيانات.');
  let selectedIpValue = target.ip;
  if (ipField.kind === 'select') {
    const options = [...ipField.source.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/gi)].map((o) => ({ value: attrs(o[1]).value ?? plainText(o[2]), label: plainText(o[2]) }));
    const matched = options.find((option) => option.value === target.ip || option.label.includes(target.ip));
    if (!matched) throw new Error('IP المحطة غير موجود في قائمة وجهات Speed Test؛ لم تُرسل أي بيانات.');
    selectedIpValue = matched.value;
  }
  const values = new Map(fields.map((f) => [f.name, f.value]));
  values.set(ipField.name, selectedIpValue);
  values.set(userField.name, target.username.trim());
  values.set(passwordField.name, target.password);
  const pairs = [...values].map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
  const control = findRunControl(candidate[2]);
  if (control) pairs.push(control);
  const action = localPath(formAttrs.action ?? pagePath, pagePath);
  const response = await postForm(action, pairs.join('&'), 90000);
  let resultBody = response.body;
  if (response.status >= 300 && response.status < 400 && response.location) {
    resultBody = (await getPage(localPath(response.location, action))).body;
  }
  const text = plainText(resultBody);
  const result = { rx: resultValue(text, 'RX'), tx: resultValue(text, 'TX'), total: resultValue(text, 'Total'), rawText: text };
  if (!result.rx && !result.tx && !result.total) throw new Error('تم إرسال نموذج الأداة، لكن الاستجابة لم تتضمن نتيجة RX/TX/Total قابلة للاستخراج.');
  return result;
}
