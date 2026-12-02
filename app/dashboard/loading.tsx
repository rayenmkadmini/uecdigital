import { BrandLoader, Skeleton } from "@/components/ui/brand-loader";

/** Shown inside the app shell while a dashboard page loads its data. */
export default function DashboardLoading() {
  return (
    <div className="space-y-6 animate-fade-up">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2 flex-1">
          <Skeleton className="h-3 w-40" />
          <Skeleton className="h-7 w-72 max-w-full" />
        </div>
        <BrandLoader size={44} label={null} />
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
      <div className="grid xl:grid-cols-[1fr_380px] gap-6">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
    </div>
  );
}
