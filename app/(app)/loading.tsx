import { CardSkeleton, LoadingStatus } from "@/components/Skeletons";

// Today's shape; the other main routes below override this with their own.
export default function Loading() {
  return (
    <LoadingStatus>
      <CardSkeleton icon="heart" rows={3} wide />
      <CardSkeleton icon="milk" rows={1} wide />
      <CardSkeleton icon="pill" rows={2} />
      <CardSkeleton icon="cal" rows={2} />
      <CardSkeleton icon="ruler" rows={1} />
      <CardSkeleton icon="diary" rows={3} />
    </LoadingStatus>
  );
}
