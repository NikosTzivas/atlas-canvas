// Copies the OCR engine, worker and language models next to the app so it can run offline.
// Run automatically by `pnpm build:app` / `pnpm start`. The output (public/ocr) is not committed.
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const req = createRequire(path.join(root, "excalidraw-app", "package.json"));
const out = path.join(root, "public", "ocr");

const pkgDir = (name, from = req) => path.dirname(from.resolve(`${name}/package.json`));

const tess = pkgDir("tesseract.js");
const core = pkgDir("tesseract.js-core", createRequire(path.join(tess, "package.json")));

const copy = (src, dest) => {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
};

copy(path.join(tess, "dist", "worker.min.js"), path.join(out, "worker.min.js"));
// LSTM-only engine, with and without SIMD (the engine picks the right one)
for (const f of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js"]) {
  copy(path.join(core, f), path.join(out, "core", f));
}
for (const lang of ["eng", "ell"]) {
  const dir = pkgDir(`@tesseract.js-data/${lang}`);
  copy(
    path.join(dir, "4.0.0_best_int", `${lang}.traineddata.gz`),
    path.join(out, "lang", `${lang}.traineddata.gz`),
  );
}
console.log("OCR assets copied to public/ocr");
