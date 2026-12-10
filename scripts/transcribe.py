"""Prints the words of a 16 kHz mono WAV as JSON on stdout: [{"text","start","end"}], times in seconds.
Usage: python transcribe.py <model.bin> <audio.wav>   (the prompt, if any, is read from stdin)
       python transcribe.py --check   (only loads Whisper and exits: 0 when it is installed)
Everything else (model loading logs) goes to stderr, so stdout is only the JSON."""
import json
import sys

from pywhispercpp.model import Model


def main() -> None:
    if sys.argv[1:] == ["--check"]:
        return
    model_path, wav = sys.argv[1], sys.argv[2]
    prompt = sys.stdin.read()
    model = Model(model_path, print_progress=False, print_realtime=False, token_timestamps=True,
                  max_len=1, split_on_word=True, initial_prompt=prompt)
    words = []
    for seg in model.transcribe(wav):
        text = seg.text.strip()
        if text:
            # whisper.cpp times are centiseconds
            words.append({"text": text, "start": seg.t0 / 100, "end": seg.t1 / 100})
    sys.stdout.write(json.dumps(words))


if __name__ == "__main__":
    main()
