import { getSetting } from '../db.js';
import { decryptSecret } from '../crypto.js';

export class AiNotConfiguredError extends Error {
  constructor(message = 'Generowanie AI nie jest skonfigurowane. Administrator musi dodać klucz API i model w panelu: Ustawienia AI.') {
    super(message);
    this.name = 'AiNotConfiguredError';
    this.code = 'AI_NOT_CONFIGURED';
  }
}

export class AiProviderError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'AiProviderError';
    this.status = status;
    this.code = 'AI_PROVIDER_ERROR';
  }
}

export function getAiConfig() {
  const provider = getSetting('ai_provider') === 'anthropic' ? 'anthropic' : 'openai';
  const storedKey = getSetting('ai_api_key');
  const apiKey = decryptSecret(storedKey);
  return {
    provider,
    baseUrl: String(getSetting('ai_base_url') || (provider === 'anthropic' ? 'https://api.anthropic.com' : 'https://api.openai.com/v1')).replace(/\/+$/, ''),
    model: String(getSetting('ai_model') || '').trim(),
    apiKey,
    hasStoredKey: Boolean(storedKey),
    temperature: Number(getSetting('ai_temperature') ?? 0.2),
    maxTokens: Number(getSetting('ai_max_tokens') ?? 12000)
  };
}

export function isAiConfigured() {
  const cfg = getAiConfig();
  return Boolean(cfg.apiKey && cfg.model && cfg.baseUrl);
}

function providerMessageFromError(status, bodyText, provider) {
  let detail = '';
  try {
    const parsed = JSON.parse(bodyText);
    detail = parsed?.error?.message || parsed?.message || parsed?.error || '';
    const meta = parsed?.error?.metadata;
    if (meta && (meta.raw || meta.provider_name)) {
      detail = `${detail} [${meta.provider_name || 'dostawca'}: ${String(meta.raw || '').replace(/\s+/g, ' ').slice(0, 200)}]`;
    }
  } catch {
    detail = String(bodyText || '').replace(/\s+/g, ' ').slice(0, 240);
  }
  const suffix = detail ? ` Szczegóły: ${String(detail).slice(0, 300)}` : '';
  if (status === 401 || status === 403) return `Dostawca AI odrzucił klucz API (HTTP ${status}). Sprawdź klucz w Ustawieniach AI.${suffix}`;
  if (status === 404) return `Nie znaleziono modelu lub endpointu u dostawcy AI (HTTP 404). Sprawdź adres API i nazwę modelu.${suffix}`;
  if (status === 429) {
    const lowerBody = String(bodyText || '').toLowerCase();
    const noBalance = lowerBody.includes('insufficient_quota') || lowerBody.includes('no credits') || lowerBody.includes('exceeded your current quota') || lowerBody.includes('credit balance') || lowerBody.includes('billing');
    if (noBalance) return `Konto u dostawcy AI nie ma środków lub wyczerpał się limit (HTTP 429). Doładuj konto u dostawcy albo użyj innego klucza lub dostawcy.${suffix}`;
    return `Dostawca AI ograniczył liczbę zapytań lub limit konta (HTTP 429). Spróbuj ponownie później.${suffix}`;
  }
  if (status >= 500) return `Dostawca AI ma chwilowy problem (HTTP ${status}). Spróbuj ponownie.${suffix}`;
  return `Błąd dostawcy AI (HTTP ${status}).${suffix}`;
}

function extractOpenAiContent(data) {
  const msg = data?.choices?.[0]?.message;
  if (!msg) return '';
  if (typeof msg.content === 'string') return msg.content;
  if (Array.isArray(msg.content)) {
    return msg.content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  return '';
}

/**
 * Jedna, czysta warstwa wywolan modelu. Obsluguje OpenAI-compatible (OpenAI, OpenRouter, Groq, DeepSeek, Ollama itd.)
 * oraz Anthropic Messages API. Klucz nigdy nie jest logowany.
 */
export async function callAi(messages, options = {}) {
  const cfg = { ...getAiConfig(), ...(options.config || {}) };
  if (!cfg.apiKey) throw new AiNotConfiguredError();
  if (!cfg.model) throw new AiNotConfiguredError('Nie ustawiono modelu AI. Administrator musi wybrać model w Ustawieniach AI.');
  if (!cfg.baseUrl) throw new AiNotConfiguredError('Nie ustawiono adresu API dostawcy AI.');
  const maxTokens = options.maxTokens || cfg.maxTokens;
  const temperature = options.temperature ?? cfg.temperature;
  const fetchImpl = options.fetchImpl || fetch;
  const timeoutMs = options.timeoutMs || 240000;

  let url;
  let headers;
  let body;
  if (cfg.provider === 'anthropic') {
    url = /\/v1$/.test(cfg.baseUrl) ? `${cfg.baseUrl}/messages` : `${cfg.baseUrl}/v1/messages`;
    headers = {
      'content-type': 'application/json',
      'x-api-key': cfg.apiKey,
      'anthropic-version': '2023-06-01'
    };
    const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
    body = {
      model: cfg.model,
      max_tokens: maxTokens,
      temperature,
      system,
      messages: messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role, content: m.content }))
    };
  } else {
    url = `${cfg.baseUrl}/chat/completions`;
    headers = {
      'content-type': 'application/json',
      authorization: `Bearer ${cfg.apiKey}`
    };
    body = {
      model: cfg.model,
      messages,
      temperature,
      max_tokens: maxTokens,
      stream: false
    };
  }

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new AiProviderError('Dostawca AI nie odpowiedział na czas. Spróbuj ponownie.', 504);
    }
    throw new AiProviderError(`Nie można połączyć się z dostawcą AI. Sprawdź adres API i dostęp do internetu. (${String(err?.cause?.code || err?.message || 'błąd sieci').slice(0, 120)})`, 502);
  }

  const raw = await response.text();
  if (!response.ok) {
    throw new AiProviderError(providerMessageFromError(response.status, raw, cfg.provider), response.status);
  }
  let data;
  try { data = JSON.parse(raw); } catch {
    throw new AiProviderError('Dostawca AI zwrócił odpowiedź, której nie można odczytać.', 502);
  }
  let content = '';
  if (cfg.provider === 'anthropic') {
    content = Array.isArray(data.content) ? data.content.filter((b) => b.type === 'text').map((b) => b.text).join('') : '';
  } else {
    content = extractOpenAiContent(data);
  }
  if (!content || !content.trim()) {
    const finish = data?.choices?.[0]?.finish_reason || data?.stop_reason || '';
    throw new AiProviderError(`Model AI zwrócił pustą odpowiedź${finish ? ` (finish_reason: ${finish})` : ''}. Spróbuj ponownie lub zwiększ limit tokenów.`, 502);
  }
  return {
    content,
    usage: data.usage || null,
    model: data.model || cfg.model,
    finishReason: data?.choices?.[0]?.finish_reason || data?.stop_reason || null
  };
}

export async function testAiConnection() {
  const started = Date.now();
  const result = await callAi(
    [
      { role: 'system', content: 'Jesteś testerem połączenia. Odpowiedz dokładnie jednym słowem: OK' },
      { role: 'user', content: 'Test połączenia.' }
    ],
    { maxTokens: 1024, temperature: 0, timeoutMs: 60000 }
  );
  return { ok: true, model: result.model, latencyMs: Date.now() - started, reply: result.content.trim().slice(0, 80) };
}
