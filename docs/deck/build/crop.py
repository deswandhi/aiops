"""Crop the signed-in banner off raw captures and save them as JPEG deck assets."""
import os
import sys

from PIL import Image

src, dst = sys.argv[1], sys.argv[2]
for name in os.listdir(src):
    if name.endswith('.png'):
        image = Image.open(os.path.join(src, name)).convert('RGB')
        image.crop((0, 72, image.width, image.height)).save(os.path.join(dst, name[:-4] + '.jpg'), quality=90)
