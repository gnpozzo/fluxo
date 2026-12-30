// In-memory cache for discovered models across warm serverless invocations
let cachedModels = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora de caché

const LATEST_FLASH_MODEL = 'gemini-flash-latest';

async function getDynamicGeminiFlashModels(key, signal) {
  const now = Date.now();
  if (cachedModels?.length && now < cacheExpiry) return cachedModels;

  try {
    const timeout = AbortSignal.timeout(2500);
    const catalogSignal = signal ? AbortSignal.any([timeout, signal]) : timeout;
    const models = [];
    let pageToken;
    do {
      const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
      if (pageToken) url.searchParams.set('pageToken', pageToken);
      const response = await fetch(url, {
        headers: { 'x-goog-api-key': key },
        signal: catalogSignal
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      models.push(...(data.models || []));
      pageToken = data.nextPageToken;
    } while (pageToken);

    const version = name => name.match(/^gemini-([\d.]+)/i)[1];
    const flashModels = models
      .filter(model => model.supportedGenerationMethods?.includes('generateContent'))
      .map(model => (model.name || '').replace(/^models\//, ''))
      .filter(name => /^gemini-\d+(?:\.\d+)*-flash(?:-|$)/i.test(name) &&
        !/tts|audio|image|embedding|realtime|live|robotics/i.test(name))
      .sort((a, b) => version(b).localeCompare(version(a), 'en', { numeric: true }) ||
        a.localeCompare(b, 'en', { numeric: true }));

    if (flashModels.length) {
      cachedModels = [...new Set(flashModels)];
      cacheExpiry = now + CACHE_TTL_MS;
    }
  } catch (error) {
    console.warn('[Gemini Discovery] Error al consultar el catálogo:', error.message);
  }

  return cachedModels || [];
}

export async function* geminiModels(key, signal) {
  yield LATEST_FLASH_MODEL;
  if (signal?.aborted) return;
  const alternatives = await getDynamicGeminiFlashModels(key, signal);
  yield* alternatives.slice(0, 2);
}

/**
 * Ejecuta la llamada a Gemini utilizando automáticamente el modelo Flash más reciente
 * disponible de forma dinámica, con reintentos y fallback seguro.
 */
export async function callGemini(key, systemInstruction, history, responseMimeType = null, timeoutMs = 9000) {
  const cleanHistory = (history || []).filter(h => h.role === 'user' || h.role === 'model');
  const payload = {
    contents: cleanHistory
  };
  if (systemInstruction) {
    payload.systemInstruction = {
      parts: [{ text: systemInstruction }]
    };
  }
  if (responseMimeType) {
    payload.generationConfig = { responseMimeType };
  }

  let lastError = null;
  let isOverloadError = false;

  for await (const model of geminiModels(key)) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs)
      });

      if (response.ok) {
        const result = await response.json();
        let text = result.candidates?.[0]?.content?.parts
          ?.filter(part => !part.thought && typeof part.text === 'string')
          .map(part => part.text).join('');
        if (text) {
          text = text.trim();
          if (text.startsWith('```json')) {
            text = text.replace(/^```json\s*/i, '').replace(/\s*```$/, '').trim();
          } else if (text.startsWith('```')) {
            text = text.replace(/^```\s*/i, '').replace(/\s*```$/, '').trim();
          }
          return text;
        }
      } else {
        const errTxt = await response.text();
        lastError = `${response.status} - ${errTxt}`;
        if (response.status === 503 || errTxt.includes('high demand') || errTxt.includes('UNAVAILABLE')) {
          isOverloadError = true;
        }
        console.warn(`[Gemini] Modelo ${model} falló (HTTP ${response.status}): ${errTxt}`);
      }
    } catch (e) {
      lastError = e.message;
      console.warn(`[Gemini] Modelo ${model} excepción/timeout: ${lastError}`);
    }
  }

  if (isOverloadError) {
    throw new Error('El servicio de IA (Google Gemini) se encuentra temporalmente con alta demanda en Google. Por favor, vuelve a intentar en unos instantes.');
  }

  throw new Error(`Gemini API error: ${lastError || 'Ningún modelo disponible respondió a tiempo'}`);
}
