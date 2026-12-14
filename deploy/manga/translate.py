"""One local, bounded OCR and translation job. No remote inference or page files."""
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent


def bubbles(tsv, width, height):
    paragraphs = {}
    for row in tsv.splitlines():
        fields = row.split('\t', 11)
        if len(fields) != 12 or fields[0] != '5' or not fields[11].strip():
            continue
        x, y, w, h = map(int, fields[6:10])
        if not (0 <= x < x + w <= width and 0 <= y < y + h <= height):
            continue
        key = tuple(fields[2:4])
        paragraphs.setdefault(key, []).append((x, y, x+w, y+h, float(fields[10]), fields[11].strip()))

    result = []
    for words in paragraphs.values():
        text = ''.join(w[5] for w in words)
        if not re.search(r'[ぁ-ヿ一-龯]', text) or len(text) > 240:
            continue
        if sum(w[4] for w in words) / len(words) < 40:
            continue
        left, top = min(w[0] for w in words), min(w[1] for w in words)
        result.append(dict(original=text, x=left/width, y=top/height,
                           width=(max(w[2] for w in words)-left)/width,
                           height=(max(w[3] for w in words)-top)/height))
        if len(result) == 24:
            break
    return result


def translate(pixels, width, height):
    from tesserocr import PyTessBaseAPI, PSM
    if not (0 < width <= 1800 and 0 < height <= 2600 and len(pixels) == width * height):
        raise ValueError('invalid raster')
    with PyTessBaseAPI(path=str(ROOT), lang='jpn_vert+jpn', psm=PSM.AUTO) as api:
        api.SetImageBytes(pixels, width, height, 1, width)
        blocks = bubbles(api.GetTSVText(0), width, height)
    if not blocks:
        return []

    import ctranslate2
    import sentencepiece
    tokenizer = sentencepiece.SentencePieceProcessor(model_file=str(ROOT / 'sentencepiece.bpe.model'))
    model = ctranslate2.Translator(str(ROOT), device='cpu', compute_type='int8', intra_threads=2)
    inputs = [['__ja__', *tokenizer.encode(b['original'], out_type=str), '</s>'] for b in blocks]
    results = model.translate_batch(inputs, target_prefix=[['__ko__'] for _ in inputs],
                                    beam_size=2, max_batch_size=4, max_decoding_length=160,
                                    no_repeat_ngram_size=4)
    for block, result in zip(blocks, results):
        block['korean'] = tokenizer.decode(result.hypotheses[0][1:]).strip()
    return [b for b in blocks if b.get('korean')]


if __name__ == '__main__':
    print(json.dumps(translate(sys.stdin.buffer.read(1800*2600+1), int(sys.argv[1]), int(sys.argv[2]))))
