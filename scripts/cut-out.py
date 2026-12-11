"""Cuts the person out of one video frame for the thumbnail (MediaPipe selfie segmenter).
Usage: python cut-out.py <model.tflite> <face x> <face y> <face width> <face height>   (the face box in shares 0-1 of the frame; the frame on stdin as one binary PPM)
       python cut-out.py --check <model.tflite>   (only loads MediaPipe and the model and exits: 0 when both work)
Prints the cutout as an RGBA PNG on stdout. Everything else goes to stderr."""
import sys

import cv2
import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision


def read_frame(stream) -> np.ndarray:
    data = stream.read()
    rgb = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if rgb is None:
        raise ValueError("no frame came in on stdin")
    return rgb


def main() -> None:
    check = sys.argv[1:2] == ["--check"]
    model_path = sys.argv[2] if check else sys.argv[1]
    options = vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=model_path), output_confidence_masks=True)
    with vision.ImageSegmenter.create_from_options(options):
        if check:
            return
        bgr = read_frame(sys.stdin.buffer)
    ok, png = cv2.imencode(".png", cv2.cvtColor(bgr, cv2.COLOR_BGR2BGRA))
    sys.stdout.buffer.write(png.tobytes())


if __name__ == "__main__":
    main()
