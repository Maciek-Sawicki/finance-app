import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import tailwindcss from '@tailwindcss/vite'
import path from "path";
import fs from "fs";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  server: {
    // WSL gets no file-change events from Windows drives (/mnt/c), so without
    // polling the dev server keeps serving old code.
    watch: __dirname.startsWith("/mnt/") ? { usePolling: true, interval: 500 } : undefined,
    https: fs.existsSync(path.resolve(__dirname, "../server/certs/server.key")) ? {
      key: fs.readFileSync(path.resolve(__dirname, "../server/certs/server.key")),
      cert: fs.readFileSync(path.resolve(__dirname, "../server/certs/server.cert")),
    } : undefined,
  },
})
