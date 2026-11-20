"use client";
import { useRef, useState } from "react";
import { useUploadTracker, type UploadHandle } from "./pending";
import { createUploadSession } from "@/lib/quick-log-form";
import { removePhotos, uploadPhoto } from "@/lib/upload-photo";

/**
 * Photos held in memory and uploaded only on Save (see createUploadSession), with the overlay showing
 * "Uploading 3 of 8..." while the files go up. A retry counts only the files still to upload.
 */
export function usePhotoSession(babyId: string) {
  const beginUpload = useUploadTracker();
  const handle = useRef<UploadHandle | null>(null);
  const [session] = useState(() => createUploadSession(async (file) => {
    try { return await uploadPhoto(babyId, file); } finally { handle.current?.step(); }
  }, removePhotos));

  async function uploadAll(files: readonly File[]): Promise<string[]> {
    const total = session.pending(files);
    if (total === 0) return session.uploadAll(files);
    const tracker = beginUpload(total);
    handle.current = tracker;
    try {
      return await session.uploadAll(files);
    } finally {
      tracker.end();
      handle.current = null;
    }
  }

  return { session, uploadAll };
}
