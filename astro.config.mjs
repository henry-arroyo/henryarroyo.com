import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { contentEditor } from "./editor/plugin.ts";

export default defineConfig({
  site: "https://henryarroyo.com",
  output: "static",
  trailingSlash: "always",
  build: { format: "directory" },
  // Preferences is a device-local settings page, not content worth indexing. Neither is the editor.
  integrations: [sitemap({ filter: (page) => !/\/(preferences|edit)\//.test(page) }), contentEditor()],
  devToolbar: { enabled: false },
  vite: { build: { chunkSizeWarningLimit: 700 } },
});
