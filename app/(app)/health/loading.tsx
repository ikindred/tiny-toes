import { CardSkeleton, LoadingStatus } from "@/components/Skeletons";

export default function Loading() {
  return (
    <LoadingStatus>
      <CardSkeleton icon="plus" rows={1} wide />
      <CardSkeleton icon="pill" rows={2} />
      <CardSkeleton icon="pill" rows={2} />
      <CardSkeleton icon="diary" rows={2} />
    </LoadingStatus>
  );
}
