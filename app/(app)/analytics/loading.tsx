import { CardSkeleton, LoadingStatus } from "@/components/Skeletons";

export default function Loading() {
  return (
    <LoadingStatus>
      <CardSkeleton icon="chart" rows={1} wide />
      <CardSkeleton icon="diaper" rows={3} />
      <CardSkeleton icon="milk" rows={3} />
    </LoadingStatus>
  );
}
