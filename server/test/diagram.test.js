import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { DIAGRAM_NAMES, buildDiagram, hasDiagram, rawDiagram, diagramProblems, stripOwnNumber } from '../src/diagramData.js';
import { castFor } from '../src/cast.js';
import { startLab } from './helpers.js';

const dir = new URL('../diagrams/', import.meta.url);

test('the diagram is diagram-studio/1 data, loaded by name, valid under the studio\'s own checks, and its file matches the pin', () => {
  assert.deepEqual(DIAGRAM_NAMES, ['bedrock-assumed-role']);
  const doc = rawDiagram('bedrock-assumed-role');
  assert.deepEqual(diagramProblems(doc), []);
  assert.equal(doc.schema, 'diagram-studio/1'); assert.equal(doc.id, 'bedrock-assumed-role');
  const pin = fs.readFileSync(new URL('diagrams.sha256', dir), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
  assert.deepEqual(pin.map(([, f]) => f), ['bedrock-assumed-role.json']);
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(new URL('bedrock-assumed-role.json', dir))).digest('hex'), pin[0][0], 'the data file was edited: re-export it from diagram-studio and re-pin');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['bedrock-assumed-role.json', 'diagrams.sha256'], 'no other diagram file hides here');
});

test('the shape the page reads has one step per arrow, in the data\'s order, with the boxes\' own positions', () => {
  const d = buildDiagram(castFor('airlines'), 'bedrock-assumed-role');
  const raw = rawDiagram('bedrock-assumed-role');
  assert.equal(d.steps.length, raw.steps.flatMap((s) => s.edges).length);
  assert.deepEqual(d.nodes.map((n) => [n.id, n.x, n.y]), raw.nodes.map((n) => [n.id, n.x, n.y]));
  for (const s of d.steps) assert.ok(d.nodes.some((n) => n.id === s.from) && d.nodes.some((n) => n.id === s.to));
  assert.ok(d.steps.every((s) => s.label && s.title && s.say));
  assert.ok(d.steps.every((s) => !/^\d/.test(s.label)), 'the page numbers the arrows, so a label carries no number of its own');
  assert.equal(d.steps[0].label, 'call with the key');
  assert.ok(d.nodes.length >= 5);
  assert.deepEqual(d.steps.map((s) => s.label), ['call with the key', 'assume the role (lab model)', 'short-lived credentials (lab model)', 'the model call', 'metering, AI Guard, audit']);
});

test('the diagram text keeps the honesty and names the AI Gateway: sourced claim stated, the rest labelled lab model or UNVERIFIED', () => {
  const doc = rawDiagram('bedrock-assumed-role');
  const text = JSON.stringify(doc);
  assert.equal(doc.groups.gw.label, 'AI Gateway');
  assert.equal(doc.nodes.find((n) => n.id === 'gw').label, 'AI Gateway');
  assert.doesNotMatch(text, /"label":"(?:Agent |Privilege )?[Gg]ateway"/);
  assert.match(text, /release notes/); assert.match(text, /UNVERIFIED/); assert.match(text, /lab model/i);
  assert.doesNotMatch(text, /rate.?limit/i);
});

test('GET /api/diagram by name; default name; an unknown name is a 404 and never reads a path; a bad vertical is a 400', async () => {
  const lab = await startLab();
  try {
    const a = (await lab.get('/api/diagram?name=bedrock-assumed-role')).json;
    assert.equal(a.name, 'bedrock-assumed-role'); assert.equal(a.steps.length, 5);
    assert.equal((await lab.get('/api/diagram')).json.name, 'bedrock-assumed-role');
    for (const bad of ['nope', '../package', '..%2Fpackage', 'bedrock-assumed-role.json', '__proto__', 'constructor']) {
      const r = await lab.get(`/api/diagram?name=${bad}`);
      assert.deepEqual([r.status, r.json.error], [404, 'unknown_diagram'], bad);
    }
    assert.equal((await lab.get('/api/diagram?name[]=x')).status, 404);
    assert.equal((await lab.get('/api/diagram?vertical=nope')).status, 400);
    assert.equal(hasDiagram('toString'), false);
  } finally { await lab.close(); }
});

test('the arrow numbering is stripped only when it is the arrow\'s own number: a label that starts with another number keeps it', () => {
  assert.equal(stripOwnNumber('3 short-lived credentials', 2), 'short-lived credentials');
  assert.equal(stripOwnNumber('3 retries', 0), '3 retries');
  assert.equal(stripOwnNumber('3b first model', 2), 'first model');
  assert.equal(stripOwnNumber('12 months', 2), '12 months');
});
