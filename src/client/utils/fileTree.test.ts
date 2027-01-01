import assert from "node:assert/strict";
import test from "node:test";
import { buildFileTree } from "./fileTree.js";

test("buildFileTree retains empty folders alongside generated files", () => {
  const tree = buildFileTree([{ path: "src/main.rs", size: 24 }], ["assets/empty", "src"]);

  assert.deepEqual(tree.map((node) => node.name), ["assets", "src"]);
  assert.deepEqual(tree[0].children?.map((node) => node.name), ["empty"]);
  assert.equal(tree[0].children?.[0].kind, "folder");
  assert.deepEqual(tree[0].children?.[0].children, []);
  assert.deepEqual(tree[1].children?.map((node) => node.name), ["main.rs"]);
});
