<script>
  import { languages, override, setLanguage, tr } from '../lib/messages.js';
</script>

<label>
  {tr('Language')}
  <select value={override()} onchange={(event) => setLanguage(event.currentTarget.value)}>
    <option value="">{tr('Automatic (Home Assistant)')}</option>
    {#each Object.entries(languages) as [code, name]}
      <option value={code} lang={code}>{name}</option>
    {/each}
  </select>
</label>

<style>
  label { display: grid; gap: 5px; font-size: 13px; }
  select { min-width: 0; width: 100%; }
</style>
