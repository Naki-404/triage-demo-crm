# Qazaq CRM: API + built frontend in one image (build context: repository root).
FROM node:22-alpine@sha256:2dcba0c1231f6aeb65339ab6c76a46f4c1e5f697de5a48243abdcbf50edbc498 AS frontend
WORKDIR /ui
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend .
RUN npm run build

FROM python:3.12-slim@sha256:5b5fe805d367f8f5a359ded6ab2652b7f9a206453ee6ee789c0045ba6ec15016
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
# Debian security updates published after the pinned base was built (the official image lags them by weeks)
RUN apt-get update \
    && DEBIAN_FRONTEND=noninteractive apt-get -y --no-install-recommends upgrade \
    && rm -rf /var/lib/apt/lists/*
COPY backend/requirements.txt /app/requirements.txt
RUN pip install -r /app/requirements.txt && useradd --create-home --uid 10002 crm
COPY backend /app
COPY --from=frontend /ui/dist /app/static
RUN rm -rf /app/tests /app/logs && mkdir -p /app/exports /app/logs && chown -R crm:crm /app/exports /app/logs
USER crm
# Safe by default: lab/stand deployments must opt out explicitly (ENVIRONMENT=development + own secrets).
ENV STATIC_DIR=/app/static ENVIRONMENT=production STAND_CONTROL_ENABLED=false FORWARDED_ALLOW_IPS=127.0.0.1
EXPOSE 9000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:9000/health')"
CMD ["sh", "-c", "python -m alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 9000 --proxy-headers --forwarded-allow-ips=\"$FORWARDED_ALLOW_IPS\""]
