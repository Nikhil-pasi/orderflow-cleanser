const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { processSaleOrders } = require("../src/processor");

const samplePath = process.env.SAMPLE_CSV || "C:\\Users\\user\\Downloads\\Sale Orders_27082026130337.csv";
const sample = fs.readFileSync(samplePath, "utf8");
const result = processSaleOrders(sample);

assert.strictEqual(result.summary.uploadedRows, 710);
assert.strictEqual(result.summary.removedBusyKidsRows, 89);
assert.strictEqual(result.summary.exportedRows, 621);
assert.strictEqual(result.headers.length, 20);
assert.strictEqual(result.rows[0][4], "0.04");
assert.strictEqual(result.rows[0][9], "India");
assert.strictEqual(result.rows[0][14], "Prepaid");
assert.match(result.rows[0][16], /^\d{2}-\d{2}-\d{4}$/);
assert.strictEqual(result.rows[0][17], "July");
assert.strictEqual(result.rows[0][18], "0");
assert.strictEqual(result.rows[0][19], "Shipped");
assert.ok(!result.rows.some((row) => row[0] === "NESTA-Act"));

const outputDir = path.join(__dirname, "..", "outputs");
fs.mkdirSync(outputDir, { recursive: true });
fs.writeFileSync(path.join(outputDir, "sample_processed.csv"), result.csv, "utf8");

console.log("All processor checks passed.");
console.log(result.summary);
