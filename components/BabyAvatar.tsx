"use client";
import { useState } from "react";
import { Avatar, Icon } from "./icons";
import AvatarSheet from "./AvatarSheet";

/** Header avatar: the baby's photo (or the drawn face as fallback) as a button that opens the photo sheet. */
export default function BabyAvatar({ babyId, babyName, avatarUrl, hasPhoto }: {
  babyId: string; babyName: string; avatarUrl: string | null; hasPhoto: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  // An expired or broken signed URL falls back to the drawn face.
  const showPhoto = avatarUrl !== null && failedUrl !== avatarUrl;

  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} aria-label={`Change photo of ${babyName}`}
        className="relative size-14 flex-none rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry">
        {showPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt={`Photo of ${babyName}`} onError={() => setFailedUrl(avatarUrl)}
            className="size-14 rounded-full border-[3px] border-white bg-blush object-cover" />
        ) : <Avatar />}
        <span aria-hidden="true"
          className="absolute -bottom-0.5 -right-0.5 flex size-6 items-center justify-center rounded-full border-2 border-edge bg-white text-berry-ink">
          <Icon name="edit" size={12} />
        </span>
      </button>
      {isOpen && (
        <AvatarSheet babyId={babyId} babyName={babyName} currentUrl={showPhoto ? avatarUrl : null} hasPhoto={hasPhoto}
          onClose={() => setIsOpen(false)} />
      )}
    </>
  );
}
