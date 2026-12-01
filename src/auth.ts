import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from "node:crypto";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";

declare module "fastify" {
  interface FastifyRequest { accountId: string }
}

const lifetimeSeconds = 7 * 24 * 60 * 60;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const credentials = {
  type: "object", required: ["username", "password"], additionalProperties: false,
  properties: {
    username: { type: "string", pattern: "^[A-Za-z0-9_]{3,32}$" },
    password: { type: "string", minLength: 15, maxLength: 128 },
  },
};

function passwordKey(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export function installAuth(app: FastifyInstance, pool: Pool) {
  const secure = process.env.NODE_ENV === "production";
  const cookieName = secure ? "__Host-gridslot" : "gridslot";
  const cookieOptions = { path: "/", httpOnly: true, sameSite: "strict" as const, secure };
  app.register(cookie);
  app.register(rateLimit, { global: false });
  app.decorateRequest("accountId", "");
  app.addHook("onRequest", async (request, reply) => {
    const origin = request.headers.origin;
    if (request.method === "POST" && (request.headers["sec-fetch-site"] === "cross-site" ||
      (origin !== undefined && origin !== (secure ? "https://" : "http://") + request.headers.host))) {
      return reply.code(403).send({ message: "Use the account workspace on its own origin" });
    }
  });

  async function session(request: FastifyRequest) {
    const token = request.cookies[cookieName];
    if (!token || !/^[0-9a-f]{64}$/.test(token)) return undefined;
    const { rows } = await pool.query<{ id: string; username: string }>(
      `SELECT a.id, a.username FROM accounts a JOIN account_sessions s ON a.id = s.account_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`, [digest(token)],
    );
    return rows[0];
  }

  app.register(async (routes) => {
    routes.addHook("onRequest", async (_request, reply) => { reply.header("Cache-Control", "no-store"); });
    const options = { schema: { body: credentials }, config: { rateLimit: { max: 12, timeWindow: "10 minutes" } } };
    type Login = { Body: { username: string; password: string } };
    routes.post<Login>("/auth/register", options, async ({ body }, reply) => {
      const username = body.username.toLowerCase();
      const salt = randomBytes(16).toString("hex");
      const hash = salt + ":" + (await passwordKey(body.password, salt)).toString("hex");
      const token = randomBytes(32).toString("hex");
      const { rowCount } = await pool.query(
        `WITH created AS (INSERT INTO accounts (id, username, password_hash) VALUES ($1,$2,$3)
          ON CONFLICT (username) DO NOTHING RETURNING id)
         INSERT INTO account_sessions SELECT $4, id, now() + interval '7 days' FROM created`,
        [randomUUID(), username, hash, digest(token)],
      );
      if (!rowCount) return reply.code(409).send({ message: "That username is unavailable" });
      return reply.setCookie(cookieName, token, { ...cookieOptions, maxAge: lifetimeSeconds }).code(201).send({ username });
    });
    routes.post<Login>("/auth/login", options, async ({ body }, reply) => {
      const username = body.username.toLowerCase();
      const { rows } = await pool.query<{ id: string; password_hash: string }>(
        "SELECT id, password_hash FROM accounts WHERE username = $1", [username],
      );
      const account = rows[0];
      const [salt, expected] = account?.password_hash.split(":") ?? ["unknown-account", "00".repeat(64)];
      const actual = await passwordKey(body.password, salt);
      if (!timingSafeEqual(actual, Buffer.from(expected, "hex")) || !account) {
        return reply.code(401).send({ message: "Incorrect username or password" });
      }
      const token = randomBytes(32).toString("hex");
      await pool.query("INSERT INTO account_sessions VALUES ($1,$2,now() + interval '7 days')", [digest(token), account.id]);
      return reply.setCookie(cookieName, token, { ...cookieOptions, maxAge: lifetimeSeconds }).send({ username });
    });
    routes.get("/auth/me", async (request) => ({ username: (await session(request))?.username ?? null }));
    routes.post("/auth/logout", async (request, reply) => {
      const token = request.cookies[cookieName];
      if (token) await pool.query("DELETE FROM account_sessions WHERE token_hash = $1", [digest(token)]);
      return reply.clearCookie(cookieName, cookieOptions).code(204).send();
    });
  });

  return async function requireAccount(request: FastifyRequest, reply: FastifyReply) {
    reply.header("Cache-Control", "no-store");
    const account = await session(request);
    if (!account) return reply.code(401).send({ message: "Sign in to access your scenarios" });
    request.accountId = account.id;
  };
}
