"""Cross-cutting HTTP hardening: security headers and a same-origin check for cookie-authenticated writes."""
from __future__ import annotations

from urllib.parse import urlparse

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from .auth import COOKIE
from .config import settings
from .observe import emit

UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

# The browser's built-in PDF/image viewer does not work under a locked-down policy, so stored documents are
# served without the API policy (they get their own response headers in the documents router).
CSP_EXEMPT_MARKER = "/documents/"
API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"


def allowed_origins() -> set[str]:
    origins = {o.rstrip("/") for o in settings.cors_origins}
    parsed = urlparse(settings.BASE_URL)
    if parsed.scheme and parsed.netloc:
        origins.add(f"{parsed.scheme}://{parsed.netloc}")
    return origins


class OriginCheckMiddleware(BaseHTTPMiddleware):
    """A write that carries the session cookie must come from one of our own pages.

    SameSite=Lax already keeps the cookie off cross-site POSTs in current browsers; this closes the same-site
    sibling-domain and old-browser gaps. Requests without an Origin header (scripts, the simulator, tests) pass.
    """

    async def dispatch(self, request: Request, call_next):
        if request.method in UNSAFE_METHODS and request.cookies.get(COOKIE):
            origin = request.headers.get("origin")
            if origin and origin.rstrip("/") not in allowed_origins():
                emit("security.csrf_blocked", "warning", f"cross-origin write refused from {origin[:100]}", request)
                return JSONResponse({"detail": "Cross-origin request refused"}, status_code=403)
        return await call_next(request)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response: Response = await call_next(request)
        headers = response.headers
        headers.setdefault("X-Content-Type-Options", "nosniff")
        headers.setdefault("X-Frame-Options", "DENY")
        headers.setdefault("Referrer-Policy", "same-origin")
        headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
        path = request.url.path
        if path.startswith("/api/") and CSP_EXEMPT_MARKER not in path:
            headers.setdefault("Content-Security-Policy", API_CSP)
            headers.setdefault("Cache-Control", "no-store")
        if settings.COOKIE_SECURE:
            headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response
