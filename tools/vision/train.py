# Trains the last layer of the part recogniser. python3 -I train.py model.tflite renders_dir photos_dir head.js
# renders_dir: <class>-*.jpg from render.mjs. photos_dir: Open Images photographs <id>.jpg; the ones listed in photos.json are parts, the rest count as "other".
import sys, os, glob, json, base64, numpy as np
from PIL import Image
from concurrent.futures import ProcessPoolExecutor
from sklearn.linear_model import LogisticRegression
def init(path):
    global net, inp, out
    from ai_edge_litert.interpreter import Interpreter
    net = Interpreter(path, num_threads=1, experimental_preserve_all_tensors=True); net.allocate_tensors(); inp = net.get_input_details()[0]['index']; out = [t['index'] for t in net.get_tensor_details() if t['shape'].tolist() == [1, 1280]][0]
def feature(job):
    path, crop = job; im = Image.open(path).convert('RGB'); w, h = im.size; s = int(min(w, h) * {0: 1, 2: .75}.get(crop, 1))
    if crop != 1: im = im.crop(((w - s) // 2, (h - s) // 2, (w + s) // 2, (h + s) // 2))
    net.set_tensor(inp, ((np.asarray(im.resize((224, 224), Image.BICUBIC), np.float32) - 127) / 128)[None]); net.invoke(); v = net.get_tensor(out)[0].copy(); return v / np.linalg.norm(v)
if __name__ == '__main__':
    model, renders, photos, target = sys.argv[1:]; real = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'photos.json'))); kind = {i: c for c, v in real.items() for i in v}
    rp = sorted(glob.glob(renders + '/*.jpg')); pp = sorted(glob.glob(photos + '/*.jpg')); name = lambda p: os.path.basename(p)[:-4]
    jobs = [(p, 1, name(p).split('-')[0], 1.) for p in rp] + [(p, c, kind[name(p)], 3.) for p in pp if name(p) in kind for c in (0, 1, 2)] + [(p, 0, 'other', .6) for p in pp if name(p) not in kind]
    with ProcessPoolExecutor(4, initializer=init, initargs=(model,)) as ex: X = np.stack(list(ex.map(feature, [j[:2] for j in jobs], chunksize=16)))
    y = np.array([j[2] for j in jobs]); w = np.array([j[3] for j in jobs]); photo = np.array([name(j[0]) if name(j[0]) in kind else '' for j in jobs]); fit = lambda m: LogisticRegression(C=8, max_iter=300).fit(X[m], y[m], sample_weight=w[m])
    ids = np.random.RandomState(0).permutation([i for i in kind if i in set(photo)]); hits = []
    for k in (0, 1): # two halves: judge every photograph with a model that never saw it
        test = set(ids[k::2]); m = fit(~np.isin(photo, list(test))); o = list(m.classes_).index('other')
        for i in test: P = m.predict_proba(X[photo == i][[0, 2]]).mean(0); P[o] = 0; t = m.classes_[np.argsort(-P)]; hits.append((t[0] == kind[i], kind[i] in t[:3]))
    print(len(hits), 'photographs, first guess and top three:', np.mean(hits, 0)); m = fit(y != ''); W = m.coef_; s = np.abs(W).max(1) / 127; q = np.round(W / s[:, None]).astype(np.int8); f = lambda v: json.dumps([float('%.5g' % x) for x in v])
    open(target, 'w').write('// Which part a picture shows. Trained on pictures made from the 3D parts of this app and on photographs from Open Images (CC BY 2.0). Made by tools/vision/train.py.\nexport const classes = %s;\nexport const scale = %s;\nexport const bias = %s;\nexport const head = "%s";\n' % (json.dumps(list(m.classes_)), f(s), f(m.intercept_), base64.b64encode(q.tobytes()).decode()))
