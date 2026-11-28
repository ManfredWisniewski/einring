import { ModuleMenuToggle } from "~/components/ModuleMenuToggle";

/**
 * Talk settings surface (D59). Talk rides on the shared Nextcloud credential
 * and the room allowlist is deployment-level (`MODULE_TALK_ROOMS`, D67) —
 * nothing per-user to configure; carries the menu-visibility toggle.
 */
export function TalkSettings() {
  return (
    <div className="stack">
      <ModuleMenuToggle moduleId="talk" />
    </div>
  );
}
