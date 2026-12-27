/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  trailingSlash: false,
  poweredByHeader: false,
  compress: true,
  transpilePackages: ['udf-editor'],
  serverExternalPackages: ['puppeteer-core', '@turbodocx/html-to-docx'],
  webpack: (config) => {
    // pdfjs tarayıcıda Node `canvas` kullanmaz; alias ile istemci paketine girmesini engelle.
    config.resolve.alias = { ...config.resolve.alias, canvas: false };
    return config;
  },
};

export default nextConfig;
