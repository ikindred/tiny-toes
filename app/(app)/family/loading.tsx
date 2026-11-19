import { CardSkeleton, LoadingStatus } from "@/components/Skeletons";

export default function Loading() {
  return (
    <LoadingStatus>
      <CardSkeleton icon="family" rows={2} />
      <CardSkeleton icon="plus" rows={2} />
      <CardSkeleton icon="heart" rows={1} />
    </LoadingStatus>
  );
}
