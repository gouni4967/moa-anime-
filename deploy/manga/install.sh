#!/bin/sh
set -eu
cd /opt/moa-manga
python3 -m venv .
bin/pip install --no-cache-dir --only-binary=:all: ctranslate2==4.9.3 sentencepiece==0.2.3 tesserocr==2.13.0
model=https://huggingface.co/jncraton/m2m100_418M-ct2-int8/resolve/7c1b2620a4e58dacecbd8bf89cfd6da7eb9eb7b0
ocr=https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0
fetch() {
  curl --fail --silent --show-error --location --retry 3 --max-time 900 "$1/$2" -o "$2"
  echo "$3  $2" | sha256sum -c -
}
fetch "$model" model.bin d6703dd9f920ff896e45c3d97b490761bed5944937b90bbe6a7245f5652542d4
fetch "$model" config.json 4244772990e30069563e3ddfb4ad6dc95bdfd2ac3de667ea8858c9b0a8433fa8
fetch "$model" shared_vocabulary.json 7eb5d0ff184c6095c7c10f9911c0aea492250abd12854f9c3d787c64b1c6397e
fetch "$model" sentencepiece.bpe.model d8f7c76ed2a5e0822be39f0a4f95a55eb19c78f4593ce609e2edbc2aea4d380a
fetch "$ocr" jpn.traineddata 1f5de9236d2e85f5fdf4b3c500f2d4926f8d9449f28f5394472d9e8d83b91b4d
fetch "$ocr" jpn_vert.traineddata bf1e2640954691797e2dc14f38533e601b59ee37958698ae0f0b81dc6f09c71b
bin/python -I -c 'import ctranslate2, sentencepiece, tesserocr'
