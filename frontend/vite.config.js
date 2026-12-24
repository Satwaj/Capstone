import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // `docker compose up` serves the API here. On Kubernetes set API_PROXY=http://localhost
    proxy: { "/api": { target: process.env.API_PROXY || "http://localhost:8080" } },
  },
});
