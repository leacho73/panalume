import { tr } from './messages.js';
// Shared settings and auto-detection for the washing machine, dishwasher and
// tumble dryer cards (components/Appliance.svelte draws them).
import { states } from './ha.svelte.js';
import { deviceSiblings } from './names.svelte.js';

export const KINDS = {
  washer: { get name() { return tr("Washing machine"); }, icon: 'mdi:washing-machine', color: '#4fb4ff' },
  dryer: { get name() { return tr("Tumble dryer"); }, icon: 'mdi:tumble-dryer', color: '#ff9a57' },
  dishwasher: { get name() { return tr("Dishwasher"); }, icon: 'mdi:dishwasher', color: '#5bd88f' },
};

const has = (id) => (id && states.has(id) ? id : '');
const keys = () => [...states.keys()];

// Integrations name their entities "<device>_<thing>"; find the device by a
// tell-tale entity, then fill in its siblings.
function siblings(p, map) {
  const out = {};
  for (const [k, list] of Object.entries(map)) out[k] = [].concat(list).map((x) => has(x.replace('*', p))).find(Boolean) || '';
  return out;
}
const device = (id, re) => states.get(id)?.attributes.friendly_name?.replace(re, '').trim() || '';
const leak = (re) => keys().find((k) => /^binary_sensor\..*(leak|water)/.test(k) && re.test(k)) || '';

