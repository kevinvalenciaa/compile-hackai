"use client";

import { useState, useCallback } from "react";
import { useEditorStore } from "@/shared/stores/editorStore";
import { createClient } from "@/database/client";
import { IS_MOCK_MODE, generateMockTranscript } from "@/config/data";
import { ScrollArea } from "@/shared/components/ui/scroll-area";
import { Progress } from "@/shared/components/ui/progress";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/shared/components/ui/context-menu";
import {
  Film,
  Upload,
  Trash2,
  Loader2,
  Clock,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { nanoid } from "nanoid";
import { cn } from "@/shared/lib/utils";
import type { Clip } from "@/shared/types";

// Security: File upload constraints
const MAX_FILE_SIZE_MB = 500; // Maximum file size in MB
const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;
const MAX_FILES_PER_UPLOAD = 10;
const ALLOWED_VIDEO_EXTENSIONS = ["mp4", "webm", "mov", "avi", "mkv", "m4v"];
const ALLOWED_MIME_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-msvideo",
  "video/x-matroska",
  "video/x-m4v",
];

// File extensions that need server-side conversion for browser playback
const NEEDS_CONVERSION = [
  "mov",
  "mkv",
  "avi",
  "wmv",
  "flv",
  "m4v",
  "hevc",
  "h265",
];

// Raw clips usually open with dead air, so the preview frame comes from just past the middle
const THUMBNAIL_POSITION = 0.6;
// Browser recordings can report an infinite duration, which can't be seeked to
const THUMBNAIL_FALLBACK_SECONDS = 1;

/**
 * Check if a file needs conversion for browser playback
 */
function needsConversion(filename: string): boolean {
  const extension = filename.toLowerCase().split(".").pop() || "";
  return NEEDS_CONVERSION.includes(extension);
}

/**
 * Convert a video file to MP4 using server-side FFmpeg
 */
async function convertToMp4(
  file: File,
  onProgress?: (message: string) => void,
): Promise<Blob> {
  onProgress?.("Uploading to server for conversion...");

  // Send raw binary with filename in header (avoids FormData body size limits)
  const response = await fetch("/api/convert", {
    method: "POST",
    headers: {
      "Content-Type": file.type || "video/quicktime",
      "X-File-Name": file.name,
    },
    body: file,
  });

  if (!response.ok) {
    const errorData = await response
      .json()
      .catch(() => ({ error: "Unknown error" }));
    throw new Error(errorData.error || `Conversion failed: ${response.status}`);
  }

  onProgress?.("Conversion complete!");

  const blob = await response.blob();
  return blob;
}

interface MediaBrowserProps {
  projectId: string;
}

interface UploadingFile {
  id: string;
  name: string;
  progress: number;
  status: "uploading" | "transcoding" | "transcribing" | "complete" | "error";
  statusMessage?: string;
}

// Validate file extension
function getFileExtension(filename: string): string {
  const parts = filename.toLowerCase().split(".");
  return parts.length > 1 ? parts[parts.length - 1] : "";
}

// Sanitize filename to prevent path traversal
function sanitizeFilename(filename: string): string {
  // Remove any path components and keep only the filename
  const name = filename.split(/[/\\]/).pop() || "video";
  // Remove any characters that could be problematic
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function getThumbnailTime(durationSeconds: number): number {
  return Number.isFinite(durationSeconds)
    ? durationSeconds * THUMBNAIL_POSITION
    : THUMBNAIL_FALLBACK_SECONDS;
}

/**
 * Generate a thumbnail from a video file using a hidden video element and canvas
 */
async function generateThumbnail(file: File): Promise<string> {
  return new Promise((resolve) => {
    // Create hidden video element
    const video = document.createElement("video");
    video.preload = "metadata";
    video.playsInline = true;
    video.muted = true;

    // Create object URL
    const url = URL.createObjectURL(file);
    video.src = url;

    // Wait for data to load
    video.onloadeddata = () => {
      video.currentTime = getThumbnailTime(video.duration);
    };

    video.onseeked = () => {
      // Create canvas
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;

      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const thumbnailUrl = canvas.toDataURL("image/jpeg", 0.7);
        resolve(thumbnailUrl);
      } else {
        resolve(""); // Fallback
      }

      // Cleanup
      URL.revokeObjectURL(url);
      video.remove();
    };

    video.onerror = () => {
      URL.revokeObjectURL(url);
      resolve("");
    };
  });
}

