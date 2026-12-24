// Copyright The Trilith Authors
// SPDX-License-Identifier: MIT-0

// A small ASP.NET Core app: it writes one row to PostgreSQL and shows the last ten.
//   GET /healthz  answers {"ok": true} and does not touch the database.
//   GET /         writes one row and shows the newest rows.
// DATABASE_URL is set by Trilith when a database is attached to the app. It has
// the form postgres://user:password@host:port/name.

using System.Net;
using Npgsql;

var port = Environment.GetEnvironmentVariable("PORT") ?? "8080";
var builder = WebApplication.CreateBuilder(args);

// Listen on every address, on the port that Trilith gives. The app reads PORT
// itself, so the image needs no shell to start.
builder.WebHost.UseUrls($"http://0.0.0.0:{port}");
var app = builder.Build();

app.MapGet("/healthz", () => Results.Json(new { ok = true }));

app.MapGet("/", async (HttpContext context) =>
{
    try
    {
        var rows = await RecordAndList(Environment.GetEnvironmentVariable("DATABASE_URL"), context.RequestAborted);
        var items = string.Concat(rows.Select(r => $"<li>#{r.Id} at {WebUtility.HtmlEncode(r.SeenAt)}</li>"));
        return Results.Content(
            "<!doctype html>\n<title>Visits</title>\n<h1>Visits</h1>\n" +
            "<p>This visit was just recorded. Newest first:</p>\n" +
            $"<ol>\n{items}\n</ol>\n",
            "text/html; charset=utf-8");
    }
    catch (Exception ex)
    {
        // The message is not shown: it may name the host. Its type is logged.
        app.Logger.LogError("database error: {Type}", ex.GetType().Name);
        return Results.Text("the database did not answer\n", "text/plain; charset=utf-8", statusCode: 503);
    }
});

app.Run();

// RecordAndList writes one visit and returns the newest ten.
static async Task<List<(long Id, string SeenAt)>> RecordAndList(string? url, CancellationToken ct)
{
    await using var conn = new NpgsqlConnection(ConnectionStringFrom(url));
    await conn.OpenAsync(ct);
    await Execute(conn, "CREATE TABLE IF NOT EXISTS visits (id bigserial PRIMARY KEY, seen_at timestamptz NOT NULL DEFAULT now())", ct);
    await Execute(conn, "INSERT INTO visits DEFAULT VALUES", ct);

    var rows = new List<(long Id, string SeenAt)>();
    await using var select = new NpgsqlCommand("SELECT id, seen_at FROM visits ORDER BY id DESC LIMIT 10", conn);
    await using var reader = await select.ExecuteReaderAsync(ct);
    while (await reader.ReadAsync(ct))
    {
        rows.Add((reader.GetInt64(0), reader.GetDateTime(1).ToString("O")));
    }
    return rows;
}

static async Task Execute(NpgsqlConnection conn, string sql, CancellationToken ct)
{
    await using var cmd = new NpgsqlCommand(sql, conn);
    await cmd.ExecuteNonQueryAsync(ct);
}

// ConnectionStringFrom reads the postgres:// URL that Trilith sets. The user name
// and password are unescaped, as a URL holds them.
static string ConnectionStringFrom(string? url)
{
    if (string.IsNullOrEmpty(url))
    {
        throw new InvalidOperationException("DATABASE_URL is not set");
    }
    var uri = new Uri(url);
    var login = uri.UserInfo.Split(':', 2);
    var builder = new NpgsqlConnectionStringBuilder
    {
        Host = uri.Host,
        Port = uri.Port > 0 ? uri.Port : 5432,
        Database = Uri.UnescapeDataString(uri.AbsolutePath.TrimStart('/')),
        Username = Uri.UnescapeDataString(login[0]),
        Password = login.Length > 1 ? Uri.UnescapeDataString(login[1]) : null,
        // This image has no Kerberos library, and the login is a password. Without
        // this line, Npgsql probes for that library at the first connection and
        // prints an error, although it then goes on without it.
        GssEncryptionMode = GssEncryptionMode.Disable,
    };
    return builder.ConnectionString;
}
