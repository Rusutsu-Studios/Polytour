// What check-bundle-size.ts verifies in the files of a production build besides
// their size: how long a browser keeps them, which ones Toaster fetches, and the
// fonts asked for ahead. Each check returns what is wrong, one sentence a problem.

/** Cache-Control for one address by the rules of public/_headers: exact or `/x/*`. */
export function cacheControl(headers: string, address: string): string {
  let applies = false;
  let values: string[] = [];
  for (const line of headers.split("\n").map((text) => text.trim())) {
    if (line.startsWith("/"))
      applies = line.endsWith("*")
        ? address.startsWith(line.slice(0, -1))
        : address === line;
    else if (applies && /^! *cache-control$/i.test(line)) values = [];
    // Two rules for one file do not replace each other: Cloudflare sends both.
    else if (applies && /^cache-control:/i.test(line))
      values.push(line.slice(line.indexOf(":") + 1).trim());
  }
  return values.join(", ");
}

/**
 * A browser never asks again for a file it may keep for a year, so its name must
 * change with its content. The names in public/ do not, whatever they look like:
 * `music-local-forecast-elevator.webm` could pass for one with a hash.
 */
export function cacheProblems(
  built: readonly string[],
  publicFiles: ReadonlySet<string>,
  headers: string,
): string[] {
  return built.flatMap((file) => {
    const kept = cacheControl(headers, `/${file}`).includes("immutable");
    if (publicFiles.has(file))
      return kept
        ? `${file} comes from public/ and keeps its name when it changes: give it a rule in public/_headers like the one of the sounds.`
        : [];
    if (!file.startsWith("assets/")) return [];
    if (!/-[\w-]{8}\.\w+$/.test(file))
      return `${file} has no hash in its name, and browsers would keep it for a year.`;
    return kept ? [] : `${file} is not kept by browsers: see public/_headers.`;
  });
}

/** Words of each library that no minifier changes. */
const SCENE_ONLY = {
  "the renderer of three.js": "THREE.WebGLRenderer",
  "react-three-fiber": "R3F: ",
  gsap: "GSAP target",
};
/** The chunks a page never asks for on Toaster: BoardPreview.tsx, preload.ts. */
const NOT_ON_TOASTER = /^(?:BoardScene|board-spots)-/;

/**
 * Toaster draws no 3D board, on the weakest computers: nothing it can fetch, now
 * or later, may bring the code of the scene along. One small file moved to another
 * chunk is enough for that.
 */
export function toasterProblems(
  scripts: ReadonlyMap<string, string>,
  entry: string,
): string[] {
  if (!scripts.has(entry))
    return [`index.html starts no script of the build ("${entry}").`];
  const reached = new Map([[entry, entry]]);
  for (const [file, path] of reached)
    for (const [, next] of (scripts.get(file) ?? "").matchAll(
      /["'`]\.\/([\w.-]+\.js)["'`]/g,
    ))
      if (next && !NOT_ON_TOASTER.test(next) && !reached.has(next))
        reached.set(next, `${path} > ${next}`);
  return Object.entries(SCENE_ONLY).flatMap(([library, words]) => {
    const holders = [...scripts].filter(([, code]) => code.includes(words));
    if (holders.length === 0)
      return `No file holds "${words}" any more: find another way to recognise ${library}.`;
    return holders.flatMap(([file]) => {
      const path = reached.get(file);
      return path ? `Toaster would fetch ${library}: ${path}` : [];
    });
  });
}

/** The page asks ahead for the Latin fonts of its styles, and for no other. */
export function fontProblems(html: string, css: string): string[] {
  const wanted = new Set(
    [...css.matchAll(/url\(["']?([^"')]+\.woff2)/g)]
      .map(([, address = ""]) => address)
      .filter((address) => !address.includes("-latin-ext-")),
  );
  const links = [...html.matchAll(/<link\b[^>]*>/g)]
    .map(([link]) => link)
    .filter((link) => /\bas="font"/.test(link));
  const asked = links.map((link) => /\bhref="([^"]+)"/.exec(link)?.[1] ?? "");
  const problems = links
    .filter((link) => !/\bcrossorigin\b/.test(link))
    .map((link) => `Without crossorigin the font comes twice: ${link}`);
  if (/\bas="font"[\s\S]*<body\b/.test(html))
    problems.push(
      "A font asked for ahead in the head holds the first paint in Chromium: ask in the body.",
    );
  if (wanted.size === 0 || asked.sort().join() !== [...wanted].sort().join())
    problems.push(
      `index.html preloads [${asked.join(", ")}], its styles use [${[...wanted].join(", ")}]: see FIRST_FONTS in vite.config.ts.`,
    );
  return problems;
}
