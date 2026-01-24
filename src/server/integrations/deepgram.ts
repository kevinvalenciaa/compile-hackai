import { createClient } from "@deepgram/sdk";
import { randomUUID } from "crypto";

// Initialize Deepgram client
let deepgramClient: ReturnType<typeof createClient> | null = null;

function getDeepgramClient() {
  if (!deepgramClient) {
    const apiKey = process.env.DEEPGRAM_API_KEY;
    
    if (!apiKey) {
      throw new Error("DEEPGRAM_API_KEY is not set in environment variables");
    }
    
    deepgramClient = createClient(apiKey);
  }
  
  return deepgramClient;
}

export interface TranscriptWord {
  text: string;
  start_ms: number;
  end_ms: number;
  confidence: number;
}

export interface TranscriptResult {
  id: string;
  clip_id: string;
  content: {
    words: TranscriptWord[];
  };
  full_text: string;
  language: string;
  status: "completed" | "failed" | "processing";
  created_at: string;
}

/**
 * Transcribe audio/video file using Deepgram's pre-recorded API
 * Returns word-level timestamps for precise editing
 */
export async function transcribeFile(
  audioBuffer: Buffer,
  mimeType: string,
  clipId: string
): Promise<TranscriptResult> {
  try {
    console.log("[Deepgram] Initializing Deepgram client...");
    const deepgram = getDeepgramClient();
    
    console.log("[Deepgram] Starting transcription with nova-2 model...");
    
    // Use Deepgram's pre-recorded transcription with word-level timestamps
    const { result, error } = await deepgram.listen.prerecorded.transcribeFile(
      audioBuffer,
      {
        model: "nova-2", // Latest and most accurate model
        smart_format: true, // Auto formatting (punctuation, capitalization)
        punctuate: true,
        paragraphs: false,
        utterances: false,
        detect_language: false, // Set to English for speed
        language: "en",
        // Note: removed "tier: enhanced" - not available on free tier
      }
    );

    if (error) {
      console.error("[Deepgram] Transcription error:", error);
      throw new Error(`Deepgram transcription error: ${error.message}`);
    }

    if (!result) {
      console.error("[Deepgram] No transcription result returned");
      throw new Error("No transcription result returned from Deepgram");
    }

    console.log("[Deepgram] Transcription successful, processing results...");

    // Extract words with timestamps from Deepgram response
    const channel = result.results?.channels?.[0];
    const alternative = channel?.alternatives?.[0];
    
    if (!alternative?.words || alternative.words.length === 0) {
      console.warn("[Deepgram] No words found in transcription");
    }

    const words: TranscriptWord[] = (alternative?.words || []).map((word) => ({
      text: word.word,
      start_ms: Math.round((word.start || 0) * 1000), // Convert seconds to ms
      end_ms: Math.round((word.end || 0) * 1000),
      confidence: word.confidence || 0,
    }));

    const fullText = alternative?.transcript || "";

    console.log(`[Deepgram] Processed ${words.length} words, full text length: ${fullText.length}`);

    return {
      id: randomUUID(), // Generate proper UUID for database
      clip_id: clipId,
      content: {
        words,
      },
      full_text: fullText,
      language: "en",
      status: "completed",
      created_at: new Date().toISOString(),
    };
  } catch (error) {
    console.error("[Deepgram] Transcription error:", error);
    throw error;
  }
}

/**
 * Download video file from Supabase storage and return as buffer
 * Uses the Supabase client for proper authentication
 */
export async function downloadVideoFile(
  filePath: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseClient: { storage: { from: (bucket: string) => { download: (path: string) => Promise<{ data: Blob | null; error: Error | null }> } } }
): Promise<{ buffer: Buffer; mimeType: string }> {
  console.log("[Download] Downloading video from Supabase storage:", filePath);
  
  // Use Supabase client to download the file
  const { data, error } = await supabaseClient.storage
    .from("videos")
    .download(filePath);

  if (error) {
    console.error("[Download] Supabase storage error:", error);
    throw new Error(`Failed to download video: ${error.message}`);
  }

  if (!data) {
    throw new Error("No data returned from storage download");
  }

  // Convert Blob to Buffer
  const arrayBuffer = await data.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const mimeType = data.type || "video/mp4";

  console.log(`[Download] Video downloaded successfully: ${buffer.length} bytes, type: ${mimeType}`);

  return { buffer, mimeType };
}
