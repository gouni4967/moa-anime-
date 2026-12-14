#!/bin/sh
# Run from an updated codex/manga-beta3 checkout. Keep the regular MOA project untouched.
set -eu
cd "$(git rev-parse --show-toplevel)"
test "$(git branch --show-current)" = codex/manga-beta3
git diff --quiet HEAD --
sudo -v
revision=$(git rev-parse HEAD)
dc() {
  sudo env MOA_GATEWAY_PORT=18796 MOA_IMAGE_OWNER=gouni4967 MOA_VERSION=manga-test \
    MOA_REVISION="$revision" MOA_MANGA_TRANSLATION=1 \
    docker compose --parallel 1 -p moa-manga-test -f compose.yaml "$@"
}
previous=$(dc ps -aq moa)
gateway=$(dc ps -aq moa-gateway)
if [ -z "$previous" ] || [ -z "$gateway" ]; then
  echo '기존 moa-manga-test 프로젝트를 찾지 못했습니다.' >&2
  exit 1
fi
for container in "$previous" "$gateway"; do
  directory=$(sudo docker inspect -f '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$container")
  test "$directory" = "$PWD" || { echo '테스트 컨테이너의 설치 경로가 다릅니다.' >&2; exit 1; }
done
image=ghcr.io/gouni4967/moa:manga-test
old=$(sudo docker inspect -f '{{.Image}}' "$previous")
sudo docker image tag "$old" "$image-previous"
dc build moa
dc run --no-deps --pull never --rm -T moa-gateway nginx -t
dc run --no-deps --pull never --rm -T moa /opt/moa-manga/bin/python -I -c '
import ctranslate2, sentencepiece, tesserocr
root = "/opt/moa-manga"
with tesserocr.PyTessBaseAPI(path=root, lang="jpn_vert+jpn", psm=tesserocr.PSM.AUTO):
    pass
sp = sentencepiece.SentencePieceProcessor(model_file=root + "/sentencepiece.bpe.model")
model = ctranslate2.Translator(root, device="cpu", compute_type="int8", intra_threads=2)
result = model.translate_batch([["__ja__", *sp.encode("おはようございます。", out_type=str), "</s>"]], target_prefix=[["__ko__"]])
assert any("가" <= c <= "힣" for c in sp.decode(result[0].hypotheses[0][1:]))
'
up() { dc up -d --no-deps --no-build --pull never --force-recreate --wait --wait-timeout 180 "$1"; }
if ! up moa; then
  echo '앱 상태 확인 실패. 이전 이미지로 복구합니다.' >&2
  sudo docker image tag "$old" "$image"
  up moa
  exit 1
fi
up moa-gateway
dc exec -T moa-gateway nginx -t
curl -fsS --retry 5 --retry-connrefused --max-time 10 -o /dev/null http://127.0.0.1:18796/
dc ps moa moa-gateway
echo "MOA 만화 테스트 서버 배포 완료 ($revision)"
