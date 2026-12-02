import { readFile } from "node:fs/promises";
import type { FastifyInstance } from "fastify";

export function registerWorkspace(app: FastifyInstance) {
  const root = new URL("../../", import.meta.url);
  const files = [
    ["/", "docs/index.html", "text/html"],
    ["/style.css", "docs/style.css", "text/css"],
    ["/app.js", "docs/app.js", "text/javascript"],
    ["/data.js", "docs/data.js", "text/javascript"],
    ["/account", "web/account.html", "text/html"],
    ["/share/:shareId", "web/depot.html", "text/html"],
    ["/depots/:scenarioId", "web/depot.html", "text/html"],
    ["/depot.js", "web/depot.js", "text/javascript"],
    ["/depot.css", "web/depot.css", "text/css"],
    ["/account.js", "web/account.js", "text/javascript"],
  ];
  for (const [route, file, mime] of files) {
    app.get(route, async (_request, reply) => {
      let content = await readFile(new URL(file, root), "utf8");
      if (route === "/") content = content.replace(/id="accountLink" href="[^"]*"/, 'id="accountLink" href="/account"');
      if (route === "/share/:shareId") reply.header("Referrer-Policy", "no-referrer").header("X-Robots-Tag", "noindex");
      return reply.header("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'")
        .header("X-Content-Type-Options", "nosniff").type(mime + "; charset=utf-8").send(content);
    });
  }
}
