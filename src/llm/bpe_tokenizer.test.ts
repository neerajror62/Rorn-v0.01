import assert from "node:assert/strict";
import test from "node:test";
import { encodeBpe } from "./bpe_tokenizer.js";
import { tokenizeNgrams } from "./tokenizer.js";

test("byte-level BPE preserves tokenizer.json added token IDs", () => {
  assert.deepEqual(encodeBpe("<｜begin▁of▁sentence｜>"), [0]);
  assert.deepEqual(encodeBpe("<｜end▁of▁sentence｜>"), [1]);
  assert.deepEqual(encodeBpe("<｜Assistant｜>"), [128804]);
  assert.deepEqual(encodeBpe("<|EOT|>"), [128805]);
});

test("BPE uses tokenizer.json numeric splits and encodes code and Unicode", () => {
  assert.deepEqual(encodeBpe("1234"), [...encodeBpe("123"), ...encodeBpe("4")]);

  const ids = encodeBpe('fn main() {\n    let café = "hello";\n}');
  assert.ok(ids.length > 0);
  assert.ok(ids.every((id) => Number.isInteger(id) && id >= 0 && id < 129280));
  assert.ok(tokenizeNgrams("fn main() { let café = 1; }").some((feature) => feature.startsWith("bpe:")));
  assert.ok(tokenizeNgrams("fn main() { let café = 1; }").includes("main"));
});
