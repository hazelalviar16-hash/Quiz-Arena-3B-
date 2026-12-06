import nextConstants from 'next/constants.js';

export default function nextConfig(phase) {
  return {
    devIndicators: false,
    // Keep production builds from replacing chunks used by the running dev server.
    distDir: phase === nextConstants.PHASE_DEVELOPMENT_SERVER ? '.next-dev' : '.next',
  };
}
