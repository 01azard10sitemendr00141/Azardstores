import { createContext, useContext, useEffect, useMemo, useState } from "react";

// Pages describe where they sit (Mall > Floor > Shop > Product) and the app
// header shows that trail, so it stays put while the page scrolls.
const BreadcrumbContext = createContext({ crumbs: [], setCrumbs: () => {} });

export function BreadcrumbProvider({ children }) {
  const [crumbs, setCrumbs] = useState([]);
  const value = useMemo(() => ({ crumbs, setCrumbs }), [crumbs]);
  return <BreadcrumbContext.Provider value={value}>{children}</BreadcrumbContext.Provider>;
}

export function useCurrentCrumbs() {
  return useContext(BreadcrumbContext).crumbs;
}

// crumbs: [{ label, to }] - the last one is the current page and has no link.
export function usePublishCrumbs(crumbs) {
  const { setCrumbs } = useContext(BreadcrumbContext);
  const key = JSON.stringify(crumbs);
  useEffect(() => {
    setCrumbs(JSON.parse(key));
    return () => setCrumbs([]);
  }, [key, setCrumbs]);
}
