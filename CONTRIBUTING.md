# Contributing to Panalume

Thanks for wanting to help! Bug reports, ideas and new cards are all welcome.

## Reporting bugs and ideas

Use **New issue** and pick the form that fits: bug report, feature request, new card or question.

## Adding a card or a fix

1. Fork the repository and make your change on a branch.
2. Run it against your own Home Assistant (see **Develop** in the README). A new card is one `.svelte` file in `panalume/app/src/cards/` (see **Adding a card type**).
3. Check it on a phone-sized screen as well as a tablet or desktop.
4. Open a pull request, and tick **Allow edits by maintainers**.

A few things that keep reviews quick:

- **One card or fix per pull request.**
- **Don't change the version** in `panalume/config.yaml` or add to `CHANGELOG.md`. Both are done when a release is made, because changing the version publishes a release straight away.
- **No personal details** in code or screenshots: entity names, addresses, tokens or camera pictures from your home.

## How releases work

New versions come out once a week, on Friday mornings (UK time). Fixes for anything badly broken go out sooner.

Pull requests are taken in the order they come in, about six a week, so each release stays small enough to test properly. When there's a queue, your pull request gets a milestone showing which release it's aimed at. It may take a few weeks to land, but it hasn't been forgotten.

Panalume's cards are kept to things most setups can use. A card that only fits one particular server or app, or that does the same job as a card we already have, may be closed with a note explaining why, or we may ask for the idea to be added to an existing card instead.

## What happens next

Your pull request gets a review, and sometimes a small follow-up commit on your branch to fit it in with the rest of Panalume. It's then merged with you as the author, goes out in the release its milestone shows, and you're credited in the release notes. Thank you!

## Adding a language

Panalume follows the Home Assistant frontend language, then the server language.
The **Language** selector under **Edit dashboard → Layout** saves an override in
this browser. Viewers without edit rights can use **Settings**. Choose
**Automatic (Home Assistant)** to clear it. A language without a Panalume
dictionary still uses its Home Assistant translations and regional formatting.

1. In `panalume/app/src/lib/locales`, copy `es.json` to a file named for the
   base language code, such as `fr.json`. Keep the English keys. Translate the
   values and omit any unfinished entries so English appears instead of Spanish.
2. In `src/lib/messages.js`, import your dictionary like the Spanish one, add
   it to `dictionaries`, and add its native name to `languages` (for example
   `fr: 'Français'`). A regional locale such as `fr-CA` selects `fr`.
3. Keep placeholders such as `{area}` intact. You can move them within a
   sentence. Preserve entity IDs, URL options, template syntax and product names.
   Plural messages use `Intl.PluralRules`. Supply `other` and any applicable
   forms such as `one`, `few` or `many`. See `en.json` for the English forms.
4. From `panalume/app`, run `npm ci`, `node --test tests/*.test.js` and
   `npm run build`. Test the add-card menu, field hints, dialogs, dates and
   counts on phone and desktop layouts. Switch back to automatic mode and
   confirm that entity names and saved labels stay unchanged.

### Adding messages in Svelte

Use `tr('Save')` for app text. The English message itself is the fallback.
For variable text use a complete message, for example
`tr('Added {area} with {count} cards', { area: area.name, count: items.length })`.
Keep the English singular and plural forms in `en.json` and add translations
to the other dictionaries. Use `locale()` with `Intl` or the shared formatting
helpers. Leave raw values intact in service calls and configuration.

Read translations in markup, a derived value or a getter so that switching
languages updates the UI. Module-level card metadata can use
`get label() { return tr('Name'); }`. Translate only app-owned labels.
Use `stateWord`, `attrName` and `attrWord` from `i18n.svelte.js` for Home
Assistant resources. Pass user text through unchanged or as an interpolation
parameter. Never use an entity name or a saved label as a dictionary key.
