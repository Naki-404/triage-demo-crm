/** Role names for the sidebar, the users screen and the profile; one table for the whole SPA. */
import type { Role } from "../api/types";
import { rowOf, type Bilingual } from "../lib/labels";

export const ROLE_LABEL: Readonly<Record<Role, Bilingual>> = {
  admin: { ru: "Администратор", en: "Administrator" },
  manager: { ru: "Менеджер", en: "Manager" },
  viewer: { ru: "Наблюдатель", en: "Viewer" },
};

/** The role's name; an unknown role from the server is shown as is. */
export function roleLabel(role: string): Bilingual {
  return rowOf(ROLE_LABEL, role) ?? { ru: role, en: role };
}
