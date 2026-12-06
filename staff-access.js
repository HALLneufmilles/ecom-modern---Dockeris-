const path = require("node:path");
const express = require("express");

const COOKIE_NAME = "mvdw_staff_session";
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const WRITES = new Set(["login", "activate", "logout", "password"]);

function readStaffCookie(req) {
  const cookies = (req.get("Cookie") || "").split(";");
  const match = cookies.find((cookie) => cookie.trim().startsWith(`${COOKIE_NAME}=`));
  const token = match?.trim().slice(COOKIE_NAME.length + 1);
  return TOKEN.test(token || "") ? token : undefined;
}

function setStaffCookie(req, res, token) {
  const secure = req.secure || process.env.NODE_ENV === "production";
  res.append("Set-Cookie", `${COOKIE_NAME}=${token || ""}; Path=/seller; HttpOnly; SameSite=Lax; Max-Age=${token ? 43200 : 0}${secure ? "; Secure" : ""}`);
}

function trustedOrigin(req) {
  const configured = new URL(process.env.STOREFRONT_URL || "http://127.0.0.1:5000");
  const allowed = [configured.origin];
  if (process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(configured.hostname)) {
    configured.hostname = configured.hostname === "localhost" ? "127.0.0.1" : "localhost";
    allowed.push(configured.origin);
  }
  return allowed.includes(req.get("Origin"));
}

function registerStaffAccess(app, staticPath, getRegionId) {
  // Check decoded aliases before static files are served.
  app.use((req, res, next) => {
    let pathname;
    try {
      pathname = path.posix.normalize(decodeURIComponent(req.path).replace(/\\/g, "/")).toLowerCase();
    } catch {
      return next();
    }
    if (pathname === "/seller.html") return res.redirect("/seller");
    if (/^\/(?:add-product(?:\/|$)|addproduct\.html\/?$|s3url\/?$|delete-product\/?$)/.test(pathname)) {
      return res.sendStatus(404);
    }
    return next();
  });
  app.get("/seller", (_req, res) => {
    res.set("Cache-Control", "no-store").sendFile(path.join(staticPath, "seller.html"));
  });

  async function catalogue(req, res, edit = false) {
    res.set("Cache-Control", "no-store");
    const token = readStaffCookie(req);
    if (!token) return res.sendStatus(401);
    const secret = process.env.MVDW_STAFF_INTERNAL_SECRET;
    if (!/^[a-f0-9]{64}$/.test(secret || "")) return res.sendStatus(503);
    try {
      const response = await fetch(new URL("/internal/staff/catalogue", process.env.MEDUSA_BACKEND_URL || "http://medusa:9000"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-MVDW-Staff-Internal": secret },
        body: JSON.stringify({ token, productId: req.params.id, regionId: await getRegionId() }),
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      });
      if (!response.ok) return res.sendStatus([400, 401, 404].includes(response.status) ? response.status : 503);
      if (edit) return res.sendFile(path.join(staticPath, "addProduct.html"));
      return res.json(await response.json());
    } catch {
      return res.sendStatus(503);
    }
  }

  app.get("/seller/catalogue", (req, res) => catalogue(req, res));
  app.get("/seller/catalogue/:id", (req, res) => catalogue(req, res));
  app.get("/seller/edit/:id", (req, res) => catalogue(req, res, true));

  app.all("/seller/access/:action", express.json({ limit: "8kb" }), async (req, res) => {
    res.set("Cache-Control", "no-store");
    const action = req.params.action;
    if (action === "profile" ? req.method !== "GET" : !WRITES.has(action) || req.method !== "POST") {
      return res.sendStatus(404);
    }
    if (req.method === "POST" && !req.is("application/json")) return res.sendStatus(415);
    const secret = process.env.MVDW_STAFF_INTERNAL_SECRET;
    if (!/^[a-f0-9]{64}$/.test(secret || "")) return res.sendStatus(503);

    try {
      if (req.method === "POST" && !trustedOrigin(req)) return res.sendStatus(403);
      const { identifier, password, code, currentPassword } = req.body || {};
      const token = readStaffCookie(req);
      if (["profile", "password"].includes(action) && !token) return res.sendStatus(401);
      const response = await fetch(new URL(`/internal/staff/${action}`, process.env.MEDUSA_BACKEND_URL || "http://medusa:9000"), {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-MVDW-Staff-Internal": secret },
        body: JSON.stringify({ identifier, password, code, currentPassword, token, source: req.ip }),
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      });
      if (!response.ok) {
        if (response.status === 401 && action === "profile") setStaffCookie(req, res);
        if ([400, 401, 429].includes(response.status)) return res.sendStatus(response.status);
        return res.sendStatus(503);
      }
      if (action === "login") {
        const { token: issued } = await response.json();
        if (typeof issued !== "string" || !TOKEN.test(issued)) return res.sendStatus(503);
        setStaffCookie(req, res, issued);
      } else if (action === "profile") {
        return res.json(await response.json());
      } else if (action === "logout" || action === "password") {
        setStaffCookie(req, res);
      }
      return res.sendStatus(204);
    } catch {
      return res.sendStatus(503);
    }
  });

  app.post("/seller", (_req, res) => res.sendStatus(404));
}

module.exports = { registerStaffAccess };
