import { useTranslation } from "react-i18next";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { useModulePrefs, useSaveModulePrefs } from "~/api/hooks";

/**
 * Per-user "display in main menu" toggle — the same D47 state the Modules
 * dialog edits, scoped to a single module. Mounts at the top of module
 * settings pages.
 */
export function ModuleMenuToggle({ moduleId }: { moduleId: string }) {
  const { t } = useTranslation();
  const prefs = useModulePrefs();
  const save = useSaveModulePrefs();
  const disabled = new Set(prefs.data?.disabled ?? []);
  const id = `menu-toggle-${moduleId}`;
  return (
    <div className="row">
      <Checkbox
        id={id}
        checked={!disabled.has(moduleId)}
        onCheckedChange={(checked) => {
          const next = new Set(disabled);
          if (checked === true) next.delete(moduleId);
          else next.add(moduleId);
          save.mutate([...next]);
        }}
        disabled={save.isPending || prefs.isPending}
      />
      <Label htmlFor={id}>{t("nav.showInMenu")}</Label>
    </div>
  );
}
