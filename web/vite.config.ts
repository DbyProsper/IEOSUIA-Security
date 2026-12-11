// No API proxy, CORS relaxation, or auth integration is admitted here.
// Future browser acceptance needs separately reviewed same-origin API hosting.
// Loopback-only development and preview; this is not deployment configuration.
export default {
  server: { host: '127.0.0.1', port: 53308, strictPort: true },
  preview: { host: '127.0.0.1', port: 53308, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: false },
};
