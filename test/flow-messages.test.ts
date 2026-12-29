/** What an author is told about a flow with something wrong in it: one planted fault for each. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { loadProject } from '../src/project/load.ts';
import { flowProject } from './support/flow.ts';
import { problemsOf } from './support/project.ts';

const work = mkdtempSync(join(tmpdir(), 'etoki-flow-messages-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
let counter = 0;
const project = (options: Parameters<typeof flowProject>[1]) => flowProject(join(work, `p${counter++}`), options);

const MODEL = `
clock: { unit: hour, length: 40, speed: 4 }
sources: [{ id: changes, every: 1, count: 12 }]
stations: [{ id: write, takes: 2, workers: 2 }, { id: review, takes: 3 }]
ends: [{ id: merged }]
connections: [{ from: changes, to: write }, { from: write, to: review }, { from: review, to: merged }]
events: [{ at: 8, station: review, do: halt }, { at: 12, station: review, do: resume }]
marks: { jam: 16, later: 24 }
`;

it('says nothing about one that is right', () => {
  const loaded = loadProject(project({ model: MODEL }));
  expect(loaded.advice.filter((a) => !a.includes('outside the project folder'))).toEqual([]);
});

describe('a Model', () => {
  it.each<[string, string, string, RegExp]>([
    ['a connection to something unknown', 'to: review }', 'to: reviw }', /connections\.1\.to: no station or end "reviw"; did you mean "review"\?/],
    ['a connection from an end', '{ from: write, to: review }', '{ from: merged, to: review }', /connections\.1\.from: "merged" is an end/],
    ['a connection to a source', '{ from: write, to: review }', '{ from: write, to: changes }', /connections\.1\.to: "changes" is a source/],
    ['connections that go round', 'to: merged }]', 'to: merged }, { from: review, to: write }]', /connections: they lead from "write" back to itself.*"fails" with "back"/],
    ['a station that nothing reaches', 'takes: 3 }]', 'takes: 3 }, { id: test, takes: 1 }]', /stations\.2: nothing reaches the station "test"/],
    ['a station that leads nowhere', ', { from: review, to: merged }', '', /stations\.1: the station "review" leads nowhere/],
    ['an end that nothing reaches', '[{ id: merged }]', '[{ id: merged }, { id: dropped }]', /ends\.1: nothing reaches the end "dropped"/],
    ['several ways out without a choice', 'to: merged }]', 'to: merged }, { from: write, to: merged }]', /stations\.0: "write" has 2 ways out \("review", "merged"\); say how items choose, with sends: in-turn/],
    ['a choice of one way', 'takes: 3 }', 'takes: 3, sends: in-turn }', /stations\.1\.sends: "review" has only one way out/],
    ['a share for a way that is not there', 'workers: 2 }', 'workers: 2, sends: { review: 1, merge: 1 } }', /only one way out/],
    ['two connections between the same places', '{ from: write, to: review }', '{ from: write, to: review }, { id: other, from: write, to: review }', /connections\.2: there is already a connection from "write" to "review"; leave one out/],
    ['an id used twice', 'id: merged }]', 'id: review }]', /ends\.0\.id: "review" is already a station/],
    ['the id of an item', 'id: changes,', 'id: item-1,', /sources\.0\.id: "item-1" is what the item with that number is called/],
    ['a Mark outside the clock', 'later: 24', 'later: 44', /marks\.later: the Mark "later" is at 44, but the clock ends at 40/],
    ['a Mark that always exists', 'later: 24', 'end: 24', /marks\.end: "end" always exists/],
    ['an event outside the clock', 'at: 12,', 'at: 50,', /events\.1\.at: this event is at 50, but the clock ends at 40/],
    ['an event at an unknown station', 'at: 8, station: review', 'at: 8, station: revew', /events\.0\.station: no station "revew"; did you mean "review"\?/],
    ['a resume without a halt', 'do: halt', 'workers: 2', /events\.1\.do: "review" is not halted at 12/],
    ['an event at which nothing happens', ', do: halt', '', /events\.0: nothing happens here/],
    ['a burst from a station', 'do: halt', 'burst: 3', /events\.0\.burst: only a source sends a burst/],
    ['a source that says nothing', ', every: 1, count: 12', '', /sources\.0: "changes" says neither how often nor how many/],
    ['failing without saying what', 'takes: 3 }', 'takes: 3, fails: { tries: 2 } }', /stations\.1\.fails: say which items fail at "review"/],
    ['an item that fails and is not there', 'takes: 3 }', 'takes: 3, fails: { items: [70] } }', /stations\.1\.fails\.items\.0: item 70 never gets to "review" \(only 12 items set off/],
    ['a last try without an end', 'takes: 3 }', 'takes: 3, fails: { items: [7], tries: 0 } }', /stations\.1\.fails: items that are not tried again need an end/],
    ['an unknown end for those given up', 'takes: 3 }', 'takes: 3, fails: { items: [7], then: droped } }', /stations\.1\.fails\.then: no end "droped"/],
    ['a later station to go back to', 'workers: 2 }', 'workers: 2, fails: { items: [7], back: review } }', /stations\.0\.fails\.back: "review" does not come before "write"/],
    ['more items than can be shown', 'every: 1, count: 12', 'every: 0.05', /sources: they send more than 400 items by 40, copies included/],
  ])('with %s', (_, from, to, message) => {
    expect(MODEL).toContain(from);
    const problems = problemsOf(project({ model: MODEL.replace(from, to) }));
    expect(problems.filter((p) => message.test(p) && p.startsWith('models/flow.yaml'))).toHaveLength(1);
  });

  it('with a wrong share names the ways there are', () => {
    const two = MODEL.replace('workers: 2 }', 'workers: 2, sends: { reviw: 1, merged: 1 } }').replace('to: merged }]', 'to: merged }, { from: write, to: merged }]');
    expect(problemsOf(project({ model: two }))).toEqual([expect.stringMatching(/stations\.0\.sends\.reviw: no way from "write" to "reviw"; did you mean "review"\?/)]);
  });
});

describe('a Script', () => {
  const beats = (...say: string[]) => say.map((s, i) => `{ id: b${i}, duration: 6s, say: ${JSON.stringify(s)} }`);
  const says = (options: Omit<Parameters<typeof flowProject>[1], 'model'>) => problemsOf(project({ ...options, model: MODEL }));

  it.each<[string, string[], RegExp]>([
    ['an unknown Mark', ['Now {line play jm} it goes.'], /beat "b0": Cue \{line play\}: the Model has no Mark "jm"; did you mean "jam"\?/],
    ['no Mark', ['Now {line play 3s} it goes.'], /"play" needs the Mark it goes to.*Marks: start, jam, later, end/],
    ['something after the time', ['Now {line play jam 3s back} it goes.'], /write the Mark and, if wanted, how long it takes/],
    ['a play back in time', ['Now {line play later 2s} it goes.', 'And {line play jam 2s} back.'], /beat "b1": "line": \{play jam\} goes back in time: the clock stands at 24, and the Mark is at 16.*\{play jam 0s\}/],
    ['a play that outlasts its Beat', ['Now {line play jam 9s} it goes.'], /beat "b0": "line": the flow still runs when the Beat ends, for 3\.\d s more/],
    ['a play before the last has ended', ['Now {line play jam 4s} it {line play later 1s} goes.'], /beat "b0": "line": \{play later\} starts [\d.]+ s before the play before it has ended/],
    ['an item that has not set off', ['Now {line play jam 0s} {item-7 highlight} it goes.', 'And {line play start 0s} then {item-7 focus} back.'], /beat "b1": "line": \{item-7 focus\}: item 7 is not in the picture then: it sets off at 6, and the clock stands at 0/],
    ['an item that has reached its end', ['Now {line play later 0s} it is {item-1 highlight} there.'], /item 1 is not in the picture then: it reached "merged" at \d+, and the clock stands at 24/],
    ['an item that was never made', ['Now {line play later 0s} it is {item-70 highlight} there.'], /no element "item-70" on the stage/],
  ])('with %s', (_, say, message) => {
    expect(says({ beats: beats(...say) }).filter((p) => message.test(p))).toHaveLength(1);
  });

  it.each<[string, string, string, RegExp]>([
    ['one that arrives just then', 'later: 24', 'later: 8', /item 1 is not in the picture then: the clock stands at 8, where it is just reaching "merged"; use the Cue a little earlier/],
    ['one that sets off just then', 'later: 24', 'later: 0.01', /item 1 is not in the picture then: the clock stands at 0\.01, where it is just leaving "changes"; use the Cue a little later/],
    ['one that sets off when the clock ends', 'every: 1, count: 12', 'count: 1, at: 40', /it only sets off at 40, where the clock ends; make clock\.length longer/],
  ])('with a Cue at %s', (_, from, to, message) => {
    expect(problemsOf(project({ model: MODEL.replace(from, to), beats: beats('Now {line play later 0s} it is {item-1 highlight} there.') }))).toEqual([expect.stringMatching(message)]);
  });

  it('with a Cue at one that a long queue only counts', () => {
    const model = MODEL.replace('every: 1, count: 12', 'count: 300').replace('marks: { jam: 16', 'marks: { jam: 6');
    const problems = problemsOf(project({ model, area: '{ width: 0.75 }', beats: beats('Now {line play jam 0s} it is {item-300 highlight} there.') }));
    expect(problems).toEqual([expect.stringMatching(/item 300 is not in the picture then: the clock stands at 6, where it is one of those that a long queue only counts \("\+\d+"\); use the Cue at another moment/)]);
  });

  it('may jump back', () => {
    expect(says({ beats: beats('Now {line play later 2s} it goes.', 'And {line play start 0s} again.') })).toEqual([]);
  });

  it('may dim all, or all but one item, while others have not set off', () => {
    expect(says({ beats: beats('Now {line dim} it {line play jam 1s} goes, and then we see that {item-9 dim} one.', 'And {line dim} all of them.') })).toEqual([]);
  });

  it('that shows only parts of the line, so that no item is ever seen', () => {
    const problems = says({ visible: false, beats: beats('The {write appear} writer {line play jam 2s} starts.') });
    expect(problems).toEqual([expect.stringMatching(/beat "b0": "line": the clock runs, but no item is seen.*\{line appear\}/)]);
  });
});

describe('a picture', () => {
  it('with more stations side by side than can be read', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const model = `
clock: { length: 40, speed: 4 }
sources: [{ id: changes, every: 1, count: 12 }]
stations: [${ids.map((id) => `{ id: ${id}, takes: 1 }`).join(', ')}]
ends: [{ id: merged }]
connections: [${['changes', ...ids].map((id, i) => `{ from: ${id}, to: ${ids[i] ?? 'merged'} }`).join(', ')}]`;
    expect(problemsOf(project({ model, beats: beatsOf() }))).toContainEqual(expect.stringMatching(/stage "line": 9 places side by side need \d+ px more.*leave out a station/));
  });

  it('with more ways beneath each other than there is room for', () => {
    const ids = ['a', 'b', 'c', 'd', 'e'];
    const model = `
clock: { length: 40, speed: 4 }
sources: [{ id: changes, every: 1, count: 12, sends: in-turn }]
stations: [${ids.map((id) => `{ id: ${id}, takes: 1 }`).join(', ')}]
ends: [{ id: merged }]
connections: [${ids.map((id) => `{ from: changes, to: ${id} }, { from: ${id}, to: merged }`).join(', ')}]`;
    expect(problemsOf(project({ model, beats: beatsOf() }))).toContainEqual(expect.stringMatching(/stage "line": 5 ways beneath each other need \d+ px more/));
  });

  it('is suggested to be slower where items would flicker', () => {
    const { advice } = loadProject(project({ model: MODEL.replace('speed: 4', 'speed: 20') }));
    expect(advice).toContainEqual(expect.stringMatching(/an item crosses a connection in 0\.05 s of video, too quick to follow; give clock\.travel 6 or more/));
  });
});

function beatsOf(): string[] {
  return ['{ id: b, duration: 4s, say: Look. }'];
}
