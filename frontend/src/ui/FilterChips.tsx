/**
 * A row of toggle buttons for one list filter (aria-pressed on the chosen one), plus optional extra
 * toggles in the same group. Used by the contracts and payments lists.
 */
import styles from "./FilterChips.module.css";

export type Chip = { id: string; label: string; pressed: boolean; onToggle: () => void };

export function FilterChips({ label, chips }: { label: string; chips: readonly Chip[] }) {
  return (
    <div role="group" aria-label={label} className={styles.group}>
      {chips.map((chip) => (
        <button key={chip.id} type="button" className={styles.chip} aria-pressed={chip.pressed} onClick={chip.onToggle}>
          {chip.label}
        </button>
      ))}
    </div>
  );
}
