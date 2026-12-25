/** Client documents (routers/documents.py): list and file AMV; multipart upload and delete AM. */
import { del, downloadUrl, get, postForm, type CallOptions } from "./client";
import type { ClientDocument, DocumentKind } from "./types";

/** Extensions the backend accepts (415 otherwise); use as the file input's accept attribute. */
export const DOCUMENT_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp";

export function listDocuments(clientId: number, opts?: CallOptions): Promise<ClientDocument[]> {
  return get<ClientDocument[]>(`/api/customers/${clientId}/documents`, undefined, opts);
}

/** Multipart POST: fields `file` and `kind`; the client sends no Content-Type of its own. */
export function uploadDocument(clientId: number, file: File, kind: DocumentKind = "other"): Promise<ClientDocument> {
  const form = new FormData();
  form.append("file", file);
  form.append("kind", kind);
  return postForm<ClientDocument>(`/api/customers/${clientId}/documents`, form);
}

export function documentFileUrl(docId: number): string {
  return downloadUrl(`/api/documents/${docId}/file`);
}

export function deleteDocument(docId: number): Promise<void> {
  return del<void>(`/api/documents/${docId}`);
}
