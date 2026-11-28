import { ModuleMenuToggle } from "~/components/ModuleMenuToggle";

/**
 * Tables settings surface (D59). The application id is deployment-level
 * (`MODULE_TABLES_APPLICATION_ID`) and credentials are the shared Nextcloud
 * one — nothing per-user to configure; carries the menu-visibility toggle.
 */
export function TablesSettings() {
  return (
    <div className="stack">
      <ModuleMenuToggle moduleId="tables" />
    </div>
  );
}
