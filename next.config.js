/** @type {import('next').NextConfig} */
module.exports = {
  poweredByHeader: false,
  // Don't write an AGENTS.md into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Local mode has no login, so another website could otherwise put the app in a
  // hidden frame and trick someone into clicking its buttons.
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    },
  ],
};
