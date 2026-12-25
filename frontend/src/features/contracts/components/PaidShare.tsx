/** How much of a contract is paid: a thin ledger bar, the percent and the paid amount in words and figures. */
import type { ContractRow } from "../../../api/types";
import { Money } from "../../../ui";
import { paidShare } from "../money";
import styles from "./PaidShare.module.css";

export function PaidShare({ contract, label }: { contract: Pick<ContractRow, "paid_kzt" | "total_kzt">; label: string }) {
  const share = paidShare(contract);
  return (
    <div className={styles.share}>
      <div className={styles.line}>
        <span className="q-num">{share} %</span>
        <Money value={contract.paid_kzt} className={styles.paid} />
      </div>
      <meter className={styles.meter} min={0} max={100} value={share} aria-label={`${label}: ${share} %`} />
    </div>
  );
}
