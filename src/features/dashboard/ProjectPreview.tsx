"use client";

import { useState } from "react";
import Image from "next/image";
import { Film } from "lucide-react";

interface ProjectPreviewProps {
  clipId?: string;
}

export function ProjectPreview({ clipId }: ProjectPreviewProps) {
  const [hasFailed, setHasFailed] = useState(false);

  return (
    <div className="relative flex aspect-video items-center justify-center overflow-hidden bg-muted/30">
      <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
        <Film className="h-5 w-5 opacity-80" />
      </div>

      {clipId && !hasFailed && (
        // Unoptimized: the image optimizer can't send the session cookie this route needs.
        // Positioned above centre so a vertical talking-head frame keeps the face in view.
        <Image
          src={`/api/clips/${clipId}/thumbnail`}
          alt=""
          fill
          unoptimized
          className="object-cover object-[50%_28%]"
          onError={() => setHasFailed(true)}
        />
      )}
    </div>
  );
}
