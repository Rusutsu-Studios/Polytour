import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const packages = (names: string) =>
  new RegExp(`node_modules[\\\\/](?:${names})[\\\\/]`);

/** What every screen is written in. The extended Latin files wait to be needed. */
const FIRST_FONTS = [
  "nunito-latin-wght-normal.woff2",
  "lilita-one-latin-400-normal.woff2",
];

/**
 * Fetches the fonts beside the code, before the first text asks for them, so that
 * the page does not change typeface under the player. Builds only: the address is
 * the one the built styles use, and the development server has another.
 */
const preloadFonts = (): Plugin => ({
  name: "polytour:preload-fonts",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler: (_html, { bundle = {} }) =>
      FIRST_FONTS.map((name) => {
        const font = Object.values(bundle).find(
          (file) => file.type === "asset" && file.names.includes(name),
        );
        if (!font)
          throw new Error(`The styles no longer use the font ${name}.`);
        return {
          tag: "link",
          attrs: {
            rel: "preload",
            as: "font",
            type: "font/woff2",
            // Fonts are always asked for this way: without it, they come twice.
            crossorigin: true,
            href: `/${font.fileName}`,
          },
          // In the head, Chromium holds the first paint until they have come.
          injectTo: "body",
        };
      }),
  },
});

export default defineConfig({
  plugins: [react(), cloudflare(), preloadFonts()],
  environments: {
    // The Worker stays one file.
    client: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              // Libraries keep their file, and its name, from one version of the
              // game to the next: a returning player fetches only the game's code.
              groups: [
                {
                  name: "page-libraries",
                  test: packages(
                    "react|react-dom|scheduler|use-sync-external-store|motion|motion-dom|motion-utils|framer-motion|zod",
                  ),
                },
                // Apart from the renderer: Toaster draws the pictures of the lots
                // with this file alone, and must not fetch the 3D scene for them.
                {
                  name: "three-core",
                  test: /node_modules[\\/]three[\\/]build[\\/]three\.core/,
                  priority: 1,
                },
                // three/examples is left out: its BufferGeometryUtils serves those
                // pictures too, and would bring this whole file along.
                {
                  name: "scene-libraries",
                  test: packages(
                    "three[\\\\/]build|gsap|its-fine|zustand|suspend-react|react-use-measure|@react-three[\\\\/]fiber",
                  ),
                },
              ],
            },
          },
        },
      },
    },
  },
});
