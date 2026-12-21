import { useRef, useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { DOCUMENT_ACCEPT, deleteDocument, documentFileUrl, uploadDocument } from "../../../api/documents";
import { DOCUMENT_KINDS, type ClientDocument, type DocumentKind } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { dateTime } from "../../../lib/format";
import { toApiError, type ResourceHandle } from "../../../lib/useResource";
import { Button, ConfirmDialog, DataState, DataTable, ErrorNotice, Field, IconDownload, Input, Select, useToast, type Column } from "../../../ui";
import styles from "../clients.module.css";
import { DOCUMENT_KIND, fileSize, labelOf } from "../labels";

type Props = {
  clientId: number;
  documents: ResourceHandle<ClientDocument[]>;
  authorName: (userId: number) => string | null;
};

/** List and download (AMV); multipart upload and delete (documents.write). */
export function DocumentsPanel({ clientId, documents, authorName }: Props) {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const [doomed, setDoomed] = useState<ClientDocument | null>(null);

  const columns: Column<ClientDocument>[] = [
    {
      id: "file",
      header: t("Файл", "File"),
      cell: (d) => (
        <a href={documentFileUrl(d.id)} download={d.filename} className={styles.rowLink}>
          {d.filename}
        </a>
      ),
    },
    { id: "kind", header: t("Вид", "Kind"), cell: (d) => labelOf(DOCUMENT_KIND, d.kind, lang) },
    { id: "size", header: t("Размер", "Size"), align: "end", cell: (d) => fileSize(d.size, lang) },
    {
      id: "uploaded",
      header: t("Загружен", "Uploaded"),
      cell: (d) => (
        <span className={styles.nowrap}>
          {dateTime(d.created_at, lang)}
          {authorName(d.uploaded_by) && <span className={styles.muted}> · {authorName(d.uploaded_by)}</span>}
        </span>
      ),
    },
    {
      id: "actions",
      header: <span className="q-sr-only">{t("Действия", "Actions")}</span>,
      align: "end",
      cell: (d) => (
        <div className={styles.rowActions}>
          <a href={documentFileUrl(d.id)} download={d.filename} className={styles.rowLink} aria-label={t(`Скачать ${d.filename}`, `Download ${d.filename}`)}>
            <IconDownload />
          </a>
          {can("documents.write") && (
            <Button size="sm" variant="quiet" onClick={() => setDoomed(d)} aria-label={t(`Удалить ${d.filename}`, `Delete ${d.filename}`)}>
              {t("Удалить", "Delete")}
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className={styles.stack}>
      {can("documents.write") && (
        <UploadForm
          clientId={clientId}
          onUploaded={(doc) => {
            toast({ tone: "ok", text: t(`Файл «${doc.filename}» загружен`, `“${doc.filename}” uploaded`) });
            documents.reload();
          }}
        />
      )}
      <DataState resource={documents} isEmpty={(list) => list.length === 0} empty={t("Документов нет", "No documents")}>
        {(list) => <DataTable caption={t("Документы клиента", "Client documents")} captionHidden columns={columns} rows={list} rowKey={(d) => d.id} />}
      </DataState>
      {can("documents.write") && (
        <ConfirmDialog
          open={doomed !== null}
          title={t("Удалить документ", "Delete document")}
          description={
            doomed && t(`Файл «${doomed.filename}» будет удалён без возможности восстановления.`, `“${doomed.filename}” will be deleted for good.`)
          }
          confirmLabel={t("Удалить", "Delete")}
          errorTitle={t("Файл не удалён", "The file was not deleted")}
          onClose={() => setDoomed(null)}
          onConfirm={() => (doomed ? deleteDocument(doomed.id) : Promise.resolve())}
          onDone={() => {
            if (doomed) toast({ tone: "ok", text: t(`Файл «${doomed.filename}» удалён`, `“${doomed.filename}” deleted`) });
            setDoomed(null);
            documents.reload();
          }}
        />
      )}
    </div>
  );
}

function UploadForm({ clientId, onUploaded }: { clientId: number; onUploaded: (doc: ClientDocument) => void }) {
  const t = useT();
  const { lang } = useSession();
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<DocumentKind>("other");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [submitted, setSubmitted] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!file) {
      fileRef.current?.focus();
      return;
    }
    setPending(true);
    setError(null);
    try {
      const doc = await uploadDocument(clientId, file, kind);
      setFile(null);
      setSubmitted(false);
      if (fileRef.current) fileRef.current.value = "";
      onUploaded(doc);
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className={styles.form}>
      <div className={styles.upload}>
        <Field
          label={t("Файл", "File")}
          hint={file ? fileSize(file.size, lang) : t("PDF, PNG, JPEG или WebP", "PDF, PNG, JPEG or WebP")}
          error={submitted && !file ? t("Выберите файл", "Choose a file") : undefined}
        >
          {(p) => (
            <Input
              {...p}
              ref={fileRef}
              type="file"
              accept={DOCUMENT_ACCEPT}
              className={styles.fileInput}
              disabled={pending}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          )}
        </Field>
        <Field label={t("Вид документа", "Document kind")}>
          {(p) => (
            <Select
              {...p}
              value={kind}
              disabled={pending}
              onChange={(e) => {
                const next = DOCUMENT_KINDS.find((k) => k === e.target.value);
                if (next) setKind(next);
              }}
            >
              {DOCUMENT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {labelOf(DOCUMENT_KIND, k, lang)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" variant="primary" busy={pending}>
          {t("Загрузить", "Upload")}
        </Button>
      </div>
      {error && <ErrorNotice error={error} title={t("Файл не загружен", "The file was not uploaded")} />}
    </form>
  );
}
