export function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.NODE_ENV === 'production') throw new Error('Set DATABASE_URL for production.');
  return `postgresql://gather:gather@127.0.0.1:${process.env.DB_PORT ?? '5432'}/gather`;
}
