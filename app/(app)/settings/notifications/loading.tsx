import { CardSkeleton, LoadingStatus } from "@/components/Skeletons";

export default function Loading() {
  return (
    <LoadingStatus>
      <div className="space-y-3.5 md:col-span-2">
        <CardSkeleton icon="bell" rows={1} />
        <CardSkeleton icon="check" rows={4} />
      </div>
    </LoadingStatus>
  );
}
