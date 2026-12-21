/** Shows the public contract link the server signed (POST /contracts/{id}/share, AM), with a copy button. */
import { useState } from "react";
import { useT } from "../../../app/session";
import { Button, Dialog, Field, Input } from "../../../ui";
import styles from "./dialogs.module.css";

export function ShareDialog({ url, onClose }: { url: string | null; onClose: () => void }) {
  const t = useT();
  return (
    <Dialog open={url !== null} onClose={onClose} title={t("Ссылка для клиента", "Link for the client")}
      description={t("Клиент увидит договор, курсы и график платежей без входа в CRM", "The client sees the contract, courses and schedule without signing in")}>
      {url && <ShareBody url={url} onClose={onClose} />}
    </Dialog>
  );
}

function ShareBody({ url, onClose }: { url: string; onClose: () => void }) {
  const t = useT();
  const [copied, setCopied] = useState<"idle" | "ok" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("ok");
    } catch {
      setCopied("failed");
    }
  };
  return (
    <div className={styles.form}>
      <div className={styles.link}>
        <Field label={t("Ссылка", "Link")}>
          {(p) => <Input {...p} className={styles.urlInput} readOnly value={url} onFocus={(e) => e.currentTarget.select()} />}
        </Field>
        <Button onClick={copy}>{t("Копировать", "Copy")}</Button>
      </div>
      <p role="status" className="q-muted">
        {copied === "ok" ? t("Ссылка скопирована", "Link copied") : copied === "failed" ? t("Не удалось скопировать: выделите ссылку и скопируйте вручную", "Could not copy: select the link and copy it by hand") : ""}
      </p>
      <div className={styles.actions}>
        <Button variant="quiet" onClick={onClose}>{t("Готово", "Done")}</Button>
      </div>
    </div>
  );
}
