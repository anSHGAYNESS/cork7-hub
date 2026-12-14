"""Read the Cork7 minimap to steer toward the actual course line."""
import numpy as np
from PIL import Image

# minimap crop in a 1920x1007 screenshot
MX0, MY0, MX1, MY1 = 80, 560, 200, 780


def minimap_offset(path):
    """Return (offset -1..1, rider_x, target_x, confidence). Negative = steer left."""
    img = np.array(Image.open(path).convert("RGB"))
    crop = img[MY0:MY1, MX0:MX1]
    g = cv2_gray(crop)
    h, w = g.shape

    # rider dot: darkest blob (black ring) - threshold and find centroid
    dark = (g < 90).astype(np.uint8)
    ys, xs = np.nonzero(dark)
    if len(xs) < 5:
        return None, None, None, 0
    rx = float(np.median(xs)); ry = float(np.median(ys))

    # path: bright pixels (lighter than grey background), below the dot
    bright = (g > 195).astype(np.uint8)
    band = np.zeros_like(bright)
    y_start = int(ry + 6); y_end = min(h, int(ry + 70))
    band[y_start:y_end, :] = bright[y_start:y_end, :]
    # exclude the white center of the rider dot if still present
    ys2, xs2 = np.nonzero(band)
    if len(xs2) < 5:
        return None, rx, None, 0
    tx = float(np.median(xs2))
    off = np.clip((tx - rx) / (w * 0.35), -1, 1)
    return float(off), rx, tx, len(xs2)


def cv2_gray(rgb):
    return (rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114).astype(np.uint8)


def minimap_jump_distance(path):
    """Distance (px in crop) from rider dot to the nearest orange jump marker ahead."""
    img = np.array(Image.open(path).convert("RGB"))
    crop = img[MY0:MY1, MX0:MX1]
    r, g, b = crop[..., 0], crop[..., 1], crop[..., 2]
    orange = (r > 170) & (g > 100) & (g < 210) & (b < 130)
    g2 = cv2_gray(crop)
    dark = (g2 < 90)
    ys, xs = np.nonzero(dark)
    if len(xs) < 5:
        return None
    ry = float(np.median(ys))
    oy, ox = np.nonzero(orange)
    ahead = oy[oy > ry + 3]
    if len(ahead) == 0:
        return None
    return float(ahead.min() - ry)


if __name__ == "__main__":
    import sys
    print("offset", minimap_offset(sys.argv[1]))
    print("jump distance", minimap_jump_distance(sys.argv[1]))
