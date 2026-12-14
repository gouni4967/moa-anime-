import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BookOpen } from 'lucide-react';
import type { MangaSchedule, MangaSerial } from '@moa/shared';
import { Button, ButtonLink, EmptyState, SegmentedControl, Spinner } from '../components/ui';
import { api, currentProfileId } from '../lib/api';
import { updateDays, useKoreanMangaTitle } from './MangaPage';

const days = [...updateDays, { value: 'other', label: '기타' }];

function SerialCard({ item, source }: { item: MangaSerial; source: string }) {
  const navigate = useNavigate();
  const ref = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);
  const { data: korean } = useKoreanMangaTitle(item.title, visible);
  useEffect(() => {
    if (!ref.current || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setVisible(true); observer.disconnect(); }
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const resolve = useMutation({
    mutationFn: () => api<{ q: string; workId?: string }>(
      source + '/resolve-serial?' + new URLSearchParams({ title: item.title }), { signal: AbortSignal.timeout(20_000) }),
  });
  const search = (q: string) => source + '?' + new URLSearchParams({ q });
  return <article className="manga-card">
    <button className="manga-card manga-serial" ref={ref} disabled={resolve.isPending}
      onClick={() => resolve.mutate(undefined, { onSuccess: ({ q, workId }) => {
        navigate(workId ? '/manga/works/' + workId : search(q));
      } })}>
      <span className="manga-work-cover">
        {item.poster ? <img loading="lazy" src={item.poster} alt="" /> : <BookOpen />}
      </span>
      <span className="manga-card-title" title={item.title}>{korean?.title ?? item.title}</span>
      {resolve.isPending && <span><Spinner size={16} /> 작품 찾는 중…</span>}
    </button>
    <a href={item.url} target="_blank" rel="noopener noreferrer" className="source-muted">
      {item.publisher} · {item.cadence ?? (item.day === 'other' ? '주기 미확인' : '공식 연재표')} ↗
    </a>
    {resolve.isError && <Link to={search(item.title)}>WeLoMa에서 직접 검색</Link>}
  </article>;
}

export function MangaSchedulePage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const today = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', weekday: 'short' }).format(new Date()).toLowerCase();
  const day = days.find(option => option.value === params.get('day'))?.value ?? today;
  const source = '/manga/sources/' + encodeURIComponent(id);
  const result = useQuery({
    queryKey: ['manga-schedule', currentProfileId(), id, day], retry: false, staleTime: 5 * 60_000,
    queryFn: ({ signal }) => api<MangaSchedule>(source + '/schedule?day=' + day, { signal }),
  });
  return <div className="page-pad">
    <header className="page-head"><h1>요일별 연재</h1><ButtonLink to="/manga" icon={<ArrowLeft size={16} />}>만화</ButtonLink></header>
    <p className="source-muted">점프+와 마가포케의 연재표예요. 작품을 선택하면 WeLoMa에서 찾아요.</p>
    <SegmentedControl className="manga-days" label="연재 요일" value={day} options={days} onChange={value => setParams({ day: value })} />
    {result.isPending && <p role="status">연재표를 불러오는 중…</p>}
    {result.isError && <EmptyState title="연재표를 불러오지 못했어요" action={<Button onClick={() => void result.refetch()}>다시 시도</Button>} />}
    {!!result.data?.unavailable.length && <p role="status">{result.data.unavailable.join(', ')} 연재표를 일시적으로 불러오지 못했어요.</p>}
    {result.data?.items.length === 0 && <EmptyState title="등록된 연재 작품이 없어요" />}
    <div className="grid">{result.data?.items.map(item => <SerialCard key={item.url} item={item} source={source} />)}</div>
  </div>;
}
