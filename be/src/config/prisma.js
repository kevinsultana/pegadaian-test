const { PrismaClient } = require('@prisma/client');

function buildDatasourceUrl(rawUrl) {
  if (!rawUrl) return undefined;
  const sep = rawUrl.includes('?') ? '&' : '?';
  const params = [];
  if (!rawUrl.includes('connect_timeout=')) params.push('connect_timeout=15');
  if (!rawUrl.includes('pool_timeout=')) params.push('pool_timeout=20');
  if (!rawUrl.includes('connection_limit=')) params.push('connection_limit=5');
  return params.length > 0 ? `${rawUrl}${sep}${params.join('&')}` : rawUrl;
}

const datasourceUrl = buildDatasourceUrl(process.env.DATABASE_URL);

const prisma = new PrismaClient({
  ...(datasourceUrl ? { datasources: { db: { url: datasourceUrl } } } : {}),
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

module.exports = prisma;
