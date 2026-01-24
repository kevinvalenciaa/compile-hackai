import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/database/server";
import { transcribeFile, downloadVideoFile } from "@/server/integrations/deepgram";
import type { Database } from "@/shared/types/database";

type Clip = Database["public"]["Tables"]["clips"]["Row"];
type Transcript = Database["public"]["Tables"]["transcripts"]["Row"];

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { clipId, forceRetranscribe = false } = body;

    console.log("[Transcribe API] Starting transcription for clipId:", clipId, "force:", forceRetranscribe);

    if (!clipId) {
      return NextResponse.json(
        { error: "clipId is required" },
        { status: 400 }
      );
    }

    // Get clip from database
    const supabase = await createClient();
    const serviceClient = await createServiceClient();
    
    const { data: clip, error: clipError } = await supabase
      .from("clips")
      .select("*")
      .eq("id", clipId)
      .single();

    if (clipError) {
      console.error("[Transcribe API] Clip query error:", clipError);
      return NextResponse.json(
        { error: "Failed to fetch clip", details: clipError.message },
        { status: 500 }
      );
    }

    if (!clip) {
      console.error("[Transcribe API] Clip not found");
      return NextResponse.json(
        { error: "Clip not found" },
        { status: 404 }
      );
    }

    const typedClip = clip as Clip;

    // Check if transcript already exists (unless force retranscribe is requested)
    if (!forceRetranscribe) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: existingTranscript, error: existingError } = await (supabase as any)
        .from("transcripts")
        .select("*")
        .eq("clip_id", clipId)
        .single();

      if (!existingError && existingTranscript) {
        console.log("[Transcribe API] Transcript already exists, returning cached version");
        // Make sure clip status reflects the transcript exists
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase as any)
          .from("clips")
          .update({ transcription_status: "completed" })
          .eq("id", clipId);
        
        return NextResponse.json({
          success: true,
          transcript: existingTranscript as Transcript,
          cached: true,
        });
      }
    }

    // Update clip status to 'processing' before starting transcription
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any)
      .from("clips")
      .update({ transcription_status: "processing" })
      .eq("id", clipId);

    console.log(`[Transcribe API] Downloading video from storage: ${typedClip.file_path}`);
    
    // Download video file using Supabase client (handles auth properly)
    const { buffer, mimeType } = await downloadVideoFile(
      typedClip.file_path,
      serviceClient
    );

    console.log(`[Transcribe API] Video downloaded (${buffer.length} bytes, ${mimeType})`);
    console.log(`[Transcribe API] Starting Deepgram transcription...`);
    
    // Transcribe using Deepgram
    const transcript = await transcribeFile(buffer, mimeType, clipId);

    console.log(`[Transcribe API] Transcription complete: ${transcript.content.words.length} words`);

    // Save transcript to database
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error: transcriptError } = await (supabase as any)
      .from("transcripts")
      .upsert({
        id: transcript.id,
        clip_id: transcript.clip_id,
        content: transcript.content,
        full_text: transcript.full_text,
        language: transcript.language,
        status: transcript.status,
      });

    if (transcriptError) {
      // Check if it's a duplicate key error (transcript already exists)
      if (transcriptError.code === "23505") {
        console.log("[Transcribe API] Transcript already exists for this clip, returning existing");
        // Fetch the existing transcript instead of failing
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { data: existingTranscript } = await (supabase as any)
          .from("transcripts")
          .select("*")
          .eq("clip_id", clipId)
          .single();
        
        if (existingTranscript) {
          // Make sure clip status is completed
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (supabase as any)
            .from("clips")
            .update({ transcription_status: "completed" })
            .eq("id", clipId);
          
          return NextResponse.json({
            success: true,
            transcript: existingTranscript,
            cached: true,
          });
        }
      }
      
      console.error("[Transcribe API] Failed to save transcript:", transcriptError);
      // Update clip status to 'failed' only for non-duplicate errors
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any)
        .from("clips")
        .update({ transcription_status: "failed" })
        .eq("id", clipId);
    } else {
      console.log("[Transcribe API] Transcript saved to database");
      
      // Update clip status to 'completed' and optionally save to storage
      const transcriptPath = `${typedClip.file_path.split('/').slice(0, -1).join('/')}/${clipId}_transcript.json`;
      
      // Save transcript to storage bucket as backup
      try {
        const transcriptJson = JSON.stringify(transcript, null, 2);
        const transcriptBlob = new Blob([transcriptJson], { type: 'application/json' });
        
        await serviceClient.storage
          .from("transcripts")
          .upload(transcriptPath, transcriptBlob, {
            contentType: 'application/json',
            upsert: true,
          });
        
        console.log("[Transcribe API] Transcript backed up to storage");
        
        // Update clip with transcript path and status
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase as any)
          .from("clips")
          .update({ 
            transcription_status: "completed",
            transcript_path: transcriptPath,
          })
          .eq("id", clipId);
        
      } catch (storageError) {
        console.warn("[Transcribe API] Failed to backup transcript to storage:", storageError);
        // Still update status even if storage backup fails
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase as any)
          .from("clips")
          .update({ transcription_status: "completed" })
          .eq("id", clipId);
      }
    }

    return NextResponse.json({
      success: true,
      transcript,
      cached: false,
    });
  } catch (error) {
    console.error("[Transcribe API] Error:", error);
    
    // Try to update clip status to 'failed' if we have the clipId
    try {
      const body = await request.clone().json();
      if (body.clipId) {
        const supabase = await createClient();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase as any)
          .from("clips")
          .update({ transcription_status: "failed" })
          .eq("id", body.clipId);
      }
    } catch {
      // Ignore errors when trying to update status
    }
    
    const errorMessage = error instanceof Error ? error.message : "Transcription failed";
    const errorStack = error instanceof Error ? error.stack : undefined;
    
    return NextResponse.json(
      {
        error: errorMessage,
        details: errorStack,
        type: error instanceof Error ? error.constructor.name : typeof error,
      },
      { status: 500 }
    );
  }
}
