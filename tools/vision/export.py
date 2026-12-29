# python3 -I export.py model.tflite out.js : packs the EfficientNet-Lite0 body (Apache 2.0, from Google's MediaPipe model store) as 8-bit weights for js/vision/net.js
import sys, json, base64, numpy as np, tflite
b = open(sys.argv[1], 'rb').read(); m = tflite.Model.GetRootAs(b, 0); g = m.Subgraphs(0); names = {v: k for k, v in vars(tflite.BuiltinOperator).items() if isinstance(v, int)}
buf, ops, keep = bytearray(), [], {}
def put(a, kind):
    off = len(buf); buf.extend(a.tobytes()); buf.extend(b'\0' * (-len(buf) % 4)); return off
def arr(t): T = g.Tensors(t); return np.frombuffer(m.Buffers(T.Buffer()).DataAsNumpy().tobytes(), '<f4').reshape(T.ShapeAsNumpy())
for i in range(g.OperatorsLength()):
    o = g.Operators(i); c = m.OperatorCodes(o.OpcodeIndex()); n = names[max(c.BuiltinCode(), c.DeprecatedBuiltinCode())]; I = o.InputsAsNumpy().tolist(); out = o.Outputs(0)
    if n == 'AVERAGE_POOL_2D': break
    if n == 'ADD': ops.append(['a', I[0], I[1], out]); continue
    opt = tflite.Conv2DOptions() if n == 'CONV_2D' else tflite.DepthwiseConv2DOptions(); T = o.BuiltinOptions(); opt.Init(T.Bytes, T.Pos); W = arr(I[1]); bias = arr(I[2]); dw = n != 'CONV_2D'
    w = np.moveaxis(W[0], -1, 0) if dw else W; s = np.abs(w).reshape(w.shape[0], -1).max(1) / 127 + 1e-12; q = np.clip(np.round(w / s.reshape(-1, *([1] * (w.ndim - 1)))), -127, 127).astype(np.int8)
    ops.append(['d' if dw else 'c', I[0], out, w.shape[1], opt.StrideW(), w.shape[0], 1 if dw else w.shape[3], put(q, 0), put(s.astype('<f4'), 1), put(bias.astype('<f4'), 1), opt.FusedActivationFunction()])
json_ops = json.dumps(ops, separators=(',', ':')); print(len(ops), 'layers', len(buf), 'bytes', set(o[-1] for o in ops if o[0] != 'a'), 'padding', opt.Padding())
open(sys.argv[2], 'w').write('// EfficientNet-Lite0 image features, 8-bit weights. Copyright Google, Apache License 2.0. Made by tools/vision/export.py.\nexport const input = %d;\nexport const layers = %s;\nexport const weights = "%s";\n' % (g.Inputs(0), json_ops, base64.b64encode(bytes(buf)).decode()))
