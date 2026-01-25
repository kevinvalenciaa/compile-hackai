#!/usr/bin/env python3
"""
Find the best frame for a thumbnail by checking if eyes are open.
Scans through video frames and returns the first frame where eyes are detected as open.
"""

import cv2
import sys
import base64
import json
import argparse
from pathlib import Path

# Load OpenCV's pre-trained cascades for face and eye detection
FACE_CASCADE = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_frontalface_default.xml')
EYE_CASCADE = cv2.CascadeClassifier(cv2.data.haarcascades + 'haarcascade_eye.xml')


def detect_open_eyes(frame):
    """
    Detect if eyes are open in the given frame.
    Returns (has_open_eyes, num_eyes_detected, face_detected)
    """
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)

    # Detect faces
    faces = FACE_CASCADE.detectMultiScale(
        gray,
        scaleFactor=1.1,
        minNeighbors=5,
        minSize=(100, 100)
    )

    if len(faces) == 0:
        return False, 0, False

    # Check each face for eyes
    for (x, y, w, h) in faces:
        face_roi = gray[y:y+h, x:x+w]

        # Check upper 75% of face for eyes (increased from 60%)
        eye_region = face_roi[0:int(h*0.75), :]

        eyes = EYE_CASCADE.detectMultiScale(
            eye_region,
            scaleFactor=1.05,  # More sensitive
            minNeighbors=2,    # More lenient
            minSize=(15, 15)   # Detect smaller eyes
        )

        # If we detect 2 eyes, they're likely open
        if len(eyes) >= 2:
            return True, len(eyes), True

        # Also try with even more lenient settings if first attempt fails
        if len(eyes) < 2:
            eyes = EYE_CASCADE.detectMultiScale(
                eye_region,
                scaleFactor=1.02,
                minNeighbors=1,
                minSize=(10, 10)
            )
            if len(eyes) >= 2:
                return True, len(eyes), True

    # Face detected but eyes not clearly visible (might be closed or looking away)
    return False, 0, True


def frame_to_base64(frame):
    """Convert OpenCV frame to base64 JPEG string."""
    _, buffer = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 95])
    return base64.b64encode(buffer).decode('utf-8')


def find_best_frame(video_path, start_ms=0, max_frames=100, frame_interval_ms=100):
    """
    Find the best frame for a thumbnail.

    Args:
        video_path: Path to the video file
        start_ms: Start searching from this timestamp (milliseconds)
        max_frames: Maximum number of frames to check
        frame_interval_ms: Time between frames to check (milliseconds)

    Returns:
        dict with frame info or None if no good frame found
    """
    cap = cv2.VideoCapture(video_path)

    if not cap.isOpened():
        print(f"Error: Could not open video {video_path}", file=sys.stderr)
        return None

    fps = cap.get(cv2.CAP_PROP_FPS)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    duration_ms = (total_frames / fps) * 1000 if fps > 0 else 0

    print(f"Video: {fps:.1f} FPS, {total_frames} frames, {duration_ms/1000:.1f}s duration", file=sys.stderr)

    best_frame = None
    best_frame_info = None
    frames_checked = 0

    current_ms = start_ms

    while frames_checked < max_frames and current_ms < duration_ms:
        # Seek to timestamp
        cap.set(cv2.CAP_PROP_POS_MSEC, current_ms)
        ret, frame = cap.read()

        if not ret:
            break

        frames_checked += 1
        has_open_eyes, num_eyes, has_face = detect_open_eyes(frame)

        print(f"Frame at {current_ms}ms: face={has_face}, eyes_open={has_open_eyes} ({num_eyes} eyes)", file=sys.stderr)

        if has_open_eyes:
            print(f"Found good frame at {current_ms}ms!", file=sys.stderr)
            best_frame = frame
            best_frame_info = {
                'timestamp_ms': current_ms,
                'has_open_eyes': True,
                'num_eyes_detected': num_eyes,
                'frame_number': int(cap.get(cv2.CAP_PROP_POS_FRAMES))
            }
            break

        # If we have a face but eyes aren't detected, still save as fallback
        if has_face and best_frame is None:
            best_frame = frame.copy()
            best_frame_info = {
                'timestamp_ms': current_ms,
                'has_open_eyes': False,
                'num_eyes_detected': num_eyes,
                'frame_number': int(cap.get(cv2.CAP_PROP_POS_FRAMES))
            }

        current_ms += frame_interval_ms

    cap.release()

    if best_frame is not None:
        best_frame_info['image_base64'] = frame_to_base64(best_frame)
        best_frame_info['frames_checked'] = frames_checked
        return best_frame_info

    return None


def main():
    parser = argparse.ArgumentParser(description='Find best thumbnail frame with open eyes')
    parser.add_argument('video_path', help='Path to video file')
    parser.add_argument('--start', type=int, default=500, help='Start timestamp in ms (default: 500)')
    parser.add_argument('--max-frames', type=int, default=50, help='Max frames to check (default: 50)')
    parser.add_argument('--interval', type=int, default=200, help='Interval between frames in ms (default: 200)')
    parser.add_argument('--output', help='Output JSON file (default: stdout)')

    args = parser.parse_args()

    if not Path(args.video_path).exists():
        print(f"Error: Video file not found: {args.video_path}", file=sys.stderr)
        sys.exit(1)

    result = find_best_frame(
        args.video_path,
        start_ms=args.start,
        max_frames=args.max_frames,
        frame_interval_ms=args.interval
    )

    if result:
        output = json.dumps(result, indent=2)
        if args.output:
            with open(args.output, 'w') as f:
                f.write(output)
            print(f"Result saved to {args.output}", file=sys.stderr)
        else:
            print(output)
    else:
        print("No suitable frame found", file=sys.stderr)
        sys.exit(1)


if __name__ == '__main__':
    main()
