/** Confirm signing a draft (AM): after signing the contract is active and payments can be taken. */
import { useState } from "react";
import type { ApiError } from "../../../api/client";
import { signContract } from "../../../api/reports";
import type { ContractDetail } from "../../../api/types";
import { useT } from "../../../app/session";
import type { Lang } from "../../../lib/format";
import { toApiError } from "../../../lib/useResource";
import { Button, Dialog, ErrorNotice } from "../../../ui";
import { friendlyError } from "../messages";
import styles from "./dialogs.module.css";

type Props = { open: boolean; onClose: () => void; contract: ContractDetail; lang: Lang; onSigned: (next: ContractDetail) => void };

export function SignDialog({ open, onClose, contract, lang, onSigned }: Props) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} size="sm" title={t("Подписать договор", "Sign the contract")}
      description={t(
        `Договор ${contract.number} станет активным, по нему можно будет принимать оплату. Вернуть черновик нельзя`,
        `Contract ${contract.number} becomes active and can take payments. It cannot go back to a draft`,
      )}>
      <SignForm contract={contract} lang={lang} onCancel={onClose} onSigned={onSigned} />
    </Dialog>
  );
}

function SignForm({ contract, lang, onCancel, onSigned }: { contract: ContractDetail; lang: Lang; onCancel: () => void; onSigned: (next: ContractDetail) => void }) {
  const t = useT();
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const sign = async () => {
    setError(null);
    setBusy(true);
    try {
      onSigned(await signContract(contract.id));
    } catch (err) {
      setError(friendlyError("sign", toApiError(err), lang));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={styles.form}>
      {error && <ErrorNotice error={error} title={t("Договор не подписан", "The contract was not signed")} />}
      <div className={styles.actions}>
        <Button variant="quiet" onClick={onCancel}>{t("Отмена", "Cancel")}</Button>
        <Button variant="primary" busy={busy} onClick={sign}>{t("Подписать", "Sign")}</Button>
      </div>
    </div>
  );
}
