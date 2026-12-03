"""
Helpers for scripts/capture-site-assets.mjs (needs Pillow: pip install pillow).

  python scripts/make-gif.py <frames dir> <out.gif>   build the tour GIF from NN-name-<ms>.png frames
  python scripts/make-gif.py --optimize <png> ...      losslessly shrink PNG files in place

The GIF uses one shared 256-color palette for every frame (smaller than a palette per frame) and no
dithering, which keeps flat UI colors clean. The time each frame is shown is the number at the end of
its file name, in milliseconds.
"""

import re
import sys
from pathlib import Path

from PIL import Image


def optimize(paths):
    for p in paths:
        path = Path(p)
        before = path.stat().st_size
        with Image.open(path) as im:
            im.load()
            im.save(path, optimize=True)
        print(f"{path.name}: {before // 1024} KB -> {path.stat().st_size // 1024} KB")


def build_gif(frames_dir, out):
    files = sorted(Path(frames_dir).glob("*.png"))
    if not files:
        sys.exit(f"No frames in {frames_dir}")
    durations = []
    for f in files:
        m = re.search(r"-(\d+)\.png$", f.name)
        durations.append(int(m.group(1)) if m else 1800)
    frames = [Image.open(f).convert("RGB") for f in files]

    # One palette for all frames: quantize a mosaic of them, then map every frame onto it.
    w, h = frames[0].size
    cols = 4
    rows = (len(frames) + cols - 1) // cols
    sheet = Image.new("RGB", (w * cols, h * rows))
    for i, im in enumerate(frames):
        sheet.paste(im, ((i % cols) * w, (i // cols) * h))
    palette = sheet.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    mapped = [im.quantize(palette=palette, dither=Image.Dither.NONE) for im in frames]

    mapped[0].save(
        out,
        save_all=True,
        append_images=mapped[1:],
        duration=durations,
        loop=0,
        optimize=False,
        disposal=1,
    )
    print(f"{Path(out).name}: {len(frames)} frames, {w}x{h}, {Path(out).stat().st_size // 1024} KB")


if __name__ == "__main__":
    args = sys.argv[1:]
    if args and args[0] == "--optimize":
        optimize(args[1:])
    elif len(args) == 2:
        build_gif(args[0], args[1])
    else:
        sys.exit(__doc__)