export const AUTOFILL = {
  // Samsung SmartThings washer (or any "<x>_machine_state" + "<x>_job_state").
  washer() {
    const miele = AUTOFILL.mieleWasher();
    if (miele.state) return miele;
    const p = keys().map((k) => k.match(/^sensor\.(.+)_machine_state$/)?.[1]).find((x) => x && states.has(`sensor.${x}_job_state`) && !/dry/.test(x));
    if (!p) return {};
    return {
      name: device(`sensor.${p}_machine_state`, /machine state$/i),
      ...siblings(p, {
        state: 'sensor.*_machine_state', phase: 'sensor.*_job_state', finish: 'sensor.*_completion_time', power: 'sensor.*_power',
        control: 'select.*',
      }),
      options: [`select.${p}_spin_level`, `select.${p}_water_temperature`, `number.${p}_rinse_cycles`].filter(has),
      alerts: [],
      leak: leak(/wash/),
    };
  },
  // Miele (Home Assistant's own integration): the status sensor's list of states gives it
  // away, then the rest comes from the same device, whatever language the ids are in
  // (Danish "_dor", "_programtrin"…) and with or without the area in front (#222).
  mieleWasher() {
    const isStatus = (id) => id.startsWith('sensor.') && [].concat(states.get(id)?.attributes.options || []).includes('program_ended');
    const washy = (id) => /wash|vask|wasch|lave|lava|tvatt|pesu/.test(id) && !/dish|opvask|geschirr|spul|vaissel/.test(id);
    const st = keys().filter(isStatus).find(washy);
    if (!st) return {};
    const base = st.split('.')[1].replace(/_(status|state|tilstand)$/, '');
    const sib = deviceSiblings(st);
    const pool = sib.length ? sib : keys().filter((k) => k.includes(base));
    const dc = (id) => states.get(id)?.attributes.device_class;
    const pick = (dom, re, cls) => pool.find((id) => id.startsWith(dom + '.') && (re ? re.test(id) : true) && (!cls || dc(id) === cls)) || '';
    const phase = pick('sensor', /phase|programtrin|programmphase|fase/);
    const program = pool.find((id) => id.startsWith('sensor.') && /_program(me)?$|_programm$/.test(id)) || '';
    return {
      name: device(st, /\s*(status|tilstand)$/i),
      state: st, program, phase,
      remaining: pick('sensor', /remaining|resttid|restzeit|restant/),
      finish: pick('sensor', /finish|_end|slut|ende/, 'timestamp') || pick('sensor', /finish|_end|slut|ende/),
      door: pick('binary_sensor', null, 'door') || pick('binary_sensor', /door|_dor$|tur|porte/),
      options: [pick('sensor', /spin|centrifuger|schleuder|essorage/), pick('sensor', /target_temperature|temperatur/), ...pool.filter((id) => /twindos/.test(id))].filter(Boolean),
      alerts: [pick('binary_sensor', null, 'problem')].filter(Boolean),
      stop: pick('button', /stop/),
      leak: leak(/wash|vask/),
    };
  },
  // LG ThinQ dishwasher: "<x>_current_status" + "<x>_current_cycle", the time left
  // as the clock time it ends, a clean indicator light and a rinse aid level.
  dishLG() {
    // An LG washer has the same two sensors, so it also needs something only a dishwasher has.
    const dishy = (x) => /dish/.test(x) || [`sensor.${x}_rinse_aid_dispenser_level`, `binary_sensor.${x}_clean_indicator_light`, `binary_sensor.${x}_rinse_refill_needed`, `binary_sensor.${x}_salt_refill_needed`].some((id) => states.has(id));
    const p = keys().map((k) => k.match(/^sensor\.(.+)_current_status$/)?.[1]).find((x) => x && states.has(`sensor.${x}_current_cycle`) && dishy(x));
    if (!p) return {};
    return {
      name: device(`sensor.${p}_current_status`, /current status$/i),
      ...siblings(p, {
        state: 'sensor.*_current_status', program: ['sensor.*_current_cycle', 'select.*_active_program'],
        total: 'sensor.*_total_time', remaining: 'sensor.*_remaining_time', power: 'sensor.*_power',
        door: ['binary_sensor.*_door', 'sensor.*_door'],
        clean: 'binary_sensor.*_clean_indicator_light',
        rinse: 'sensor.*_rinse_aid_dispenser_level', salt: 'sensor.*_salt_level',
      }),
      alerts: [`binary_sensor.${p}_machine_clean_reminder`, `binary_sensor.${p}_rinse_refill_needed`, `binary_sensor.${p}_salt_refill_needed`].filter(has),
      leak: leak(/dish/),
    };
  },
  // Home Connect (Bosch / Neff / Siemens) dishwasher.
  dishwasher() {
    const lg = AUTOFILL.dishLG();
    if (lg.state) return lg;
    const p = keys().map((k) => k.match(/^sensor\.(.+)_operation_state$/)?.[1]).find((x) => x && (states.has(`sensor.${x}_program_progress`) || /dish/.test(x)));
    if (!p) return {};
    return {
      name: device(`sensor.${p}_operation_state`, /operation state$/i),
      ...siblings(p, {
        state: 'sensor.*_operation_state', program: ['select.*_active_program', 'sensor.*_active_program', 'select.*_selected_program'], progress: 'sensor.*_program_progress',
        finish: 'sensor.*_program_finish_time', door: 'sensor.*_door', stop: ['button.*_stop_programme', 'button.*_stop_program'], power: 'sensor.*_power',
      }),
      alerts: [`sensor.${p}_salt_nearly_empty`, `sensor.${p}_rinse_aid_nearly_empty`].filter(has),
      leak: leak(/dish/),
    };
  },
  // Haier / Candy / Hoover (hOn) dryer: "<x>_program_name" + "<x>_remaining_time".
  dryer() {
    const cands = keys().map((k) => k.match(/^sensor\.(.+)_remaining_time$/)?.[1]).filter((x) => x && states.has(`sensor.${x}_program_name`));
    const p = cands.find((x) => /dry|tumble/.test(x)) || cands.find((x) => states.has(`sensor.${x}_dry_level`));
    if (!p) return {};
    return {
      name: device(`sensor.${p}_program_name`, /program(me)? name$/i),
      ...siblings(p, {
        state: 'binary_sensor.*_status', program: 'sensor.*_program_name', remaining: 'sensor.*_remaining_time', finish: 'sensor.*_end_time',
        door: 'binary_sensor.*_door_status', paused: 'binary_sensor.*_paused', power: 'sensor.*_power',
      }),
      options: [`sensor.${p}_dry_level`].filter(has),
      alerts: [],
      leak: leak(/dry|tumble/),
    };
  },
};

