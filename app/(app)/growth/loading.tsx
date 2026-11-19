import { CardSkeleton, LoadingStatus } from "@/components/Skeletons";

export default function Loading() {
  return (
    <LoadingStatus>
      <CardSkeleton icon="plus" rows={1} wide />
      <CardSkeleton icon="ruler" rows={3} wide />
      <CardSkeleton icon="diary" rows={4} wide />
    </LoadingStatus>
  );
}
