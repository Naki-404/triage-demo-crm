/**
 * Stage board: one column per funnel stage. There is no drag and drop; each card carries a
 * StageControl (select + Move button), so the board works the same with a keyboard or a screen reader.
 * After a move the card lands in its new column and focus follows it there.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { LEAD_STAGES, type Lead, type LeadStage } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { num, phone } from "../../../lib/format";
import { groupByStage, stageLabel } from "../leadModel";
import styles from "../leads.module.css";
import { StageControl } from "./StageControl";

export type LeadBoardProps = {
  leads: readonly Lead[];
  names: ReadonlyMap<number, string>;
  /** Called after a stage change was saved; the page reloads the list and the funnel. */
  onChanged: () => void;
};

export function LeadBoard({ leads, names, onChanged }: LeadBoardProps) {
  const { lang } = useSession();
  const t = useT();
  const columns = groupByStage(leads);
  const [follow, setFollow] = useState<{ id: number; stage: LeadStage } | null>(null);

  useEffect(() => {
    if (!follow) return;
    // wait for the reloaded list in which the lead already sits in its new column
    if (!leads.some((l) => l.id === follow.id && l.stage === follow.stage)) return;
    const el = document.getElementById(`lead-stage-${follow.id}`) ?? document.getElementById(`lead-card-${follow.id}`);
    el?.focus();
    setFollow(null);
  }, [leads, follow]);

  return (
    <div className={styles.board}>
      {LEAD_STAGES.map((stage) => {
        const items = columns[stage];
        const headingId = `lead-column-${stage}`;
        return (
          <section key={stage} className={styles.column} aria-labelledby={headingId}>
            <h2 id={headingId} className={styles.columnTitle}>
              {stageLabel(stage, lang)}
              <span className={`${styles.columnCount} q-num`}>
                <span className="q-sr-only">: </span>
                {num(items.length)}
              </span>
            </h2>
            {items.length === 0 ? (
              <p className={styles.columnEmpty}>{t("Пусто", "Empty")}</p>
            ) : (
              <ul className={styles.cards}>
                {items.map((lead) => (
                  <li key={lead.id} className={styles.card}>
                    <Link id={`lead-card-${lead.id}`} to={`/leads/${lead.id}`} className={styles.cardName}>
                      {lead.name}
                    </Link>
                    <p className={styles.cardMeta}>
                      <span>{lead.source}</span>
                      {lead.phone && <span className="q-num">{phone(lead.phone)}</span>}
                    </p>
                    <p className={styles.cardMeta}>
                      <span>{names.get(lead.owner_id) ?? `#${lead.owner_id}`}</span>
                      {lead.client_id !== null && (
                        <Link to={`/clients/${lead.client_id}`}>{t("Клиент", "Client")} #{lead.client_id}</Link>
                      )}
                    </p>
                    <StageControl
                      compact
                      lead={lead}
                      onChanged={(saved) => {
                        setFollow({ id: saved.id, stage: saved.stage });
                        onChanged();
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
