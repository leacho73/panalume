import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'svelte/compiler';
import { detectLanguage, fixed, language, locale, override, setLanguage, tr } from '../src/lib/messages.js';
import { entityTranslations } from '../src/lib/ha-translations.js';
import en from '../src/lib/locales/en.json' with { type: 'json' };
import es from '../src/lib/locales/es.json' with { type: 'json' };

afterEach(() => {
  setLanguage('');
  detectLanguage('en');
});

test('English fallback, regional detection and manual override', () => {
  assert.equal(locale(), 'en');
  detectLanguage('es_MX', 'US');
  assert.equal(locale(), 'es-MX');
  assert.equal(tr('Edit dashboard'), 'Editar panel');
  setLanguage('en');
  assert.equal(tr('Edit dashboard'), 'Edit dashboard');
  detectLanguage('es', 'ES');
  assert.equal(override(), 'en');
  setLanguage('');
  assert.equal(locale(), 'es-ES');
  assert.equal(language(), 'es');
  assert.equal(fixed(21.5, 1), '21,5');
  setLanguage('bogus');
  assert.equal(override(), '');
  detectLanguage('fr');
  assert.equal(tr('Add'), 'Add');
  detectLanguage('invalid locale');
  assert.equal(locale(), 'en');
});

test('the thermostat dial has a short label independent of the full state', () => {
  assert.equal(tr('Off (compact)'), 'Off');
  detectLanguage('es');
  assert.equal(tr('Off (compact)'), 'OFF');
  assert.equal(tr('Off'), 'Apagado');
});

test('plural selection, English fallback and literal user values', () => {
  const name = 'Home $& {count}';
  assert.equal(tr('{count} cards', { count: 1 }), '1 card');
  detectLanguage('es');
  assert.equal(tr('{count} cards', { count: 0 }), '0 tarjetas');
  assert.equal(tr('{count} cards', { count: 1 }), '1 tarjeta');
  assert.equal(tr('{count} cards', { count: 2 }), '2 tarjetas');
  assert.equal(tr('Remove {value1}', { value1: name }), 'Quitar ' + name);
  assert.equal(tr('Missing {name}', { name }), 'Missing ' + name);
  assert.equal(tr('constructor'), 'constructor');
});

test('Home Assistant classes, generic states, attributes and custom modes', () => {
  const ha = entityTranslations({
    'component.binary_sensor.entity_component._.state.on': 'Encendido',
    'component.binary_sensor.entity_component.door.state.on': 'Abierta',
    'component.climate.entity_component._.state_attributes.fan_mode.name': 'Ventilador',
    'component.climate.entity_component._.state_attributes.fan_mode.state.low': 'Bajo',
    'component.climate.entity_component._.state_attributes.preset_mode.state.eco': 'Ahorro',
  });
  assert.equal(ha.state('binary_sensor', 'door', 'on'), 'Abierta');
  assert.equal(ha.state('binary_sensor', 'plug', 'on'), 'Encendido');
  assert.equal(ha.attribute('climate', 'fan_mode'), 'Ventilador');
  assert.equal(ha.value('climate', 'fan_mode', 'Low'), 'Bajo');
  assert.equal(ha.value('climate', 'preset_mode', 'eco'), 'Ahorro');
  assert.equal(ha.value('climate', 'fan_mode', 'Kitchen'), undefined);
  assert.equal(entityTranslations().state('binary_sensor', 'door', 'on'), undefined);
});

test('Spanish keeps English interpolation fields and plural forms', () => {
  const fields = (s) => s.match(/\{\w+\}/g)?.sort() || [];
  for (const [key, message] of Object.entries(es)) {
    assert.ok(message, key);
    if (typeof message === 'string') assert.deepEqual(fields(message), fields(key), key);
    else for (const [form, text] of Object.entries(message)) {
      assert.deepEqual(fields(text), fields(en[key][form] || en[key].other), key);
    }
  }
  for (const [key, message] of Object.entries(en)) {
    if (typeof message === 'string') assert.equal(typeof es[key], 'string', key);
    else assert.ok(es[key]?.one && es[key]?.other, key);
  }
});

test('Spanish covers literal tr calls in Svelte components and helpers', () => {
  const src = new URL('../src/', import.meta.url);
  const missing = new Set();
  for (const file of readdirSync(src, { recursive: true })) {
    if (!/\.(svelte|js)$/.test(file)) continue;
    const source = readFileSync(new URL(file, src), 'utf8');
    // Parse both scripts and markup, including escaped quotes in messages.
    const tree = parse(file.endsWith('.js') ? '<script>' + source + '</script>' : source, { modern: true });
    function visit(node) {
      if (!node || typeof node !== 'object') return;
      if (node.type === 'CallExpression' && node.callee.name === 'tr' && node.arguments[0]?.type === 'Literal') {
        const key = node.arguments[0].value;
        if (!Object.hasOwn(es, key)) missing.add(key);
      }
      for (const [key, child] of Object.entries(node)) {
        if (key !== 'loc' && key !== 'css') visit(child);
      }
    }
    visit(tree);
  }
  assert.deepEqual([...missing], []);
});

test('Spanish separates actions, states, and domain-specific labels', () => {
  const cases = [
    ['Open', 'Abrir'], ['Open (state)', 'Abierto'], ['Cover', 'Persiana'], ['Cover (album)', 'Carátula'],
    ['Clear', 'Sin detecciones'], ['Clear (board)', 'Borrar'], ['Export', 'Exportar'], ['Export (energy)', 'Vertido'],
    ['Home', 'Inicio'], ['Home (presence)', 'En casa'], ['Home (location)', 'Casa'],
    ['Dry', 'Seco'], ['Dry (climate)', 'Deshumidificar'], ['Hold', 'Mantener pulsado'], ['Hold (battery)', 'Mantener carga'],
  ];
  for (const [key] of cases) assert.equal(tr(key), key.split(' (')[0]);
  detectLanguage('es');
  for (const [key, expected] of cases) assert.equal(tr(key), expected);
  assert.equal(tr('Day beats\nnight'), 'Más día\nque noche');
  assert.equal(tr('No tide times from {entity} yet', { entity: 'sensor.Home' }), 'Aún no hay horarios de mareas de sensor.Home');
});

test('Spanish agrees with counts on area indicators and deliveries', () => {
  detectLanguage('es');
  assert.equal(tr('{active} open', { active: 1, count: 1 }), '1 abierta');
  assert.equal(tr('{active} on', { active: 1, count: 1 }), '1 encendida');
  assert.equal(tr('{active} on', { active: 2, count: 2 }), '2 encendidas');
  assert.equal(tr('{value1} delivered', { value1: 1, count: 1 }), '1 entregado');
});
