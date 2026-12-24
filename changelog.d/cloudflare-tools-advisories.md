<!-- internal -->

### Fixed

- Update the Cloudflare development tools (Wrangler, Vite plugin and Vitest plugin)
  so they no longer install versions of undici, ws, zod and semver with known
  advisories. These copies run on developer machines and in CI; the published
  game never contained them.
- Remove the sharp override: the updated tools ask for the patched version themselves.
