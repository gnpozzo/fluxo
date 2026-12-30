import test from 'node:test';
import assert from 'node:assert/strict';
import advisor from '../api_controllers/aiAdvisor.js';
import { callGemini } from '../api_lib/gemini.js';

test('salary questions reach Gemini when market data has no featured securities',async()=>{
  const oldFetch=globalThis.fetch,oldKey=process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY='test-key-not-a-credential';
  let generated=0, catalogRequests=0, timeouts=0, rejectsThinking=false, prompt='';
  const attemptedModels = [];
  globalThis.fetch=async(url,options)=>{
    if(String(url).includes('dolarapi.com')) return Response.json([]);
    if(String(url).includes(':generateContent')) {
      generated++;
      attemptedModels.push(new URL(url).pathname.split('/').at(-1).split(':')[0]);
      assert.ok(options.signal instanceof AbortSignal);
      if (timeouts > 0) {
        timeouts--;
        throw new DOMException('Tiempo agotado', 'TimeoutError');
      }
      const payload = JSON.parse(options.body);
      if (payload.system_instruction && !rejectsThinking) {
        assert.equal(payload.generationConfig.thinkingConfig.thinkingLevel, 'LOW');
      }
      if (rejectsThinking && payload.generationConfig?.thinkingConfig) {
        return Response.json({error: {message: 'thinkingLevel is not supported'}}, {status:400});
      }
      prompt = (payload.system_instruction || payload.systemInstruction).parts[0].text;
      return Response.json({candidates:[{content:{parts:[{text:'No tenés una fecha de aguinaldo registrada.'}]}}]});
    }
    if (new URL(url).pathname === '/v1beta/models') {
      catalogRequests++;
      const model = (name, description = '', supportedGenerationMethods = ['generateContent']) =>
        ({name: 'models/' + name, description, supportedGenerationMethods});
      return new URL(url).searchParams.has('pageToken')
        ? Response.json({models: [
          model('gemini-helium', 'Speed and efficiency for high-volume workloads and everyday tasks'),
          model('gemini-6-omni', 'Fast image and video generator'),
          model('gemini-5-fast-preview', 'Low-latency model')
        ]})
        : Response.json({models: [
          model('gemini-4-neon', 'Fast general-purpose model'),
          model('gemini-4-carbon', 'Deep reasoning for difficult tasks'),
          model('gemini-4-live', 'Real-time audio', ['bidiGenerateContent'])
        ], nextPageToken: 'page-2'});
    }
    throw new Error('Unexpected external request');
  };
  const db={from(table){
    const q={select(){return q;},eq(){return q;},or(){return q;},gte(){return q;},lte(){return q;},order(){return q;},limit(){return q;},maybeSingle(){return q;},range(){return q;},then(resolve,reject){
      const data=table==='cuentas_principales'?[{id_cuenta_principal:'mine',nombre:'Personal'}]:table==='perfiles_usuario'?{preferencias:{}}:[];
      return Promise.resolve({data,error:null}).then(resolve,reject);
    }};return q;
  }};
  const res={code:200,status(n){this.code=n;return this;},json(body){this.body=body;return this;}};
  try {
    await advisor({method:'POST',body:{message:'cuando cobro el aguinaldo?',cuentaId:'mine',mes:'2026-12'},user:{id:'owner'},db},res);
    assert.equal(res.code,200,JSON.stringify(res.body));
    assert.equal(res.body.success,true);assert.equal(generated,1);
    assert.deepEqual(attemptedModels, ['gemini-helium']);
    assert.equal(catalogRequests, 2, 'selection considers every catalog page');
    assert.match(res.body.reply,/aguinaldo/);
    assert(!prompt.includes('undefined'),'No unavailable market field should leak as undefined');

    const request = {method:'POST',body:{message:'Armame la proyección de ahorro.',cuentaId:'mine',mes:'2026-12'},user:{id:'owner'},db};
    timeouts = 1;
    await advisor(request,res);
    assert.equal(res.code,200,JSON.stringify(res.body));
    assert.equal(generated,3,'a model timeout falls back to another model');
    assert.deepEqual(attemptedModels.slice(1), ['gemini-helium', 'gemini-4-neon']);
    assert.equal(catalogRequests, 2, 'fallback reuses the cached catalog');

    timeouts = 10;
    await advisor(request,res);
    assert.equal(res.code,504);
    assert.equal(res.body.success,false);
    assert.match(res.body.error,/tardó demasiado/);
    assert.equal(generated,6,'fallback is capped at three attempts per request');

    timeouts = 0;
    rejectsThinking = true;
    await advisor(request,res);
    assert.equal(res.code,200,JSON.stringify(res.body));
    assert.equal(generated,8,'unsupported thinking levels retry the same model with the default');
    assert.equal(attemptedModels.at(-2),attemptedModels.at(-1));

    const reply = await callGemini(process.env.GEMINI_API_KEY, 'Devolvé un diagnóstico.', [
      { role: 'user', parts: [{ text: 'Aguinaldo' }] }
    ], 'application/json');
    assert.match(reply, /aguinaldo/);
    assert.equal(attemptedModels.at(-1), 'gemini-helium', 'shared consumers use the same catalog policy');
  } finally {
    globalThis.fetch=oldFetch;
    if(oldKey===undefined) delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=oldKey;
  }
});
