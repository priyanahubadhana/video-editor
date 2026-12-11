"""Cuts the person out of one video frame for the thumbnail (MediaPipe selfie segmenter).
Usage: python cut-out.py <model.tflite> <face x> <face y> <face width> <face height>   (the face box in shares 0-1 of the frame; the frame on stdin as one binary PPM)
       python cut-out.py --check <model.tflite>   (only loads MediaPipe and the model and exits: 0 when both work)
Prints the cutout as an RGBA PNG on stdout: the person whose body holds the face, edges feathered about 2 px, inside a thin cream
sticker outline, cropped tight. Where the person runs off the frame's edge (shoulders at the bottom) no outline is drawn.
Prints nothing (exit 0, a sentence on stderr) when the segmenter sees no person: the program then uses the framed photo. Everything else goes to stderr."""
import sys

import cv2
import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision

CREAM_BGR = np.array([0xE1, 0xF0, 0xF7], dtype=np.float32)  # #F7F0E1
# the feathered edge: a Gaussian this wide (pixels) makes the ramp from see-through to solid about 2 px each side of the line
FEATHER_SIGMA = 1.0
# the outline's width as a share of the frame's height (6 px at 720, 9 px at 1080; about 6 px once the cutout is placed in a 720 px thumbnail)
OUTLINE_SHARE = 0.008
# the person's edge is pulled in by this share of the frame's height (2 px at 720) before feathering, so the soft edge shows the person, not a rim of backdrop
PULL_IN_SHARE = 1 / 360
# a pixel is the person when the segmenter is at least this sure (0.5 kept backdrop flags; 0.7 lost the top of a hat)
SURE = 0.6
# the segmenter looks at a part of the frame around the face, this many face heights wide and from this far above the face to the frame's bottom:
# a talking head then fills its picture as in a selfie, and a busy backdrop beside the person is mostly left out
LOOK_WIDE = 4.0
LOOK_ABOVE = 0.9


def read_frame(stream) -> np.ndarray:
    data = stream.read()
    bgr = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR) if data else None
    if bgr is None:
        raise ValueError("no frame came in on stdin")
    return bgr


def confidence_around_face(segmenter, bgr: np.ndarray, face: tuple) -> np.ndarray:
    """How sure the segmenter is that each pixel of the frame is the person, looking only at the part around the face (0 elsewhere), smoothed so its edge follows curves, not the model's 256-pixel steps."""
    height, width = bgr.shape[:2]
    x, y, w, h = face[0] * width, face[1] * height, face[2] * width, face[3] * height
    wide = int(min(width, max(1.0, LOOK_WIDE * h)))
    left = int(min(max(0.0, x + w / 2 - wide / 2), width - wide))
    top = int(min(max(0.0, y - LOOK_ABOVE * h), height - 1))
    part = np.ascontiguousarray(cv2.cvtColor(bgr[top:, left:left + wide], cv2.COLOR_BGR2RGB))
    seen = segmenter.segment(mp.Image(image_format=mp.ImageFormat.SRGB, data=part)).confidence_masks[-1].numpy_view()
    confidence = np.zeros((height, width), dtype=np.float32)
    confidence[top:, left:left + wide] = seen.reshape(seen.shape[:2])
    return cv2.GaussianBlur(confidence, (0, 0), max(1.0, height / 360))


def person_mask(confidence: np.ndarray, face: tuple) -> np.ndarray | None:
    """The one connected person shape (0/1) that holds most of the face box; the largest one when none does; None when there is no person."""
    height, width = confidence.shape
    count, labels, stats, _ = cv2.connectedComponentsWithStats((confidence > SURE).astype(np.uint8), connectivity=8)
    if count <= 1:
        return None
    x, y, w, h = face
    left, top = int(max(0, x * width)), int(max(0, y * height))
    right, bottom = int(min(width, (x + w) * width)), int(min(height, (y + h) * height))
    in_face = np.bincount(labels[top:bottom, left:right].ravel(), minlength=count)
    in_face[0] = 0
    best = int(np.argmax(in_face)) if in_face.max() > 0 else 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    return (labels == best).astype(np.uint8)


def disc(radius: int) -> np.ndarray:
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * radius + 1, 2 * radius + 1))


def cut_out(bgr: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """The BGRA sticker: the person feathered over a cream outline, cropped to what shows."""
    height = bgr.shape[0]
    outline = max(2, round(height * OUTLINE_SHARE))
    pad = outline + 4 * int(np.ceil(FEATHER_SIGMA)) + 2
    # the mask runs on past the frame's edges, so a body cut off by the frame gets no outline along that edge
    padded = cv2.copyMakeBorder(mask, pad, pad, pad, pad, cv2.BORDER_REPLICATE)
    sticker = cv2.dilate(padded, disc(outline))
    pull_in = max(1, round(height * PULL_IN_SHARE))
    padded = cv2.erode(padded, disc(pull_in))
    feather = lambda m: cv2.GaussianBlur(m.astype(np.float32), (0, 0), FEATHER_SIGMA)[pad:-pad, pad:-pad]
    a_person = feather(padded)
    a_sticker = np.maximum(feather(sticker), a_person)
    alpha = a_person + a_sticker * (1 - a_person)
    colour = bgr.astype(np.float32) * a_person[..., None] + CREAM_BGR * (a_sticker * (1 - a_person))[..., None]
    colour = colour / np.maximum(alpha, 1e-6)[..., None]
    bgra = np.dstack([np.clip(colour + 0.5, 0, 255), np.clip(alpha * 255 + 0.5, 0, 255)]).astype(np.uint8)
    rows = np.flatnonzero(bgra[..., 3].max(axis=1))
    cols = np.flatnonzero(bgra[..., 3].max(axis=0))
    return bgra[rows[0]:rows[-1] + 1, cols[0]:cols[-1] + 1]


def main() -> None:
    check = sys.argv[1:2] == ["--check"]
    model_path = sys.argv[2] if check else sys.argv[1]
    options = vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=model_path), output_confidence_masks=True)
    with vision.ImageSegmenter.create_from_options(options) as segmenter:
        if check:
            return
        face = tuple(float(value) for value in sys.argv[2:6])
        bgr = read_frame(sys.stdin.buffer)
        confidence = confidence_around_face(segmenter, bgr, face)
    mask = person_mask(confidence, face)
    if mask is None:
        # an empty answer (exit 0) tells the program to use the framed photo instead
        sys.stderr.write("The segmenter saw no person in the frame.\n")
        return
    ok, png = cv2.imencode(".png", cut_out(bgr, mask))
    if not ok:
        raise ValueError("the cutout could not be written as a PNG")
    sys.stdout.buffer.write(png.tobytes())


if __name__ == "__main__":
    main()
