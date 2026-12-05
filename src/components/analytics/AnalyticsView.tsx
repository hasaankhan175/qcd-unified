"use client";

import dynamic from "next/dynamic";
import type { AnalyticsData, EmployeeRow } from "@/components/analytics/AnalyticsCharts";

// recharts is big — load it only on this page, after the shell has rendered
const Charts = dynamic(() => import("@/components/analytics/AnalyticsCharts").then((m) => m.AnalyticsCharts), {
  ssr: false, loading: () => <div className="h-64 animate-pulse rounded-md bg-surface-2" />,
});
export const AnalyticsView = (p: { data: AnalyticsData; employees: EmployeeRow[] }) => <Charts {...p} />;
