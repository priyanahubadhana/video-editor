"""Finds the faces in video frames, for the thumbnail frame picker (MediaPipe face detector, blaze_face_short_range).
Usage: python find-faces.py <model.tflite>           (frames on stdin: binary PPM pictures one after another, as ffmpeg's image2pipe ppm writes them)
       python find-faces.py --check <model.tflite>   (only loads MediaPipe and the model and exits: 0 when both work)
Prints JSON on stdout, one entry per frame in order, everything in pixels of the frame:
  [{"width", "height", "faces": [{"box": {"x","y","width","height"}, "leftEye": {"x","y"}, "rightEye": {"x","y"}, "sharpness"}]}]
sharpness is the variance of the Laplacian of the face's grey pixels (higher is sharper; only comparable within one video).
Everything else goes to stderr, so stdout is only the JSON."""
import json
import sys

import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision


def read_token(stream) -> bytes:
    """The next whitespace-separated header token of a PPM (comments skipped); b'' at the end of the stream."""
    token = b""
    while True:
        byte = stream.read(1)
        if not byte:
            return token
        if byte == b"#" and not token:
            stream.readline()
            continue
        if byte.isspace():
            if token:
                return token
            continue
        token += byte


def read_frames(stream):
    """Yields each PPM picture on the stream as an RGB array (height x width x 3)."""
    while True:
        magic = read_token(stream)
        if not magic:
            return
        if magic != b"P6":
            raise ValueError(f"expected a binary PPM picture, got {magic[:10]!r}")
        width, height, maxval = (int(read_token(stream)) for _ in range(3))
        if maxval != 255:
            raise ValueError(f"expected 8-bit PPM, got maxval {maxval}")
        data = stream.read(width * height * 3)
        if len(data) != width * height * 3:
            raise ValueError("the stream ended in the middle of a picture")
        yield np.frombuffer(data, dtype=np.uint8).reshape(height, width, 3)


def sharpness(rgb: np.ndarray, x: int, y: int, w: int, h: int) -> float:
    """Variance of the 4-neighbour Laplacian of the grey pixels inside the box (clamped to the picture)."""
    height, width = rgb.shape[:2]
    left, top = max(0, x), max(0, y)
    right, bottom = min(width, x + w), min(height, y + h)
    if right - left < 3 or bottom - top < 3:
        return 0.0
    grey = rgb[top:bottom, left:right].astype(np.float64) @ np.array([0.299, 0.587, 0.114])
    laplacian = 4 * grey[1:-1, 1:-1] - grey[:-2, 1:-1] - grey[2:, 1:-1] - grey[1:-1, :-2] - grey[1:-1, 2:]
    return float(laplacian.var())


def faces_in(detector, rgb: np.ndarray) -> list:
    height, width = rgb.shape[:2]
    result = detector.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb)))
    faces = []
    for detection in result.detections:
        box = detection.bounding_box
        # MediaPipe's keypoints are shares of the picture: 0 is the person's right eye, 1 their left eye
        right_eye, left_eye = detection.keypoints[0], detection.keypoints[1]
        faces.append({
            "box": {"x": box.origin_x, "y": box.origin_y, "width": box.width, "height": box.height},
            "leftEye": {"x": left_eye.x * width, "y": left_eye.y * height},
            "rightEye": {"x": right_eye.x * width, "y": right_eye.y * height},
            "sharpness": sharpness(rgb, box.origin_x, box.origin_y, box.width, box.height),
        })
    return faces


def main() -> None:
    check = sys.argv[1:2] == ["--check"]
    model_path = sys.argv[2] if check else sys.argv[1]
    options = vision.FaceDetectorOptions(base_options=BaseOptions(model_asset_path=model_path))
    with vision.FaceDetector.create_from_options(options) as detector:
        if check:
            return
        frames = []
        for rgb in read_frames(sys.stdin.buffer):
            frames.append({"width": rgb.shape[1], "height": rgb.shape[0], "faces": faces_in(detector, rgb)})
    sys.stdout.write(json.dumps(frames))


if __name__ == "__main__":
    main()
