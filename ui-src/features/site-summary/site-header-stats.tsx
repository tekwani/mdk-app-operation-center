import { SiteStatsStrip } from "./site-stats-strip";
import { useSiteSummary } from "./use-site-summary";

/**
 * The site totals, for the dashboard header's middle slot.
 *
 * The shell renders this inside the app's own `MdkAppProvider` and an error
 * boundary, so it reads the app's routes like any page and cannot take the
 * header down with it. It takes no props: the shell knows nothing about this
 * app's data, so the component fetches its own.
 */
export const SiteHeaderStats = () => <SiteStatsStrip view={useSiteSummary()} />;
