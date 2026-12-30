import test from 'node:test';
import assert from 'node:assert/strict';
import advisor from '../api_controllers/aiAdvisor.js';

test('salary questions reach Gemini when market data has no featured securities',async()=>{
  const oldFetch=globalThis.fetch,oldKey=process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY='test-key-not-a-credential';
  let generated=0, timeouts=0, prompt='';
  globalThis.fetch=async(url,options)=>{
    if(String(url).includes('dolarapi.com')) return Response.json([]);
    if(String(url).includes(':generateContent')) {
      generated++;
      assert.ok(options.signal instanceof AbortSignal);
      if (timeouts > 0) {
        timeouts--;
        throw new DOMException('Tiempo agotado', 'TimeoutError');
      }
      prompt=JSON.parse(options.body).system_instruction.parts[0].text;
      return Response.json({candidates:[{content:{parts:[{text:'No tenés una fecha de aguinaldo registrada.'}]}}]});
    }
    if(String(url).includes('/models?')) return Response.json({models:[{name:'models/gemini-2.5-flash',supportedGenerationMethods:['generateContent']}]});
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
    assert.match(res.body.reply,/aguinaldo/);
    assert(!prompt.includes('undefined'),'No unavailable market field should leak as undefined');

    const request = {method:'POST',body:{message:'Armame la proyección de ahorro.',cuentaId:'mine',mes:'2026-12'},user:{id:'owner'},db};
    timeouts = 1;
    await advisor(request,res);
    assert.equal(res.code,200,JSON.stringify(res.body));
    assert.equal(generated,3,'a model timeout falls back to another model');

    timeouts = 10;
    await advisor(request,res);
    assert.equal(res.code,504);
    assert.equal(res.body.success,false);
    assert.match(res.body.error,/tardó demasiado/);
    assert.equal(generated,6,'fallback is capped at three attempts per request');
  } finally {
    globalThis.fetch=oldFetch;
    if(oldKey===undefined) delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=oldKey;
  }
});
