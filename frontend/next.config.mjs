/** @type {import('next').NextConfig} */

// Cross-origin isolation unlocks SharedArrayBuffer, which the Zoom Meeting SDK needs for
// gallery view (several videos at once) and smoother video. COEP "credentialless" keeps
// third-party resources loading without CORP headers. Set ENABLE_CROSS_ORIGIN_ISOLATION=false
// to turn it off if another script on the meeting page breaks.
const crossOriginIsolation = process.env.ENABLE_CROSS_ORIGIN_ISOLATION !== 'false';

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async headers() {
    const meetingHeaders = [
      // Zoom needs camera, microphone and screen capture on the meeting page.
      { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), display-capture=(self)' },
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
    ];
    if (crossOriginIsolation) {
      meetingHeaders.push(
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
        { key: 'Cross-Origin-Embedder-Policy', value: 'credentialless' },
      );
    }
    return [{ source: '/meetings/:path*', headers: meetingHeaders }];
  },
};

export default nextConfig;
