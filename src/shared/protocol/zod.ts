import { z } from "zod";

// Zod can compile its schemas with `new Function`, which the page's security
// policy refuses: the browser would report a violation at every visit. Schemas
// used by the page import `z` from here, so this runs before any of them exists.
z.config({ jitless: true });

export { z };
