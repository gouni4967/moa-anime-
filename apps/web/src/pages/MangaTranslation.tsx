import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { MangaBubble } from '@moa/shared';
import { Button, Spinner } from '../components/ui';
import { api, ApiError } from '../lib/api';

function failure(error: Error) {
  if (error instanceof ApiError) {
    if (error.code === 'manga-translation-busy') return '다른 페이지를 번역하고 있어요. 잠시 후 다시 시도하세요.';
    if (error.code === 'manga-page-expired') return '페이지 정보가 변경됐어요. 새로고침해 주세요.';
  }
  return '이 페이지를 번역하지 못했어요. 잠시 후 다시 시도하세요.';
}

export function TranslatedPage({ chapter, src, index }: { chapter: string; src: string; index: number }) {
  const [show, setShow] = useState(true);
  const translation = useMutation({
    mutationFn: () => api<MangaBubble[]>('/manga/chapters/' + encodeURIComponent(chapter) + '/translate', {
      method: 'POST', body: { index, image: src }, signal: AbortSignal.timeout(130_000),
    }),
  });
  const blocks = translation.data;
  return <section aria-label={`${index + 1}페이지`}>
    <div className="manga-translation-bar">
      {blocks ? blocks.length ? <Button onClick={() => setShow(!show)}>{show ? '원문 보기' : '번역 보기'}</Button>
        : <span role="status">읽을 수 있는 일본어 대사를 찾지 못했어요.</span>
        : <Button disabled={translation.isPending} icon={translation.isPending && <Spinner size={16} />}
          onClick={() => translation.mutate()}>{translation.isPending ? '번역 중…' : `${index + 1}페이지 번역`}</Button>}
      {translation.error && <span role="alert">{failure(translation.error)}</span>}
    </div>
    <div className="manga-sheet">
      <img src={src} alt={`${index + 1}페이지`} loading={index === 0 ? 'eager' : 'lazy'} />
      {show && blocks?.map((block, i) => {
        const width = Math.max(0.14, Math.min(0.48, block.width + 0.04));
        const left = Math.max(0, Math.min(1 - width, block.x + (block.width - width) / 2));
        return <span key={i} className="manga-bubble" title={block.original} style={{
          left: left * 100 + '%', top: block.y * 100 + '%', width: width * 100 + '%',
          maxHeight: (1 - block.y) * 100 + '%',
        }}>{block.korean}</span>;
      })}
    </div>
    {show && !!blocks?.length && <details className="manga-transcript"><summary>대사 전체 보기</summary>
      {blocks.map((block, i) => <p key={i}><span lang="ja">{block.original}</span><br />{block.korean}</p>)}
    </details>}
  </section>;
}
