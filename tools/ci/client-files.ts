// What check-bundle-size.ts verifies in the files of a production build besides
// their size: how long a browser keeps them. A check returns what is wrong, one
// sentence a problem.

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
