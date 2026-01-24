// Client-side transcription using Transformers.js
// Uses dynamic imports to avoid SSR issues

type TranscriberCallback = (event: {
  type: 'init-progress' | 'complete' | 'error';
  data?: unknown;
  error?: string;
}) => void;

interface TranscriptionResult {
  text: string;
  chunks: Array<{
    text: string;
    timestamp: [number, number];
  }>;
}

let transcriber: unknown = null;
let isLoading = false;
let loadingPromise: Promise<unknown> | null = null;

// Initialize the transcription pipeline
async function initializeTranscriber(onProgress?: (progress: unknown) => void) {
  if (transcriber) return transcriber;
  
  if (isLoading && loadingPromise) {
    return loadingPromise;
  }

  isLoading = true;
  
  loadingPromise = (async () => {
    // Dynamic import to avoid SSR bundling issues
    const { pipeline, env } = await import('@huggingface/transformers');
    
    // Configure for browser usage
    env.allowLocalModels = false;
    env.useBrowserCache = true;
    
    // Use whisper-tiny for faster loading (good for hackathon demo)
    // Can upgrade to whisper-small or whisper-base for better accuracy
    transcriber = await pipeline(
      'automatic-speech-recognition',
      'Xenova/whisper-tiny',
      { 
        progress_callback: onProgress,
        // Use WebGPU if available, fallback to WASM
        device: 'wasm',
      }
    );
    
    isLoading = false;
    return transcriber;
  })();

  return loadingPromise;
}

// Extract audio from video file
async function extractAudioFromVideo(file: File): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    
    video.onloadedmetadata = async () => {
      const audioContext = new AudioContext({ sampleRate: 16000 });
      
      try {
        // Read file as array buffer
        const arrayBuffer = await file.arrayBuffer();
        const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
        
        // Convert to mono Float32Array (required by Whisper)
        const audioData = audioBuffer.getChannelData(0);
        
        // If stereo, mix down to mono
        if (audioBuffer.numberOfChannels > 1) {
          const channel2 = audioBuffer.getChannelData(1);
          for (let i = 0; i < audioData.length; i++) {
            audioData[i] = (audioData[i] + channel2[i]) / 2;
          }
        }
        
        resolve(audioData);
      } catch (error) {
        reject(error);
      } finally {
        audioContext.close();
      }
    };
    
    video.onerror = () => reject(new Error('Failed to load video'));
    video.src = URL.createObjectURL(file);
  });
}

// Main transcription function
export async function transcribeVideo(
  file: File,
  callback?: TranscriberCallback
): Promise<TranscriptionResult> {
  try {
    // Initialize transcriber with progress callback
    callback?.({ type: 'init-progress', data: { status: 'loading', progress: 0 } });
    
    const model = await initializeTranscriber((progress) => {
      callback?.({ type: 'init-progress', data: progress });
    });
    
    callback?.({ type: 'init-progress', data: { status: 'extracting-audio', progress: 100 } });
    
    // Extract audio from video
    const audioData = await extractAudioFromVideo(file);
    
    callback?.({ type: 'init-progress', data: { status: 'transcribing', progress: 100 } });
    
    // Run transcription
    const result = await (model as (audio: Float32Array, options: Record<string, unknown>) => Promise<TranscriptionResult>)(audioData, {
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: 'word',
      language: 'en',
    });
    
    callback?.({ type: 'complete', data: result });
    
    return result;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Transcription failed';
    callback?.({ type: 'error', error: errorMessage });
    throw error;
  }
}

// Check if transcription is supported
export function isTranscriptionSupported(): boolean {
  return typeof window !== 'undefined' && 
         typeof AudioContext !== 'undefined' &&
         typeof WebAssembly !== 'undefined';
}

// Preload the model (optional, call early to warm up)
export async function preloadTranscriber(onProgress?: (progress: unknown) => void): Promise<void> {
  await initializeTranscriber(onProgress);
}
