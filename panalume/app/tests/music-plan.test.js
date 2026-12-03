import test from 'node:test';
import assert from 'node:assert/strict';
import { planPlay } from '../src/lib/music.js';

// Two Music Assistant speakers, the kitchen one playing a stream.
const ma = { mass_player_type: 'player', app_id: 'music_assistant' };
const st = {
  'media_player.kitchen': { entity_id: 'media_player.kitchen', state: 'playing', attributes: { ...ma, group_members: [] } },
  'media_player.lounge': { entity_id: 'media_player.lounge', state: 'idle', attributes: { ...ma, group_members: [] } },
};
const get = (id) => st[id];

test('an album on a busy speaker is queued after what is playing', () => {
  assert.equal(planPlay(['media_player.kitchen'], get).plays[0].enqueue, 'add');
});

test('a radio station on a busy speaker plays now, keeping the queue (#220)', () => {
  assert.equal(planPlay(['media_player.kitchen'], get, [], false, true).plays[0].enqueue, 'play');
});

test('Take over still replaces, radio or not', () => {
  assert.equal(planPlay(['media_player.kitchen'], get, [], true, true).plays[0].enqueue, 'replace');
  assert.equal(planPlay(['media_player.kitchen'], get, [], true).plays[0].enqueue, 'replace');
});

test('an idle speaker just plays', () => {
  assert.equal(planPlay(['media_player.lounge'], get, [], false, true).plays[0].enqueue, 'play');
});
