/**
 * The keyboard way to move a lead between stages: a native <select> to pick the stage and a "Move"
 * button to save it. The save is a separate step on purpose: arrow keys on a closed <select> fire
 * `change` in Chrome and Firefox on Windows, and each of those would otherwise be a PATCH.
 * Viewers and converted leads (which stay "won") get the stage as text instead.
 */
import { useState } from "react";
import { updateLead } from "../../../api/leads";
import type { Lead, LeadStage } from "../../../api/types";
import { useSession, useT } from "../../../app/session";
import { toApiError } from "../../../lib/useResource";
import { Button, Select, StatusPill, useToast } from "../../../ui";
import { allowedStages, isLeadStage, stageLabel, stageTone } from "../leadModel";
import styles from "../leads.module.css";

export type StageControlProps = {
  lead: Lead;
  onChanged: (lead: Lead) => void;
  /** On board cards the label is visually hidden and names the lead. */
  compact?: boolean;
};

export function StageControl({ lead, onChanged, compact }: StageControlProps) {
  const { lang, can } = useSession();
  const t = useT();
  const toast = useToast();
  const [picked, setPicked] = useState<LeadStage>(lead.stage);
  const [busy, setBusy] = useState(false);

  // a fresh lead from the server resets the pick (adjusting state during render, no effect)
  const [seenStage, setSeenStage] = useState(lead.stage);
  if (seenStage !== lead.stage) {
    setSeenStage(lead.stage);
    setPicked(lead.stage);
  }

  const stages = allowedStages(lead);
  if (!can("leads.write") || stages.length < 2) {
    return <StatusPill tone={stageTone(lead.stage)}>{stageLabel(lead.stage, lang)}</StatusPill>;
  }

  const save = async () => {
    if (picked === lead.stage || busy) return;
    setBusy(true);
    try {
      const saved = await updateLead(lead.id, { stage: picked });
      toast({ tone: "ok", text: t(`«${saved.name}»: ${stageLabel(saved.stage, lang)}`, `“${saved.name}”: ${stageLabel(saved.stage, lang)}`) });
      setBusy(false);
      onChanged(saved);
    } catch (err) {
      const e = toApiError(err);
      setBusy(false);
      setPicked(lead.stage);
      toast({ tone: "error", text: `${t("Стадия не изменена", "Stage not changed")}: ${e.detail}`, requestId: e.requestId });
    }
  };

  const id = `lead-stage-${lead.id}`;
  const dirty = picked !== lead.stage;
  return (
    <div className={compact ? `${styles.stageControl} ${styles.stageCompact}` : styles.stageControl}>
      <label htmlFor={id} className={compact ? "q-sr-only" : styles.stageLabel}>
        {compact ? t(`Стадия: ${lead.name}`, `Stage: ${lead.name}`) : t("Стадия", "Stage")}
      </label>
      <div className={styles.stageRow}>
        <Select
          id={id}
          value={picked}
          onChange={(e) => {
            const value = e.target.value;
            if (isLeadStage(value)) setPicked(value);
          }}
        >
          {stages.map((s) => (
            <option key={s} value={s}>
              {stageLabel(s, lang)}
            </option>
          ))}
        </Select>
        {dirty && (
          <Button size="sm" variant="primary" busy={busy} onClick={() => void save()}
            aria-label={t(`Перевести «${lead.name}» в стадию «${stageLabel(picked, lang)}»`, `Move “${lead.name}” to “${stageLabel(picked, lang)}”`)}>
            {t("Перевести", "Move")}
          </Button>
        )}
      </div>
    </div>
  );
}
