export function databaseUrl(): string {
  return process.env.DATABASE_URL ??
    `postgresql://gather:gather@127.0.0.1:${process.env.DB_PORT ?? '5432'}/gather`;
}
