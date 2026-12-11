import { cp, mkdir, readFile, readdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontendRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(frontendRoot, "..");
const packageRoot = resolve(
  frontendRoot,
  "node_modules/@fortawesome/fontawesome-free",
);
const targetRoot = resolve(
  repositoryRoot,
  "books/static/books/vendor/fontawesome",
);
const stylesheet = resolve(packageRoot, "css/all.min.css");
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

async function findIconClasses(directory) {
  const classes = new Set();
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      for (const iconClass of await findIconClasses(entryPath)) {
        classes.add(iconClass);
      }
    } else if (entry.name.endsWith(".js")) {
      const source = utf8Decoder.decode(await readFile(entryPath));
      if (/(?:\u00c3[\u00a0-\u00bf]|\u00e2(?:\u20ac|\u0153|\u201c|\u201d)|\u00f0\u0178|\ufffd)/i.test(source)) {
        throw new Error(`Possible UTF-8 mojibake in ${entryPath}`);
      }
      for (const match of source.matchAll(/\bfa-[a-z0-9-]+/g)) {
        classes.add(match[0]);
      }
    }
  }
  return classes;
}

const css = await readFile(stylesheet, "utf8");
const missingClasses = [];
for (const iconClass of await findIconClasses(resolve(frontendRoot, "js"))) {
  const selector = new RegExp(`\\.${iconClass}(?=[,:{\\s])`);
  if (!selector.test(css)) missingClasses.push(iconClass);
}
if (missingClasses.length) {
  throw new Error(
    `Font Awesome classes missing from the installed package: ${missingClasses.join(", ")}`,
  );
}

await mkdir(resolve(targetRoot, "css"), { recursive: true });
await cp(stylesheet, resolve(targetRoot, "css/all.min.css"));
await cp(resolve(packageRoot, "webfonts"), resolve(targetRoot, "webfonts"), {
  recursive: true,
  force: true,
});
await cp(resolve(packageRoot, "LICENSE.txt"), resolve(targetRoot, "LICENSE.txt"));
