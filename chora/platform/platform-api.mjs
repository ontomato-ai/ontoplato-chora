import { readFile } from 'node:fs/promises';
import { publicEncrypt, constants } from 'node:crypto';

export const origin = new URL(process.env.ONTO_URL || 'http://127.0.0.1:3000').origin;
export const asset = '/api/data-query';
export async function loginEncryption() {
  const { data } = await request(asset + '/sso/publicKey');
  const key = data.publicKey.includes('BEGIN') ? data.publicKey : `-----BEGIN PUBLIC KEY-----\n${data.publicKey}\n-----END PUBLIC KEY-----`;
  return value => publicEncrypt({ key, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(value)).toString('base64');
}
export async function authenticate(domain, user, password) {
  if (!password) throw new Error('本机部署未提供已有管理员凭据');
  const encrypt = await loginEncryption();
  const login = await request(asset + '/sso/doLogin', {
    method: 'POST', body: { loginCode: encrypt(user), password: encrypt(password), ...(domain ? {domainId:domain} : {}) }
  });
  if (!login.data?.tk || (domain && login.data.user?.domainId !== domain)) throw new Error('本机管理会话未进入指定测试域');
  return (url, options) => request(url, options, login.data.tk);
}

async function request(url, { method = 'GET', body, optional = false, idempotencyKey } = {}, token, apiKey) {
  const headers = { 'Accept-Language': 'zh-CN', ...(token ? { tk: token } : {}), ...(apiKey ? { 'X-API-Key':apiKey } : {}) };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const response = await fetch(origin + url, {
    method, headers, signal: AbortSignal.timeout(45000),
    body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await response.text();
  const value = raw ? JSON.parse(raw) : {};
  if (optional && response.status === 404) return null;
  if (!response.ok || value.success === false) {
    const safe = url.includes('/sso/') ? '' : String(value.message ?? value.error ?? value.code ?? '').slice(0, 240);
    throw new Error(`${method} ${url} HTTP ${response.status} ${safe}`);
  }
  return value;
}

export async function withDomainAccess() {
  const key = process.env.PUMP_DEMO_DOMAIN_API_KEY ??
    (process.env.PUMP_DEMO_DOMAIN_KEY_FILE ? (await readFile(process.env.PUMP_DEMO_DOMAIN_KEY_FILE, 'utf8')).trim() : undefined);
  if (key) {
    const api = (url, options) => request(url, options, undefined, key);
    const scope = await api(asset+'/domain-config/metadata');
    if (!scope.data?.domainId) throw new Error('API Key 未进入业务域');
    if (process.env.PUMP_DEMO_EXPECTED_DOMAIN && process.env.PUMP_DEMO_EXPECTED_DOMAIN!==scope.data.domainId) {
      throw new Error('域凭据与目标域不匹配');
    }
    return api;
  }
  if (process.env.PUMP_DEMO_DOMAIN_PASSWORD_FILE && process.env.PUMP_DEMO_EXPECTED_DOMAIN) {
    const password = (await readFile(process.env.PUMP_DEMO_DOMAIN_PASSWORD_FILE, 'utf8')).trim();
    return authenticate(process.env.PUMP_DEMO_EXPECTED_DOMAIN, process.env.PUMP_DEMO_LOGIN ?? 'admin',password);
  }
  throw new Error('需要目标域管理员凭据文件或环境变量');
}
