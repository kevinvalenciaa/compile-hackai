/**
 * Test Script: Clone Pipeline End-to-End
 *
 * Usage:
 *   npx tsx scripts/test-clone-pipeline.ts [video-url]
 *
 * Examples:
 *   npx tsx scripts/test-clone-pipeline.ts https://example.com/video.mp4
 *   npx tsx scripts/test-clone-pipeline.ts  # Uses sample video
 */

// Sample video URLs for testing (public videos with captions)
const SAMPLE_VIDEOS = [
  // Add your own test video URLs here
  'https://storage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
]

async function testClonePipeline(videoUrl: string) {
  console.log('='.repeat(60))
  console.log('PIXEL-PERFECT CAPTION CLONE - END-TO-END TEST')
  console.log('='.repeat(60))
  console.log()
  console.log(`Reference Video: ${videoUrl}`)
  console.log()

  const baseUrl = process.env.BASE_URL || 'http://localhost:3000'

  // Test 1: Check if the API endpoint is available
  console.log('[1/4] Checking API availability...')
  try {
    const infoResponse = await fetch(`${baseUrl}/api/style/clone`, {
      method: 'GET',
    })
    if (infoResponse.ok) {
      const info = await infoResponse.json()
      console.log('      ✓ API endpoint is available')
      console.log(`      Description: ${info.description}`)
    } else {
      console.log('      ✗ API endpoint returned error:', infoResponse.status)
    }
  } catch (error) {
    console.error('      ✗ Could not reach API. Is the dev server running?')
    console.error('        Run: npm run dev')
    process.exit(1)
  }
  console.log()

  // Test 2: Run quick clone (faster, less accurate)
  console.log('[2/4] Running QUICK clone (target: 95% SSIM)...')
  console.log('      This may take 30-60 seconds...')
  const quickStartTime = Date.now()

  try {
    const quickResponse = await fetch(`${baseUrl}/api/style/clone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        videoUrl,
        name: 'Quick Clone Test',
        targetAccuracy: 0.95,
        enableAutoTuning: false,
        quick: true,
      }),
    })

    const quickResult = await quickResponse.json()
    const quickDuration = ((Date.now() - quickStartTime) / 1000).toFixed(1)

    if (quickResult.success) {
      console.log(`      ✓ Quick clone completed in ${quickDuration}s`)
      console.log(`      SSIM Score: ${(quickResult.validationReport.averageSSIM * 100).toFixed(1)}%`)
      console.log(`      Font: ${quickResult.profile.caption_style.fontFamily}`)
      console.log(`      Color: ${quickResult.profile.caption_style.color}`)
    } else {
      console.log(`      ✗ Quick clone failed: ${quickResult.error}`)
    }
  } catch (error) {
    console.error('      ✗ Quick clone request failed:', error)
  }
  console.log()

  // Test 3: Run precision clone with auto-tuning
  console.log('[3/4] Running PRECISION clone with auto-tuning (target: 98% SSIM)...')
  console.log('      This may take 2-5 minutes...')
  const precisionStartTime = Date.now()

  try {
    const precisionResponse = await fetch(`${baseUrl}/api/style/clone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        videoUrl,
        name: 'Precision Clone Test',
        targetAccuracy: 0.98,
        enableAutoTuning: true,
        quick: false,
      }),
    })

    const precisionResult = await precisionResponse.json()
    const precisionDuration = ((Date.now() - precisionStartTime) / 1000).toFixed(1)

    if (precisionResult.success) {
      console.log(`      ✓ Precision clone completed in ${precisionDuration}s`)
      console.log()
      console.log('      VALIDATION REPORT:')
      console.log(`      - Average SSIM: ${(precisionResult.validationReport.averageSSIM * 100).toFixed(2)}%`)
      console.log(`      - Tuning Iterations: ${precisionResult.validationReport.tuningIterations}`)
      console.log(`      - Converged: ${precisionResult.validationReport.converged ? 'Yes' : 'No'}`)
      console.log(`      - Processing Time: ${precisionResult.validationReport.durationMs}ms`)
      console.log()
      console.log('      EXTRACTED STYLE:')
      const style = precisionResult.profile.caption_style
      console.log(`      - Font: ${style.fontFamily} ${style.fontWeight}`)
      console.log(`      - Size: ${style.fontSize}px`)
      console.log(`      - Color: ${style.color}`)
      console.log(`      - Stroke: ${style.strokeColor || 'none'} (${style.strokeWidth}px)`)
      console.log(`      - Shadow: ${style.shadow ? `${style.shadow.blur}px blur` : 'none'}`)
      console.log(`      - Position: ${style.position}`)
      console.log(`      - Animation: ${style.animation}`)

      if (style.precision?.validation) {
        console.log()
        console.log('      PRECISION VALIDATION:')
        console.log(`      - SSIM Score: ${(style.precision.validation.ssimScore * 100).toFixed(2)}%`)
        console.log(`      - Iterations: ${style.precision.validation.iterationsTuned}`)
        console.log(`      - Passed: ${style.precision.validation.passed ? 'Yes ✓' : 'No ✗'}`)
      }

      // Per-frame results
      if (precisionResult.validationReport.perFrameResults?.length > 0) {
        console.log()
        console.log('      PER-FRAME SSIM SCORES:')
        precisionResult.validationReport.perFrameResults.forEach((r: any, i: number) => {
          const status = r.passed ? '✓' : '✗'
          console.log(`      - Frame ${i + 1}: ${(r.ssim * 100).toFixed(1)}% ${status}`)
        })
      }
    } else {
      console.log(`      ✗ Precision clone failed: ${precisionResult.error}`)
    }
  } catch (error) {
    console.error('      ✗ Precision clone request failed:', error)
  }
  console.log()

  // Test 4: Summary
  console.log('[4/4] Test Summary')
  console.log('='.repeat(60))
  console.log()
  console.log('The clone pipeline processes videos through these stages:')
  console.log('  1. Frame Extraction - Extract frames from reference video')
  console.log('  2. Caption Detection - Filter frames with visible captions')
  console.log('  3. Style Analysis - Extract font, colors, effects via AI')
  console.log('  4. K-Means Colors - Enhance color extraction accuracy')
  console.log('  5. Test Render - Render captions with extracted style')
  console.log('  6. Validation - Compare using SSIM/MSE/PSNR/DeltaE')
  console.log('  7. Auto-Tuning - Iterate until 98%+ SSIM achieved')
  console.log()
  console.log('To use the cloned style in your app:')
  console.log('  - The returned StyleProfile can be saved to your database')
  console.log('  - Apply it via the existing /api/style/apply endpoint')
  console.log('  - Or use the caption_style directly in your video export')
  console.log()
}

// Main execution
const videoUrl = process.argv[2] || SAMPLE_VIDEOS[0]

if (!videoUrl) {
  console.error('Error: No video URL provided')
  console.error('Usage: npx tsx scripts/test-clone-pipeline.ts <video-url>')
  process.exit(1)
}

testClonePipeline(videoUrl).catch(console.error)
