// Guard for the DB tests, which truncate tables: the test database must be a
// "*_test" database and must not be the app database, however the two URLs
// are written (host aliases, query params). Messages name variables only,
// never URLs, which carry the password.

function databaseName(url: string | undefined): string | null {
  if (!url) return null;
  const parsed = URL.parse(url);
  if (!parsed) return null;
  const name = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  return name === "" ? null : name;
}

export function assertTestDatabase(
  testUrl: string | undefined,
  appUrl: string | undefined,
): asserts testUrl is string {
  const testName = databaseName(testUrl);
  if (testName === null) {
    throw new Error(
      "DATABASE_URL_TEST must be a PostgreSQL URL with a database name",
    );
  }
  if (!testName.endsWith("_test")) {
    throw new Error("DATABASE_URL_TEST must name a database ending in _test");
  }
  if (testName === databaseName(appUrl)) {
    throw new Error(
      "DATABASE_URL_TEST must name a different database from DATABASE_URL",
    );
  }
}
