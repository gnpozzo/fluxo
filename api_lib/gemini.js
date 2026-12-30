// In-memory cache for discovered models across warm serverless invocations
let cachedModels = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hora de caché

// The catalog describes capabilities but does not expose a release date or a price.
function generation(name, model) {
  return name.match(/^gemini-(\d+(?:\.\d+)*)(?:-|$)/i)?.[1]
    || model.displayName?.match(/^gemini\s+(\d+(?:\.\d+)*)(?:\s|$)/i)?.[1]
    || (/^[1-9]\d*\.\d+(?:\.\d+)*$/.test(model.version) ? model.version : '0');
}

function orderGeminiModels(models) {
  const candidates = models.flatMap(model => {
    const name = (model.name || '').replace(/^models\//, '');
    if (!/^gemini-[a-z0-9.-]+$/i.test(name) || !model.supportedGenerationMethods?.includes('generateContent')) return [];
    if (/(?:^|-)(?:audio|tts|image|imagen|video|veo|omni|nano|live|realtime|embedding|transcribe|translate|robotics|decision|safety)(?:-|$)/i.test(name)) return [];
    if (/\b(?:shut down|deprecated|decommissioned)\b/i.test(model.description || '')) return [];

    const stable = !/(?:^|-)(?:preview|experimental|exp|latest)(?:-|$)/i.test(name);
    const description = model.description || '';
    const responsive = /high[- ]volume|low[- ]latency|everyday tasks/i.test(description) ? 2 :
      /\b(?:fast|speed|efficiency|general.purpose)\b/i.test(description) ? 1 : 0;
    return [{ name, stable, responsive, generation: generation(name, model) }];
  });
  candidates.sort((a, b) => Number(b.stable) - Number(a.stable)
    || b.responsive - a.responsive
    || b.generation.localeCompare(a.generation, 'en', { numeric: true })
    || a.name.localeCompare(b.name, 'en', { numeric: true }));
  return [...new Set(candidates.map(candidate => candidate.name))];
}

async function getDynamicGeminiModels(key, signal) {
  const now = Date.now();
  if (cachedModels?.length && now < cacheExpiry) return cachedModels;

  try {
    const timeout = AbortSignal.timeout(2500);
    const catalogSignal = signal ? AbortSignal.any([timeout, signal]) : timeout;
    const models = [];
    let pageToken;
    do {
      const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
      url.searchParams.set('pageSize', '1000');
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

    cachedModels = orderGeminiModels(models);
    cacheExpiry = now + CACHE_TTL_MS;
  } catch (error) {
    console.warn('[Gemini Discovery] Error al consultar el catálogo:', error.message);
  }

  return cachedModels || [];
}

export async function* geminiModels(key, signal) {
  const models = await getDynamicGeminiModels(key, signal);
  if (signal?.aborted) return;
  yield* models.slice(0, 3);
}

/**
 * Genera una respuesta con los modelos de uso general elegidos desde el catálogo.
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
