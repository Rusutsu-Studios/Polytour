import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const packages = (names: string) =>
  new RegExp(`node_modules[\\\\/](?:${names})[\\\\/]`);

export default defineConfig({
  plugins: [react(), cloudflare()],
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
