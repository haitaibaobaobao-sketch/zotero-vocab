# -*- coding: utf-8 -*-
from PIL import Image, ImageDraw, ImageFont

S = 96
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([2, 2, S - 3, S - 3], radius=20, fill=(26, 127, 55, 255))
d.rounded_rectangle([2, 2, S - 3, S - 3], radius=20, outline=(80, 170, 105, 255), width=3)
f = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 54)
d.text((S / 2, S / 2 - 2), "词", font=f, anchor="mm", fill=(255, 255, 255, 255))
img.save(r"C:\Users\lolit\Desktop\陆寻\zotero-vocab\icon.png")
print("icon ok")
