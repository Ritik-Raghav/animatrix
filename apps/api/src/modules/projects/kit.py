"""Render the channel's vector covers and stream a ZIP64 archive to stdout."""
import hashlib
import io
import json
import random
import sys
import zipfile

from PIL import Image, ImageColor, ImageDraw, ImageFont


def cover(spec):
    art = Image.new("RGB", (2560, 1440))
    draw = ImageDraw.Draw(art)
    sky = ImageColor.getrgb(spec["sky"])
    accent = ImageColor.getrgb(spec["accent"])
    for x in range(2560):
        strength = (x / 2560) ** 2
        draw.line((x, 0, x, 1440), tuple(int(a * .23 + b * strength * .55)
                                           for a, b in zip(sky, accent)))
    if spec.get("backdrop", "stars") == "stars":
        rng = random.Random(14)
        for _ in range(155):
            x, y = rng.randrange(1150, 2550), rng.randrange(1440)
            draw.ellipse((x, y, x+4, y+4), fill="white")
    for shape in spec["shapes"]:
        coords = shape["points"]
        points = [(1160 + round(x * 1.9), 34 + round(y * 1.8))
                  for x, y in zip(coords[::2], coords[1::2])]
        colour = shape["fill"]
        if shape["kind"] == "polygon" and len(points) >= 3:
            draw.polygon(points, fill=colour)
        else:
            (x, y), (u, v) = points[:2]
            fn = draw.ellipse if shape["kind"] == "oval" else draw.rectangle
            fn((min(x,u), min(y,v), max(x,u), max(y,v)), fill=colour)
    words = spec["words"].upper().split()
    font = ImageFont.truetype("DejaVuSans-Bold.ttf", 280)
    width = max(font.getlength(w) for w in words)
    font = font.font_variant(size=max(1, int(280 * min(1, 1030 / width)))) if width else font
    for i, word in enumerate(words):
        y = 705 + (i - (len(words)-1)/2) * font.size * 1.1
        draw.text((78, y), word, font=font, anchor="lm",
                  fill="#ffde71" if i == len(words)-1 and i else "white")
    out = io.BytesIO()
    art.resize((1280,720), Image.Resampling.LANCZOS).save(out, "JPEG", quality=94)
    return out.getvalue()


def main():
    spec = json.load(sys.stdin)
    if "cover" in spec:
        sys.stdout.buffer.write(cover(spec["cover"]))
        return
    hashes = {}
    with zipfile.ZipFile(sys.stdout.buffer, "w") as archive:
        def add(name, data):
            archive.writestr(name, data)
            hashes[name] = hashlib.sha256(data).hexdigest()
        for name, text in spec["files"].items():
            add(name, text.encode())
        for i, item in enumerate(spec["covers"]):
            add("thumbnail.jpg" if i == spec["index"] else f"alternates/cover-{i+1}.jpg", cover(item))
        digest = hashlib.sha256()
        with open(spec["master"], "rb") as src, archive.open("master.mp4", "w", force_zip64=True) as dest:
            while chunk := src.read(1024*1024):
                digest.update(chunk)
                dest.write(chunk)
        hashes["master.mp4"] = digest.hexdigest()
        archive.writestr("manifest.json", json.dumps({"sha256": hashes}, indent=2))


if __name__ == "__main__":
    main()