// A dishwasher has two things the other two do not: a salt and rinse aid level,
// and a light that stays on after the cycle because the load inside is clean.
const DISH_ONLY = {
  sections: [{ key: 'consumables', get label() { return tr("Salt & rinse aid"); } }],
  fields: [
    { key: 'total', get label() { return tr("Cycle length (minutes)"); }, type: 'entity', domain: 'sensor', section: 'time', get hint() { return tr("The full programme, so the card can say \"of 1h 45m\" beside the time left."); } },
    { key: 'clean', get label() { return tr("Clean indicator (on when the load is clean)"); }, type: 'entity', domain: 'binary_sensor', section: 'alerts' },
    { key: 'salt', get label() { return tr("Salt level (level, %, or \"needs salt\")"); }, type: 'entity', section: 'consumables' },
    { key: 'rinse', get label() { return tr("Rinse aid level (level, %, or \"needs rinse aid\")"); }, type: 'entity', section: 'consumables' },
  ],
};

export function applianceMeta(kind) {
  const k = KINDS[kind];
  const dish = kind === 'dishwasher';
  return {
    type: kind, get name() { return k.name; }, icon: k.icon, category: 'Controls',
    size: { w: 420, h: 220 }, tap: 'none', hold: 'none',
    defaults: {},
    autofill: AUTOFILL[kind],
    sections: [
      { key: 'picture', get label() { return tr("Picture & progress"); } }, { key: 'program', get label() { return tr("Programme"); } }, { key: 'time', get label() { return tr("Time left"); } },
      { key: 'options', get label() { return tr("Settings"); } }, { key: 'power', get label() { return tr("Power"); } }, { key: 'alerts', get label() { return tr("Alerts"); } }, { key: 'controls', get label() { return tr("Start / pause / stop"); } },
      ...(dish ? DISH_ONLY.sections : []),
    ],
    fields: [
      { key: 'name', get label() { return tr("Name"); }, type: 'text' },
      { key: 'state', get label() { return tr("Status (operation / machine state, or on/off)"); }, type: 'entity' },
      { key: 'program', get label() { return tr("Programme"); }, type: 'entity', section: 'program' },
      { key: 'phase', get label() { return tr("Phase (wash, rinse, spin…)"); }, type: 'entity', section: 'program' },
      { key: 'progress', get label() { return tr("Progress %"); }, type: 'entity', domain: 'sensor', section: 'picture' },
      { key: 'remaining', get label() { return tr("Remaining time (minutes)"); }, type: 'entity', domain: 'sensor', section: 'time' },
      { key: 'finish', get label() { return tr("Finish time (timestamp)"); }, type: 'entity', domain: 'sensor', section: 'time' },
      { key: 'power', get label() { return tr("Power (W)"); }, type: 'entity', domain: 'sensor', section: 'power' },
      { key: 'running_above', get label() { return tr("Running only above (W)"); }, type: 'number', section: 'power', get hint() { return tr("For smart plugs: below this the machine shows as idle, even with the plug on (e.g. 5 W, over what the plug itself uses). Blank = off. With no status entity, the power alone says when it's running."); } },
      { key: 'door', get label() { return tr("Door"); }, type: 'entity', section: 'alerts' },
      { key: 'paused', get label() { return tr("Paused"); }, type: 'entity', domain: 'binary_sensor' },
      { key: 'options', get label() { return tr("Settings to show (spin, temperature…)"); }, type: 'entities', section: 'options' },
      { key: 'alerts', get label() { return tr("Alerts (shown when on, e.g. salt low, child lock)"); }, type: 'entities', section: 'alerts' },
      { key: 'leak', get label() { return tr("Leak sensor"); }, type: 'entity', domain: 'binary_sensor', section: 'alerts' },
      { key: 'control', get label() { return tr("Control select (run / pause / stop options)"); }, type: 'entity', domain: 'select', section: 'controls' },
      { key: 'stop', get label() { return tr("Stop button"); }, type: 'entity', domain: 'button', section: 'controls' },
      ...(dish ? DISH_ONLY.fields : []),
    ],
  };
}
