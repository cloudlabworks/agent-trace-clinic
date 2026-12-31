import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Load the exact output as a standalone VSIX would. Only VS Code is external.
const code = readFileSync(new URL('../dist/extension.cjs',import.meta.url),'utf8');
const module = {exports:{}};
runInNewContext(code,{module,Buffer,require(id) {
  assert.equal(id,'vscode');
  return {};
}});
assert.equal(typeof module.exports.activate,'function');
