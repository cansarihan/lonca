/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  poweredByHeader: false,
  async rewrites() {
    return [{ source: "/.well-known/stellar.toml", destination: "/api/stellar-toml" }];
  },
};
