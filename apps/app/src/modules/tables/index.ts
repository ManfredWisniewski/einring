import { lazy } from "react";
import type { AppModule } from "../types";
import de from "./i18n/de.json";
import en from "./i18n/en.json";
import fr from "./i18n/fr.json";
import ru from "./i18n/ru.json";

const TablesPage = lazy(() => import("./TablesPage").then((m) => ({ default: m.TablesPage })));
const TablesSettings = lazy(() =>
  import("./TablesSettings").then((m) => ({ default: m.TablesSettings })),
);

export const tablesModule: AppModule = {
  id: "tables",
  hasBackend: true,
  nav: { i18nKey: "modules.tables.nav", group: "data" },
  routes: [{ path: "/tables", Component: TablesPage }],
  settings: TablesSettings,
  i18n: { de, en, fr, ru },
};
