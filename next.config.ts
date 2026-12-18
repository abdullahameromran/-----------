import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  distDir: '.wisal-build',
  allowedDevOrigins: ['127.0.0.1'],
  outputFileTracingRoot: process.cwd(),
  // The offline exporter copies only its own launcher and a selected clinic.
  outputFileTracingExcludes: {
    '/*': ['data/**/*', 'test-data/**/*', 'artifacts/**/*', 'scripts/**/*', '.next/**/*'],
  },
  turbopack: { root: process.cwd() },
};

export default nextConfig;
