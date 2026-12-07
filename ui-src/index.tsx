// The app's UI entry, built to ../ui/index.js (`npm run build:ui`). The dashboard
// imports it and mounts its pages under /app/<name>/ and its panels on Home.
import { defineMdkApp, MDK_APP_PANEL_SLOT } from "@tetherto/mdk-react-adapter";
import { ContainerWidgetsNavIcon } from "@tetherto/mdk-react-devkit";
import type { ComponentType } from "react";

import { APP_PATHS } from "./app-routes";
import { ContainerDetailPage } from "./features/container-detail/container-detail-page";
import { DashboardPage } from "./features/dashboard/dashboard-page";
import { ExplorerPage } from "./features/explorer/explorer-page";
import { SiteEfficiencyPage } from "./features/site-efficiency/site-efficiency-page";
import { SiteOverviewPage } from "./features/site-overview/site-overview-page";
import { SiteHeaderStats } from "./features/site-summary/site-header-stats";
import { SiteSummaryHomePanel } from "./features/site-summary/site-summary-home-panel";
import "./styles.css";

/**
 * The app module, plus the two fields MDK 0.15 shells read and 0.14 has no
 * types for. Declared rather than cast: a shell that does not know them
 * ignores them, so shipping them early costs nothing and saves a second pass
 * over this file when the toolchain moves to 0.15.
 */
type AppUiModule = Parameters<typeof defineMdkApp>[0] & {
  /** The sidebar row that stands for the app. */
  icon?: ComponentType;
  /** The middle of the dashboard header. */
  header?: ComponentType;
};

const app: AppUiModule = {
  // Must equal `id` in mdk-app.yaml: the dashboard refuses a mismatch.
  id: "io.tether.opcentrelite",
  displayName: "Operation Center Lite",
  routes: [
    { path: APP_PATHS.DASHBOARD, label: "Dashboard", component: DashboardPage },
    { path: APP_PATHS.SITE_OVERVIEW, label: "Site Overview", component: SiteOverviewPage },
    { path: APP_PATHS.SITE_EFFICIENCY, label: "Site Efficiency", component: SiteEfficiencyPage },
    { path: APP_PATHS.EXPLORER, label: "Explorer", component: ExplorerPage },
    { path: APP_PATHS.CONTAINER_DETAIL, hidden: true, component: ContainerDetailPage },
  ],
  // The sidebar row that stands for this app. Without one a dashboard has only
  // its own generic fallback to draw.
  icon: ContainerWidgetsNavIcon,
  // The site totals belong in the dashboard header, beside the shell's own
  // brand and actions — not repeated at the top of every page.
  header: SiteHeaderStats,
  panels: [
    {
      id: "site-summary",
      slot: MDK_APP_PANEL_SLOT.HOME,
      title: "Operation Center Lite",
      component: SiteSummaryHomePanel,
    },
  ],
};

export default defineMdkApp(app);
