/** @type {import('next').NextConfig} */
module.exports = {
  poweredByHeader: false,
  // Don't write an AGENTS.md into the project.
  agentRules: false,
  experimental: { agentUpgrade: false },
};
