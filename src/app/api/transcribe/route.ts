import { NextRequest, NextResponse } from "next/server";
import { createClient, createServiceClient } from "@/database/server";
import { transcribeFile, downloadVideoFile } from "@/server/integrations/deepgram";
import type { Database } from "@/shared/types/database";

type Clip = Database["public"]["Tables"]["clips"]["Row"];

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { clipId } = body;

    console.log("[Transcribe API] Starting transcription for clipId:", clipId);

    if (!clipId) {
      return NextResponse.json(
        { error: "clipId is required" },
        { status: 400 }
      );
    }

    // Get clip from database
    const supabase = await createClient();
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

    // TypeScript knows clip is of type Clip now
    const typedClip = clip as Clip;

    console.log(`[Transcribe API] Downloading video from storage: ${typedClip.file_path}`);
    
    // Use service client for storage access (bypasses RLS)
    const serviceClient = await createServiceClient();
    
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

    // Save transcript to database (use type assertion for Supabase client)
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
      console.error("[Transcribe API] Failed to save transcript:", transcriptError);
      // Continue anyway - we can still return the transcript
    } else {
      console.log("[Transcribe API] Transcript saved to database");
    }

    return NextResponse.json({
      success: true,
      transcript,
    });
  } catch (error) {
    console.error("[Transcribe API] Error:", error);
    
    // More detailed error response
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
