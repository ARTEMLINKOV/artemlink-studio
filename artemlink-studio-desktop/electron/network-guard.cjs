"use strict";

function isLoopbackAddress(address) {
  return address === "127.0.0.1" || address === "::1" || address === "::ffff:127.0.0.1";
}

function isOwnerOnlyRequest(rawUrl, method) {
  let pathname = "/";
  try { pathname = new URL(rawUrl || "/", "http://localhost").pathname; } catch {}
  const verb = String(method || "GET").toUpperCase();
  return pathname.startsWith("/api/admin/") ||
    pathname === "/api/auth/setup" || pathname === "/api/auth/login" ||
    pathname === "/api/auth/logout" || pathname === "/api/auth/password" ||
    pathname === "/api/auth/me" ||
    (pathname === "/api/orders" && verb === "GET") ||
    (new RegExp("^/api/orders/[^/]+$").test(pathname) && verb === "PATCH") ||
    (new RegExp("^/api/orders/[^/]+/payment$").test(pathname) && verb === "PATCH") ||
    (new RegExp("^/api/orders/[^/]+/contract$").test(pathname) && verb === "PUT") ||
    (new RegExp("^/api/orders/[^/]+/versions$").test(pathname) && verb === "POST") ||
    pathname === "/api/settings/upload-destination" ||
    (pathname === "/api/socials" && verb === "PUT") ||
    (pathname === "/api/support" && verb === "GET");
}

function shouldBlockOwnerRequest(remoteAddress, rawUrl, method, lanMode) {
  return lanMode === true &&
    !isLoopbackAddress(remoteAddress) &&
    isOwnerOnlyRequest(rawUrl, method);
}

module.exports = { isLoopbackAddress, isOwnerOnlyRequest, shouldBlockOwnerRequest };
