"""Recreate the app icon PNGs with Pillow from the overview mockup's design."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageColor


OUTPUT = Path(__file__).resolve().parent / "icons"
PALE_PINK = "#f48b9d"
PLUM = "#49122e"
RED = "#d62238"
GRID = (
    (PALE_PINK, PALE_PINK, PALE_PINK, PALE_PINK),
    (PALE_PINK, PLUM, PLUM, PALE_PINK),
    (PALE_PINK, RED, RED, "#f66289"),
    (PALE_PINK, PALE_PINK, "#ffd1da", PALE_PINK),
)


def draw_icon(size):
    canvas_size = size * 3
    start = ImageColor.getrgb("#ff8aa8")
    end = ImageColor.getrgb("#d62238")
    gradient = [
        tuple(round(a + (b - a) * step / (2 * (canvas_size - 1))) for a, b in zip(start, end))
        for step in range(2 * canvas_size - 1)
    ]
    image = Image.new("RGB", (canvas_size, canvas_size))
    image.putdata([pixel for y in range(canvas_size) for pixel in gradient[y:y + canvas_size]])

    draw = ImageDraw.Draw(image)
    radius = canvas_size * 0.055
    for row, colors in enumerate(GRID):
        for column, color in enumerate(colors):
            x = canvas_size * (0.26 + 0.16 * column)
            y = canvas_size * (0.26 + 0.16 * row)
            draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color)

    return image.resize((size, size), Image.Resampling.LANCZOS)


if __name__ == "__main__":
    OUTPUT.mkdir(exist_ok=True)
    for filename, size in (("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)):
        draw_icon(size).save(OUTPUT / filename)
