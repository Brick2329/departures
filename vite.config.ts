import { defineConfig } from 'vite'

export default defineConfig({
  // Na GitHub Pages běží hra v podsložce podle názvu repozitáře, doplní ji workflow.
  base: process.env.BASE_PATH ?? '/',
  worker: { format: 'es' },
  build: { target: 'es2023', chunkSizeWarningLimit: 1200 },
})