export function MediaBrowser({ projectId }: MediaBrowserProps) {
  const { clips, addClip, removeClip } = useEditorStore();
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState<UploadingFile[]>([]);

  const handleUpload = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;

      // Security: Limit number of files per upload
      if (files.length > MAX_FILES_PER_UPLOAD) {
        toast.error(`Maximum ${MAX_FILES_PER_UPLOAD} files per upload`);
        return;
      }

      const validFiles = Array.from(files).filter((file) => {
        // Check MIME type
        const isValidMime = ALLOWED_MIME_TYPES.some(
          (mime) => file.type === mime || file.type.startsWith("video/"),
        );
        if (!isValidMime) {
          toast.error(`${file.name} is not a valid video file`);
          return false;
        }

        // Check file extension
        const extension = getFileExtension(file.name);
        const isValidExtension = ALLOWED_VIDEO_EXTENSIONS.includes(extension);
        if (!isValidExtension) {
          toast.error(`${file.name} has an unsupported file extension`);
          return false;
        }

        // Check file size
        if (file.size > MAX_FILE_SIZE_BYTES) {
          toast.error(
            `${file.name} exceeds maximum size of ${MAX_FILE_SIZE_MB}MB`,
          );
          return false;
        }

        // Check for empty files
        if (file.size === 0) {
          toast.error(`${file.name} is empty`);
          return false;
        }

        return true;
      });

      for (const file of validFiles) {
        const uploadId = nanoid();
        setUploadingFiles((prev) => [
          ...prev,
          { id: uploadId, name: file.name, progress: 0, status: "uploading" },
        ]);

        try {
          if (IS_MOCK_MODE) {
            // Mock mode - simulate upload progress
            for (let i = 0; i <= 100; i += 20) {
              await new Promise((resolve) => setTimeout(resolve, 200));
              setUploadingFiles((prev) =>
                prev.map((f) =>
                  f.id === uploadId ? { ...f, progress: i } : f,
                ),
              );
            }

            // Check if file needs conversion for browser playback
            let playableFile: File | Blob = file;

            if (needsConversion(file.name)) {
              // Update status to converting
              setUploadingFiles((prev) =>
                prev.map((f) =>
                  f.id === uploadId
                    ? {
                        ...f,
                        status: "transcoding",
                        progress: 50,
                        statusMessage: "Converting video for playback...",
                      }
                    : f,
                ),
              );

              try {
                playableFile = await convertToMp4(file, (message) => {
                  setUploadingFiles((prev) =>
                    prev.map((f) =>
                      f.id === uploadId ? { ...f, statusMessage: message } : f,
                    ),
                  );
                });
                toast.success(`Converted ${file.name} to MP4`);
              } catch (convertError) {
                console.error(
                  "[MediaBrowser] Conversion failed:",
                  convertError,
                );
                toast.error(`Failed to convert ${file.name}`, {
                  description:
                    convertError instanceof Error
                      ? convertError.message
                      : "Try using an MP4 file instead",
                  duration: 5000,
                });
                // Continue with original file, it might still work on Safari
              }
            }

            // Update status to transcribing
            setUploadingFiles((prev) =>
              prev.map((f) =>
                f.id === uploadId
                  ? {
                      ...f,
                      status: "transcribing",
                      progress: 100,
                      statusMessage: undefined,
                    }
                  : f,
              ),
            );

            // Create a playable Object URL from the (possibly converted) file
            const objectUrl = URL.createObjectURL(playableFile);

            // Get video duration from the file
            const videoDuration = await new Promise<number>((resolve) => {
              const video = document.createElement("video");
              video.preload = "metadata";
              video.onloadedmetadata = () => {
                resolve(Math.round(video.duration * 1000));
                URL.revokeObjectURL(video.src); // Clean up temp URL
              };
              video.onerror = () => resolve(10000); // Fallback to 10s
              video.src = URL.createObjectURL(playableFile);
            });

            // Generate thumbnail
            // Generate thumbnail
            const thumbnailUrl = await generateThumbnail(playableFile as File);

            // Create mock clip with playable Object URL
            const clipId = nanoid();
            const mockClip: Clip = {
              id: clipId,
              project_id: projectId,
              file_path: objectUrl, // Use Object URL so video can actually play
              file_name: file.name,
              file_size: file.size,
              duration_ms: videoDuration,
              width: 1080,
              height: 1920,
              thumbnail_url: thumbnailUrl || null,
              order_index: clips.length,
              transcript_path: null,
              transcription_status: "completed",
              created_at: new Date().toISOString(),
            };

            // Generate mock transcript with proper duration
            const mockTranscript = generateMockTranscript(
              clipId,
              videoDuration,
            );

            // Add clip to store
            addClip(mockClip, mockTranscript);

            // Mark complete
            setUploadingFiles((prev) =>
              prev.map((f) =>
                f.id === uploadId ? { ...f, status: "complete" } : f,
              ),
            );

            toast.success(`${file.name} uploaded successfully`);

            // Remove from uploading list after delay
            setTimeout(() => {
              setUploadingFiles((prev) =>
                prev.filter((f) => f.id !== uploadId),
              );
            }, 2000);
          } else {
            // Real mode - use Supabase
            const supabase = createClient();
            const project = useEditorStore.getState().project;

            if (!project) {
              throw new Error("Project not found");
            }

            // Check if file needs conversion for browser playback
            let playableFile: File | Blob = file;

            if (needsConversion(file.name)) {
              // Update status to converting
              setUploadingFiles((prev) =>
                prev.map((f) =>
                  f.id === uploadId
                    ? {
                        ...f,
                        status: "transcoding",
                        progress: 50,
                        statusMessage: "Converting video for playback...",
                      }
                    : f,
                ),
              );

              try {
                playableFile = await convertToMp4(file, (message) => {
                  setUploadingFiles((prev) =>
                    prev.map((f) =>
                      f.id === uploadId ? { ...f, statusMessage: message } : f,
                    ),
                  );
                });
                toast.success(`Converted ${file.name} to MP4`);
              } catch (convertError) {
                console.error(
                  "[MediaBrowser] Conversion failed:",
                  convertError,
                );
                toast.error(`Failed to convert ${file.name}`, {
                  description:
                    convertError instanceof Error
                      ? convertError.message
                      : "Try using an MP4 file instead",
                  duration: 5000,
                });
                // Continue with original file, it might still work on Safari
              }
            }

            // Reset progress for upload phase
            setUploadingFiles((prev) =>
              prev.map((f) =>
                f.id === uploadId
                  ? {
                      ...f,
                      status: "uploading",
                      progress: 0,
                      statusMessage: undefined,
                    }
                  : f,
              ),
            );

            // Create Object URL from the (possibly transcoded) file for instant playback
            const localObjectUrl = URL.createObjectURL(playableFile);

            // Extract video metadata (duration, dimensions)
            const videoMetadata = await new Promise<{
              duration_ms: number;
              width: number;
              height: number;
            }>((resolve) => {
              const video = document.createElement("video");
              video.preload = "metadata";
              video.onloadedmetadata = () => {
                resolve({
                  duration_ms: Math.round(video.duration * 1000),
                  width: video.videoWidth,
                  height: video.videoHeight,
                });
              };
              video.onerror = () => {
                resolve({ duration_ms: 10000, width: 1080, height: 1920 });
              };
              video.src = localObjectUrl;
            });

            // Security: Generate safe file path with sanitized extension
            // If file was converted, use .mp4 extension
            const wasConverted = playableFile !== file;
            const fileExt = wasConverted ? "mp4" : getFileExtension(file.name);
            const safeFilename = `${nanoid()}.${fileExt}`;
            // RLS requires path to start with user_id
            const filePath = `${project.user_id}/${projectId}/${safeFilename}`;

            // Upload to Supabase Storage (use converted file if available)
            const { error: uploadError } = await supabase.storage
              .from("videos")
              .upload(filePath, playableFile, {
                contentType: wasConverted ? "video/mp4" : file.type,
              });

            if (uploadError) throw uploadError;

            // Update progress to 100% after upload completes
            setUploadingFiles((prev) =>
              prev.map((f) =>
                f.id === uploadId ? { ...f, progress: 100 } : f,
              ),
            );

            // Generate thumbnail client-side for immediate feedback
            // Generate thumbnail client-side for immediate feedback
            const thumbnailUrl = await generateThumbnail(playableFile as File);

            // Create clip record with transcription_status = 'pending'
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const { data: clip, error: clipError } = await (supabase as any)
              .from("clips")
              .insert({
                project_id: projectId,
                file_path: filePath,
                file_name: file.name,
                file_size: file.size,
                duration_ms: videoMetadata.duration_ms,
                width: videoMetadata.width,
                height: videoMetadata.height,
                order_index: clips.length,
                transcription_status: "pending",
                thumbnail_url: thumbnailUrl,
              })
              .select()
              .single();

            if (clipError) throw clipError;

            // Update status to transcribing
            setUploadingFiles((prev) =>
              prev.map((f) =>
                f.id === uploadId
                  ? { ...f, status: "transcribing", progress: 100 }
                  : f,
              ),
            );

            // Add clip to store immediately with local URL for instant playback
            addClip(clip, null, localObjectUrl);

            // Trigger transcription via API
            console.log(
              "[MediaBrowser] Calling transcription API for clip:",
              clip.id,
            );

            const transcribeRes = await fetch("/api/transcribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ clipId: clip.id }),
            });

            console.log(
              "[MediaBrowser] Transcription API response status:",
              transcribeRes.status,
            );

            if (!transcribeRes.ok) {
              let errorData;
              try {
                errorData = await transcribeRes.json();
              } catch (e) {
                const textError = await transcribeRes.text();
                console.error(
                  "[MediaBrowser] Failed to parse error JSON. Response text:",
                  textError,
                );
                errorData = {
                  error: `API returned ${transcribeRes.status}: ${textError || "Unknown error"}`,
                };
              }

              console.error("[MediaBrowser] Transcription failed:", errorData);
              toast.error(
                errorData.error ||
                  `Transcription failed with status ${transcribeRes.status}`,
              );
              // Keep the clip even if transcription fails
            } else {
              const transcriptData = await transcribeRes.json();
              console.log(
                "[MediaBrowser] Transcription successful, word count:",
                transcriptData.transcript?.content?.words?.length,
              );

              // Update clip with transcript
              if (transcriptData?.transcript) {
                const wordCount =
                  transcriptData.transcript.content?.words?.length || 0;

                if (wordCount === 0) {
                  toast.warning("No speech detected in video");
                }

                useEditorStore
                  .getState()
                  .updateClipTranscript(clip.id, transcriptData.transcript);

                toast.success("Transcription complete!");
              }
            }

            // Mark complete
            setUploadingFiles((prev) =>
              prev.map((f) =>
                f.id === uploadId ? { ...f, status: "complete" } : f,
              ),
            );

            toast.success(`${file.name} uploaded successfully`);

            // Remove from uploading list after delay
            setTimeout(() => {
              setUploadingFiles((prev) =>
                prev.filter((f) => f.id !== uploadId),
              );
            }, 2000);
          }
        } catch (error) {
          console.error("Upload error:", error);
          setUploadingFiles((prev) =>
            prev.map((f) =>
              f.id === uploadId ? { ...f, status: "error" } : f,
            ),
          );
          toast.error(`Failed to upload ${file.name}`);
        }
      }
    },
    [projectId, clips.length, addClip],
  );

  const handleDelete = async (clipId: string) => {
    const clip = clips.find((c) => c.clip.id === clipId);
    if (!clip) return;

    if (IS_MOCK_MODE) {
      // Mock mode - just remove from store
      removeClip(clipId);
      toast.success("Clip deleted");
      return;
    }

    // Real mode - use Supabase
    const supabase = createClient();

    // Delete from storage
    await supabase.storage.from("videos").remove([clip.clip.file_path]);

    // Delete from database
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any).from("clips").delete().eq("id", clipId);

    // Remove from store
    removeClip(clipId);
    toast.success("Clip deleted");
  };

  const formatDuration = (ms: number | null) => {
    if (!ms) return "--:--";
    const seconds = Math.floor(ms / 1000);
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, "0")}`;
  };

  return (
    <div className="h-full flex flex-col bg-muted/5 min-h-0">
      <div className="p-4">
        <label
          className={cn(
            "group flex flex-col items-center justify-center w-full h-32 rounded-xl border border-dashed border-border/40 bg-background/50 cursor-pointer",
            "transition-all duration-300 hover:bg-background hover:border-primary/50 hover:shadow-sm",
            isDragOver && "border-primary bg-primary/5 ring-1 ring-primary/20",
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            handleUpload(e.dataTransfer.files);
          }}
        >
          <div className="p-2.5 rounded-full bg-background border border-border/50 shadow-sm mb-3 group-hover:scale-110 group-hover:border-primary/20 transition-all duration-300">
            <Upload className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
          </div>
          <span className="text-sm font-medium text-foreground/80 group-hover:text-foreground transition-colors">
            Upload Video
          </span>
          <span className="text-[10px] text-muted-foreground/70 mt-1">
            Drag & drop or click to select
          </span>
          <input
            type="file"
            accept="video/*"
            multiple
            className="hidden"
            onChange={(e) => handleUpload(e.target.files)}
          />
        </label>
      </div>

      <div className="flex-1 min-h-0 relative">
        <ScrollArea className="h-full w-full absolute inset-0">
          <div className="flex flex-col gap-6 p-4">
            {/* Uploading files */}
            {uploadingFiles.map((file) => (
              <div
                key={file.id}
                className="p-3 rounded-xl border border-border/50 bg-background shadow-sm"
              >
                <div className="flex items-center gap-3 mb-2">
                  {file.status === "error" ? (
                    <AlertCircle className="h-4 w-4 text-destructive" />
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  )}
                  <span className="text-xs font-medium truncate flex-1 leading-none">
                    {file.name}
                  </span>
                </div>
                <Progress value={file.progress} className="h-1 bg-muted" />
                <div className="flex justify-between items-center mt-2">
                  <span className="text-[10px] text-muted-foreground">
                    {file.status === "uploading" && "Uploading media..."}
                    {file.status === "transcoding" &&
                      (file.statusMessage || "Converting for playback...")}
                    {file.status === "transcribing" &&
                      "Generating transcript..."}
                    {file.status === "complete" && "Ready"}
                    {file.status === "error" && "Upload failed"}
                  </span>
                  <span className="text-[10px] font-medium text-muted-foreground">
                    {file.progress}%
                  </span>
                </div>
              </div>
            ))}

            {/* Clips */}
            {clips.map((clipData, index) => (
              <ContextMenu key={clipData.clip.id}>
                <ContextMenuTrigger>
                  <div className="group relative rounded-xl overflow-hidden border border-border/40 bg-background shadow-sm transition-all duration-300 hover:shadow-md hover:border-primary/20 cursor-pointer">
                    <div className="aspect-video relative bg-muted/30">
                      {clipData.clip.thumbnail_url ? (
                        <img
                          src={clipData.clip.thumbnail_url}
                          alt={clipData.clip.file_name}
                          className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-2">
                          <Film className="h-6 w-6 text-muted-foreground/30" />
                          <span className="text-[10px] text-muted-foreground/50 font-medium uppercase tracking-wider">
                            No Preview
                          </span>
                        </div>
                      )}

                      {/* Gradient Overlay */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />

                      {/* Always visible gradient for text legibility at bottom */}
                      <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/60 to-transparent opacity-60" />

                      {/* Duration badge */}
                      <div className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md bg-black/40 backdrop-blur-md border border-white/10 flex items-center gap-1.5 shadow-sm">
                        <Clock className="h-2.5 w-2.5 text-white/70" />
                        <span className="text-[10px] font-medium text-white/90 font-mono">
                          {formatDuration(clipData.clip.duration_ms)}
                        </span>
                      </div>

                      {/* Clip Index Indicator */}
                      <div
                        className="absolute top-2 left-2 w-5 h-5 rounded-full flex items-center justify-center shadow-sm ring-1 ring-white/10 backdrop-blur-sm"
                        style={{ backgroundColor: clipData.color }}
                      >
                        <span className="text-[10px] font-bold text-white drop-shadow-sm">
                          {index + 1}
                        </span>
                      </div>

                      {/* Transcription status */}
                      {clipData.clip.transcription_status === "pending" && (
                        <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-blue-500/90 backdrop-blur-md text-white text-[10px] font-medium shadow-sm">
                          Pending
                        </div>
                      )}
                      {clipData.clip.transcription_status === "processing" && (
                        <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-amber-500/90 backdrop-blur-md text-white text-[10px] font-medium shadow-sm">
                          Processing
                        </div>
                      )}
                      {clipData.clip.transcription_status === "failed" && (
                        <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-red-500/90 backdrop-blur-md text-white text-[10px] font-medium shadow-sm">
                          Failed
                        </div>
                      )}
                      {!clipData.transcript &&
                        !clipData.clip.transcription_status && (
                          <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-gray-500/90 backdrop-blur-md text-white text-[10px] font-medium shadow-sm">
                            No Transcript
                          </div>
                        )}
                    </div>

                    {/* File Info Footer (Optional, keeps it cleaner without, or we can add small text below) */}
                    <div className="px-3 py-2 bg-card border-t border-border/40 flex items-center justify-between">
                      <span className="text-xs font-medium text-foreground/80 truncate max-w-[180px]">
                        {clipData.clip.file_name}
                      </span>
                      {/* Can add small action button here later if needed */}
                    </div>
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem
                    className="text-destructive focus:text-destructive focus:bg-destructive/10"
                    onClick={() => handleDelete(clipData.clip.id)}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete Clip
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            ))}

            {/* Empty state */}
            {clips.length === 0 && uploadingFiles.length === 0 && (
              <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
                <div className="w-12 h-12 rounded-full bg-muted/50 flex items-center justify-center mb-3">
                  <Film className="h-5 w-5 text-muted-foreground/50" />
                </div>
                <p className="text-sm font-medium text-foreground/60">
                  No clips added
                </p>
                <p className="text-xs text-muted-foreground/50 mt-1 max-w-[150px]">
                  Upload videos above to start editing
                </p>
              </div>
            )}
          </div>
        </ScrollArea>
      </div>
    </div>
  );
}
