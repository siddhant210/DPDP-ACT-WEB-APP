import type { NextConfig } from 'next'
export default {
  poweredByHeader: false,
  serverExternalPackages: ['pg', 'nodemailer'],
  outputFileTracingIncludes: { '/**': ['./legal/*.md'] },
  experimental: { serverActions: { bodySizeLimit: '1mb' } },
} satisfies NextConfig
