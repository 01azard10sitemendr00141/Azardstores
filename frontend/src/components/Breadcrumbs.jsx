import { usePublishCrumbs } from "../context/BreadcrumbContext";

// Pages keep describing their trail here as before: crumbs = [{ label, to }],
// last item is the current page. It no longer draws anything in the page; the
// sticky app header shows the trail (see AppShell).
export default function Breadcrumbs({ crumbs }) {
  usePublishCrumbs(crumbs);
  return null;
}
