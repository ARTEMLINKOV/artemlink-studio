import fs from "node:fs";
import path from "node:path";
import https from "node:https";
import crypto from "node:crypto";

const version = "26.15.0";
const url = `https://nodejs.org/dist/v${version}/win-x64/node.exe`;
const expectedSha256 = "833569f1bb586ea2e7547383f02b5f1fc3fb70fd9204399c40625603c3794588";
const outDir = path.join(process.cwd(), "build-tools");
const outFile = path.join(outDir, "node.exe");

function download(url, destination, redirects = 5) {
  return new Promise((resolve, reject) => {
    https.get(url, response => {
      if ([301, 302, 307, 308].includes(response.statusCode) && response.headers.location && redirects > 0) {
        response.resume();
        return resolve(download(response.headers.location, destination, redirects - 1));
      }
      if (response.statusCode !== 200) {
        response.resume();
        return reject(new Error(`Node.js download failed: HTTP ${response.statusCode}`));
      }
      const file = fs.createWriteStream(destination);
      response.pipe(file);
      file.on("finish", () => file.close(resolve));
      file.on("error", reject);
    }).on("error", reject);
  });
}

fs.mkdirSync(outDir, { recursive: true });
if (!fs.existsSync(outFile)) {
  console.log(`Downloading official Node.js ${version} Windows x64 runtime...`);
  await download(url, outFile);
}
const actual = crypto.createHash("sha256").update(fs.readFileSync(outFile)).digest("hex");
if (actual !== expectedSha256) {
  fs.rmSync(outFile, { force: true });
  throw new Error(`node.exe SHA-256 mismatch. Expected ${expectedSha256}, got ${actual}`);
}
console.log("Windows Node.js runtime verified.");
