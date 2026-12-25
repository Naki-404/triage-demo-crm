import type { ReactNode } from "react";
import { NotFound } from "./NotFound";
import { routeAllowed, type AppRoute } from "./routes";
import { useSession } from "./session";

/** Renders the page only for allowed roles (and stand_ui for stand routes); otherwise NotFound, never a redirect. */
export function RequireRole({ route, children }: { route: Pick<AppRoute, "roles" | "standOnly">; children: ReactNode }) {
  const { user, standUi } = useSession();
  if (!routeAllowed(route, user?.role, standUi)) return <NotFound />;
  return <>{children}</>;
}
