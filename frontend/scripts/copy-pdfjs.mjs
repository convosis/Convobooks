import { cp, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(frontendRoot, "..");
const packageRoot = resolve(frontendRoot, "node_modules/pdfjs-dist");
const targetRoot = resolve(repositoryRoot, "books/static/books/vendor/pdfjs");

await mkdir(targetRoot, { recursive: true });
await cp(resolve(packageRoot, "build/pdf.min.mjs"), resolve(targetRoot, "pdf.js"));
await cp(resolve(packageRoot, "build/pdf.worker.min.mjs"), resolve(targetRoot, "pdf.worker.js"));
for (const directory of ["cmaps", "standard_fonts", "wasm", "iccs", "image_decoders"]) {
  await cp(resolve(packageRoot, directory), resolve(targetRoot, directory), {
    recursive: true,
    force: true,
  });
}
await cp(resolve(packageRoot, "LICENSE"), resolve(targetRoot, "LICENSE"));
