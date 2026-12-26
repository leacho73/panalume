// Home Assistant sends flattened entity_component resources. A device class
// can override the domain's generic (_) translation.
export function entityTranslations(words = {}) {
  function lookup(domain, deviceClass, suffix) {
    const base = `component.${domain}.entity_component.`;
    return (deviceClass && words[`${base}${deviceClass}.${suffix}`]) || words[`${base}_.${suffix}`];
  }

  return {
    state(domain, deviceClass, state) {
      if (state == null || state === '') return undefined;
      return lookup(domain, deviceClass, 'state.' + state);
    },
    attribute(domain, attr, deviceClass) {
      return lookup(domain, deviceClass, `state_attributes.${attr}.name`);
    },
    value(domain, attr, value, deviceClass) {
      if (value == null || value === '') return undefined;
      const prefix = `state_attributes.${attr}.state.`;
      return lookup(domain, deviceClass, prefix + value)
        || lookup(domain, deviceClass, prefix + String(value).toLowerCase().replace(/[ -]/g, '_'));
    },
  };
}
