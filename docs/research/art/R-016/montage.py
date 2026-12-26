# 단계별 그림을 한 장(4×2)으로 모은다. 사용: python montage.py <입력폴더> <소품> <출력파일>
import sys, os, bpy, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C
d, prop, out = sys.argv[1], sys.argv[2], sys.argv[3]
imgs = []
for s in C.STAGES:
    im = bpy.data.images.load(os.path.join(d, f"{prop}_{s}.png"))
    w, h = im.size
    imgs.append(np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[..., :3])
h, w = imgs[0].shape[:2]
rows = [np.concatenate(imgs[i * 4:(i + 1) * 4], axis=1) for i in range(2)]
sheet = np.concatenate(rows, axis=0)
H, W = sheet.shape[:2]
a = np.ones((H, W, 4), dtype=np.float32); a[..., :3] = sheet
n = bpy.data.images.new("sheet", W, H, alpha=False)
n.pixels = a.ravel().tolist(); n.filepath_raw = out; n.file_format = 'PNG'; n.save()
print("saved", out, W, H)
