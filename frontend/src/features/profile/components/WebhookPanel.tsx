/**
 * Profile webhook (admin and manager): the URL is saved with PATCH /api/auth/me (webhook_url only,
 * through updateProfile) and pinged with POST /api/auth/me/webhook/test. The URL rules are the
 * server's; the SPA does not filter it.
 */
import { useState, type FormEvent } from "react";
import type { ApiError } from "../../../api/client";
import { testWebhook, updateProfile } from "../../../api/auth";
import type { WebhookTestOut } from "../../../api/types";
import { useSession, useT, useUser } from "../../../app/session";
import { toApiError } from "../../../lib/useResource";
import { Button, ErrorNotice, Field, Input, useToast } from "../../../ui";
import { webhookChange } from "../profileForm";
import styles from "../profile.module.css";

export function WebhookPanel() {
  const user = useUser();
  const { setUser } = useSession();
  const t = useT();
  const toast = useToast();
  const [url, setUrl] = useState(user.webhook_url ?? "");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);
  const [result, setResult] = useState<WebhookTestOut | null>(null);

  const change = webhookChange(user, url);
  const saved = Boolean(user.webhook_url);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!change) return;
    setSaving(true);
    setFailure(null);
    try {
      const next = await updateProfile(change);
      setUser(next);
      setUrl(next.webhook_url ?? "");
      setResult(null);
      toast({ tone: "ok", text: next.webhook_url ? t("Вебхук сохранён", "Webhook saved") : t("Вебхук удалён", "Webhook removed") });
    } catch (err) {
      setFailure(toApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const ping = async () => {
    setTesting(true);
    setFailure(null);
    setResult(null);
    try {
      setResult(await testWebhook());
    } catch (err) {
      setFailure(toApiError(err));
    } finally {
      setTesting(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={(e) => void save(e)} noValidate>
      <Field label={t("Адрес вебхука", "Webhook URL")}
        hint={t("CRM отправит сюда тестовый GET-запрос. Пустое поле удаляет вебхук", "The CRM sends a test GET request here. Leave empty to remove the webhook")}>
        {(p) => (
          <Input {...p} type="url" inputMode="url" maxLength={512} spellCheck={false} className="q-num" value={url}
            onChange={(e) => setUrl(e.target.value)} placeholder="https://hooks.example.kz/crm" />
        )}
      </Field>
      {failure && <ErrorNotice error={failure} title={t("Вебхук: ошибка", "Webhook: error")} />}
      <div role="status">
        {result && (
          <div className={styles.result}>
            <p className={styles.resultHead}>
              {t("Ответ вебхука", "Webhook answered")}: <span className="q-num">HTTP {result.status_code}</span>
            </p>
            {result.preview && <pre className={styles.preview}>{result.preview}</pre>}
          </div>
        )}
      </div>
      <div className={styles.actions}>
        <Button type="submit" variant="primary" busy={saving} disabled={!change}>
          {t("Сохранить адрес", "Save URL")}
        </Button>
        <Button busy={testing} disabled={!saved || change !== null} onClick={() => void ping()}>
          {t("Проверить", "Test")}
        </Button>
        {saved && change !== null && <span className={styles.aside}>{t("Сохраните адрес перед проверкой", "Save the URL before testing")}</span>}
        {!saved && change === null && <span className={styles.aside}>{t("Вебхук не задан", "No webhook set")}</span>}
      </div>
    </form>
  );
}
