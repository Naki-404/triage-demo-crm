"""Scans attached to a client card: passport copies, signed contracts, receipts."""
from __future__ import annotations

import re
import secrets
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, Response, UploadFile, status
from sqlalchemy.orm import Session

from ..auth import require_roles
from ..config import settings
from ..db import get_db
from ..models import Client, Document, User, UserRole
from ..observe import emit
from ..schemas import DocumentOut
from ..services import audit
from ..services.access import can_access

router = APIRouter(tags=["documents"])
ANY_ROLE = require_roles(UserRole.admin, UserRole.manager, UserRole.viewer)
WRITE_ROLE = require_roles(UserRole.admin, UserRole.manager)

ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".webp"}
# strict_rules: the type comes from the file itself, never from the browser that uploaded it
FILE_TYPES = {".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
KINDS = {"passport", "contract", "receipt", "other"}
_CONTROL = re.compile(r"[\x00-\x1f\x7f\"\\/]")


def _upload_dir() -> Path:
    base = Path(settings.UPLOAD_DIR).resolve()
    base.mkdir(parents=True, exist_ok=True)
    return base


def _sniff(data: bytes) -> str | None:
    if data.startswith(b"%PDF-"):
        return "application/pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def _client_for(db: Session, client_id: int, user: User) -> Client:
    client = db.get(Client, client_id)
    if client is None or not can_access(user, client):
        raise HTTPException(status_code=404, detail="Not found")
    return client


def _clean_filename(name: str) -> str:
    base = _CONTROL.sub("_", Path(name or "file").name).strip(". ") or "file"
    return base[:150]


@router.get("/api/customers/{client_id}/documents", response_model=list[DocumentOut])
def list_documents(client_id: int, db: Session = Depends(get_db), user: User = Depends(ANY_ROLE)):
    _client_for(db, client_id, user)
    rows = db.query(Document).filter(Document.client_id == client_id).order_by(Document.id.desc()).all()
    return [DocumentOut.model_validate(r) for r in rows]


@router.post("/api/customers/{client_id}/documents", response_model=DocumentOut, status_code=status.HTTP_201_CREATED)
async def upload_document(
    client_id: int,
    request: Request,
    file: UploadFile = File(...),
    kind: str = Form(default="other"),
    db: Session = Depends(get_db),
    user: User = Depends(WRITE_ROLE),
):
    _client_for(db, client_id, user)
    filename = _clean_filename(file.filename or "")
    if Path(filename).suffix.lower() not in ALLOWED_EXTENSIONS:
        emit("documents.upload_refused", "warning", f"extension not allowed: {filename[:80]}", request)
        raise HTTPException(status_code=415, detail="Only PDF, PNG, JPEG and WebP files are accepted")
    data = await file.read(settings.MAX_UPLOAD_BYTES + 1)
    if len(data) > settings.MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File is too large")
    if not data:
        raise HTTPException(status_code=422, detail="File is empty")
    content_type = (file.content_type or "application/octet-stream")[:127]
    if settings.strict_rules:
        content_type = FILE_TYPES[Path(filename).suffix.lower()]
        if _sniff(data) != content_type:
            emit("documents.upload_refused", "warning", f"content does not match the extension: {filename[:80]}", request)
            raise HTTPException(status_code=415, detail="The file content does not match its extension")
    stored = secrets.token_hex(16)
    (_upload_dir() / stored).write_bytes(data)
    doc = Document(
        client_id=client_id,
        filename=filename,
        content_type=content_type,
        size=len(data),
        stored_name=stored,
        kind=kind if kind in KINDS else "other",
        uploaded_by=user.id,
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    audit.record(db, user, "document.uploaded", f"client={client_id} doc={doc.id} name={filename} size={doc.size}")
    return DocumentOut.model_validate(doc)


@router.get("/api/documents/{doc_id}/file")
def download_document(doc_id: int, db: Session = Depends(get_db), user: User = Depends(ANY_ROLE)):
    doc = db.get(Document, doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Not found")
    _client_for(db, doc.client_id, user)
    path = _upload_dir() / doc.stored_name
    if not path.is_file():
        raise HTTPException(status_code=404, detail="File is missing")
    return Response(
        content=path.read_bytes(),
        media_type=FILE_TYPES.get(Path(doc.filename).suffix.lower(), "application/octet-stream") if settings.strict_rules else doc.content_type,
        headers={"Content-Disposition": f"inline; filename*=UTF-8''{quote(doc.filename)}", "Cache-Control": "private, max-age=300"},
    )


@router.delete("/api/documents/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(doc_id: int, db: Session = Depends(get_db), user: User = Depends(WRITE_ROLE)):
    doc = db.get(Document, doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Not found")
    _client_for(db, doc.client_id, user)
    (_upload_dir() / doc.stored_name).unlink(missing_ok=True)
    db.delete(doc)
    db.commit()
    audit.record(db, user, "document.deleted", f"doc={doc_id}")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
