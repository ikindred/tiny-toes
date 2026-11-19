import { CardSkeleton, LoadingStatus } from "@/components/Skeletons";

export default function Loading() {
  return (
    <LoadingStatus>
      <CardSkeleton icon="quick" rows={3} wide />
      <CardSkeleton icon="milk" rows={1} wide />
      <CardSkeleton icon="quick" rows={3} wide />
    </LoadingStatus>
  );
}
