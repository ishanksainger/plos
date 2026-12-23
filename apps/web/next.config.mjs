/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@nis/brand-tokens', '@nis/ui', '@nis/razorpay-sdk'],
  experimental: {
    typedRoutes: false,
  },
  // Static pages in public/ that live at a clean URL (public/diwali/index.html -> /diwali).
  async rewrites() {
    return [
      { source: '/diwali', destination: '/diwali/index.html' },
      { source: '/tatkal', destination: '/tatkal/index.html' },
      { source: '/prompts', destination: '/prompts/index.html' },
      { source: '/styles', destination: '/styles/index.html' },
      { source: '/flight', destination: '/flight/index.html' },
      { source: '/tapri', destination: '/tapri/index.html' },
      { source: '/naksha', destination: '/naksha/index.html' },
      { source: '/papa', destination: '/papa/index.html' },
      { source: '/paisa', destination: '/paisa/index.html' },
      // /menu/ is sent to /menu by Next (308, hash kept); the page uses /menu/... paths so both work.
      { source: '/menu', destination: '/menu/index.html' },
      // /dash is the page for the DASH reel; /dash/app is the app itself. Both use absolute /dash/... paths (see /menu).
      { source: '/dash', destination: '/dash/index.html' },
      { source: '/dash/app', destination: '/dash/app/index.html' },
      // /kitab is the steps page for the KITAB reel (school book in 3D). It uses absolute /kitab/... paths (see /menu).
      { source: '/kitab', destination: '/kitab/index.html' },
      // /dimaag is the page for the DIMAAG reel (empty your head, plan tomorrow). It uses a base tag for /dimaag/ (see /menu).
      { source: '/dimaag', destination: '/dimaag/index.html' },
      // /effects is the page for the EFFECTS reel (ten website effects to play). It uses absolute /effects/... paths (see /menu).
      { source: '/effects', destination: '/effects/index.html' },
      // /paper is the page for the PAPER FILM reel (six photos in, a paper film out, made on the phone). It uses a base tag for /paper/ (see /menu).
      { source: '/paper', destination: '/paper/index.html' },
    ];
  },
};

export default nextConfig;
