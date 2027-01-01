import assert from "node:assert/strict";
import test from "node:test";
import { encodeBpe } from "./bpe_tokenizer.js";
import { tokenizeNgrams } from "./tokenizer.js";

test("byte-level BPE preserves StarCoder fill-in-middle special token IDs", () => {
  assert.deepEqual(encodeBpe("<fim_prefix>"), [1]);
  assert.deepEqual(encodeBpe("<fim_middle>"), [2]);
  assert.deepEqual(encodeBpe("<fim_suffix>"), [3]);
});

test("BPE encodes Rust punctuation, whitespace, and Unicode as valid vocabulary IDs", () => {
  const ids = encodeBpe('fn main() {\n    let café = "hello";\n}');
  assert.ok(ids.length > 0);
  assert.ok(ids.every((id) => Number.isInteger(id) && id >= 0 && id < 49152));
  assert.ok(tokenizeNgrams("fn main() { let café = 1; }").some((feature) => feature.startsWith("bpe:")));
  assert.ok(tokenizeNgrams("fn main() { let café = 1; }").includes("main"));
});
