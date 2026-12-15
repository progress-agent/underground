import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultOutlineSet } from '../src/outline-default.js';
import { roadLook } from '../src/road-style.js';

test('desktop draws outline set a by default; a touch device keeps rectangles', () => {
  assert.equal(defaultOutlineSet('', false), 'a');
  assert.equal(defaultOutlineSet('?fast=1&fps=1', false), 'a');
  assert.equal(defaultOutlineSet('', true), null);
});
test('the link always wins, on both', () => {
  for (const touch of [false, true]) {
    assert.equal(defaultOutlineSet('?outlines=a', touch), 'a');
    assert.equal(defaultOutlineSet('?outlines=b', touch), 'b');
    assert.equal(defaultOutlineSet('?outlines=0', touch), null);
    assert.equal(defaultOutlineSet('?outlines=nonsense', touch), null);
  }
});
test('the square comparison draws boxes alone unless a set is asked for', () => {
  assert.equal(defaultOutlineSet('?bshape=square', false), null);
  assert.equal(defaultOutlineSet('?bshape=square&outlines=a', false), 'a');
});
test('Painted lines is the default road look and Plain stays reachable', () => {
  for (const value of [undefined, null, '', '3', 'nonsense']) assert.equal(roadLook(value), 3);
  assert.equal(roadLook('2'), 2); assert.equal(roadLook(2), 2);
});
