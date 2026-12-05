import test from 'node:test';
import assert from 'node:assert/strict';
import {helpTopics,normalizeHelpLabel,resolveHelp} from '../src/core/HelpCatalog.js';

test('help formulas are specific to each module and do not invent a generic explanation',()=>{
  assert.notEqual(resolveHelp('tarjetas','Flujo de Fondos').text,resolveHelp('dashboard','Flujo de Fondos').text);
  assert.match(resolveHelp('dashboard','Te queda según lo cargado').text,/aporte pendiente/);
  assert.match(resolveHelp('','Te quedaría este mes').text,/presupuesto/);
  assert.match(resolveHelp('inversiones','Ganancia (P&L)').text,/dividida por su costo/);
  assert.match(resolveHelp('ahorro','Ahorro en Dólares').text,/depósitos menos los retiros/);
  assert.match(resolveHelp('','¿Ya está cargado?').text,/sin crear otro gasto/);
  assert.equal(resolveHelp('dashboard','Nombre personalizado desconocido'),null);
});
test('help catalog uses plain text and covers the principal financial concepts',()=>{
  const entries=[...Object.values(helpTopics.common),...Object.values(helpTopics.scopes).flatMap(Object.values)];
  assert(entries.length>=65);
  for(const topic of entries){assert(topic.title.trim());assert(topic.text.length>30);assert(!/[<>]/.test(topic.title+topic.text));assert(!topic.text.includes('undefined'));}
  assert.equal(normalizeHelpLabel('  Cuánto querés ahorrar * '),'cuanto queres ahorrar');
});
