import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  // The dev indicator is not part of the app: hide it in captures and in the
  // E2E run (Next 16.5 gives it role="status", which collides with ours).
  ...(process.env.MARKETING_CAPTURE_MODE === "true" ||
  process.env.E2E_DEV_SERVER === "true"
    ? { devIndicators: false }
    : {}),
  // Desktop edition (pnpm build:desktop): self-contained server.js.
  ...(process.env.NEXT_OUTPUT === "standalone"
    ? { output: "standalone" as const }
    : {}),
  // With a proxy (src/proxy.ts) Next buffers request bodies and truncates them
  // at 10 MB. Workspace packages (doc 52) can be larger; the import route
  // refuses anything over WORKSPACE_PACKAGE_MAX_UPLOAD_BYTES itself.
  experimental: { proxyClientMaxBodySize: "256mb" },
  poweredByHeader: false,
  reactStrictMode: true,
  async headers() {
    const production = process.env.NODE_ENV === "production";
    const staging = process.env.APP_ENV === "staging";
    const securityHeaders = [
      {
        key: "Content-Security-Policy",
        value: `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline'${production ? "" : " 'unsafe-eval'"}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; frame-src 'none'`,
      },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
      },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
      { key: "X-Frame-Options", value: "DENY" },
      ...(production
        ? [
            {
              key: "Strict-Transport-Security",
              value: "max-age=31536000; includeSubDomains",
            },
          ]
        : []),
    ];
    return [
      {
        source: "/:path*",
        headers: [
          ...securityHeaders,
          ...(staging
            ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]
            : []),
        ],
      },
      {
        source: "/app/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/api/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
