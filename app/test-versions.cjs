const assert = require("node:assert/strict");
const { annotate, compare, revision, check } = require("./versions.cjs");
const face = (value, id, style = "Regular") => ({
  name: "Sample",
  postscript: "Sample-" + style,
  style,
  ext: ".ttf",
  version: "Version " + value,
  id,
});
const older = face("1.003;PS 001.003;hotconv 1.0.88", "old"),
  newer = face("2.000", "new"),
  bold = face("1.003", "bold", "Bold"),
  unknown = face("Unknown;hotconv 2.01", "na");
older.active = true;
newer.cloud = true;
newer.conflict = check(newer, {}, { old: older }, { old: true });
assert(newer.conflict.newer);
const rows = annotate([older, newer, bold, unknown]);
assert.deepEqual(
  rows.map((f) => f.releaseState),
  ["older", "latest", "", ""],
);
assert(older.updateAvailable);
assert.equal(revision(unknown), "");
assert.equal(compare("1.10", "1.100"), 0);
assert.equal(compare("1.003", "1.03"), -1);
assert.equal(compare("1.0.10", "1.0.9"), 1);
older.active = false;
newer.active = true;
newer.conflict = null;
annotate(rows);
assert(!rows.some((f) => f.updateAvailable));
annotate([older]);
assert.equal(older.releaseState, "");
console.log(
  "Version ordering, unknown builds, active style, cloud and switching OK",
);
