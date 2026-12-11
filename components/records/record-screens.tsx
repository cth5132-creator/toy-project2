"use client";

import { useEffect, useState } from "react";

import { ScreenFrame } from "@/components/auth/account-screens";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import type {
  Leaderboard,
  LeaderboardEntry,
  Loaded,
  MyRecords,
  RecordsService,
} from "@/lib/records/types";
import { summarizePlays, trendBars } from "@/lib/records/trend";
import type { PlayRecord } from "@/lib/records/types";
import { cn } from "@/lib/utils";

type Load<T> =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: T };

// 화면을 열 때와 다시 시도할 때 불러온다. 불러오는 함수가 바뀌면 다시 불러온다.
function useLoad<T>(fetcher: () => Promise<Loaded<T>>, deps: unknown[]) {
  const [state, setState] = useState<Load<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    fetcher().then((r) => {
      if (!current) return;
      setState(r.ok ? { status: "ready", data: r.data } : { status: "error" });
    });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps가 다시 불러올 때를 정한다.
  }, [...deps, attempt]);

  return {
    state,
    reload: () => {
      setState({ status: "loading" });
      setAttempt((n) => n + 1);
    },
  };
}

function LoadingList({ rows }: { rows: number }) {
  return (
    <div
      role="status"
      aria-label="불러오는 중"
      className="grid gap-px overflow-hidden rounded-lg border"
    >
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-11 rounded-none" />
      ))}
    </div>
  );
}

function LoadError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <Alert variant="destructive">
      <AlertDescription className="grid justify-items-start gap-2">
        <span>{message}</span>
        <Button variant="outline" size="sm" onClick={onRetry}>
          다시 시도
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function EmptyState({
  title,
  description,
  onStart,
}: {
  title: string;
  description: string;
  onStart: () => void;
}) {
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="lg" onClick={onStart}>
          게임 시작
        </Button>
      </EmptyContent>
    </Empty>
  );
}

const accuracyText = (accuracy: number | null) =>
  accuracy === null ? "–" : `${accuracy}%`;

function RankRow({ entry }: { entry: LeaderboardEntry }) {
  return (
    <li
      aria-current={entry.isMe ? "true" : undefined}
      className={cn(
        "grid grid-cols-[2.25rem_1fr_auto_3.25rem] items-center gap-2 border-t px-3 py-2.5 text-[15px] first:border-t-0",
        entry.isMe && "bg-accent shadow-[inset_3px_0_0_var(--primary)]"
      )}
    >
      <span
        className={cn(
          "font-bold tabular-nums",
          entry.rank <= 3 ? "text-foreground" : "text-muted-foreground"
        )}
      >
        {entry.rank}
      </span>
      <span
        className={cn("truncate", entry.isMe && "font-bold")}
        title={entry.nickname}
      >
        {entry.nickname}
        {entry.isMe && " (나)"}
      </span>
      <span className="text-xs text-muted-foreground tabular-nums">
        정확도 {accuracyText(entry.accuracy)}
      </span>
      <span className="text-right font-bold tabular-nums">{entry.score}</span>
    </li>
  );
}

export function LeaderboardScreen({
  records,
  signedIn,
  canLogin,
  onBack,
  onLogin,
  onStart,
}: {
  records: () => RecordsService;
  signedIn: boolean;
  canLogin: boolean;
  onBack: () => void;
  onLogin: () => void;
  onStart: () => void;
}) {
  const { state, reload } = useLoad<Leaderboard>(
    () => records().leaderboard(signedIn),
    [signedIn]
  );

  return (
    <ScreenFrame
      title="순위표"
      description="플레이어별 최고 점수 상위 20명입니다. 점수가 같으면 정확도가 높은 쪽, 그다음은 먼저 달성한 쪽이 앞섭니다."
      onBack={onBack}
    >
      {state.status === "loading" && <LoadingList rows={6} />}
      {state.status === "error" && (
        <LoadError
          message="순위표를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."
          onRetry={reload}
        />
      )}
      {state.status === "ready" &&
        (state.data.top.length === 0 ? (
          <EmptyState
            title="아직 기록된 판이 없습니다"
            description="로그인하고 한 판을 끝내면 첫 기록이 여기에 올라갑니다."
            onStart={onStart}
          />
        ) : (
          <>
            <ol className="overflow-hidden rounded-lg border bg-card">
              {state.data.top.map((e) => (
                <RankRow key={e.rank} entry={e} />
              ))}
            </ol>
            {state.data.outside && (
              <div className="-mt-3 grid gap-0 overflow-hidden rounded-lg border bg-card">
                <div
                  role="separator"
                  className="bg-muted px-3 py-1 text-center text-xs text-muted-foreground"
                >
                  ···
                </div>
                <ol>
                  <RankRow entry={state.data.outside} />
                </ol>
              </div>
            )}
          </>
        ))}
      {!signedIn && canLogin && (
        <p className="text-center text-xs text-muted-foreground">
          로그인하면 내 점수가 이 순위표에 올라갑니다.{" "}
          <button
            type="button"
            className="font-semibold text-foreground underline underline-offset-3"
            onClick={onLogin}
          >
            로그인
          </button>
        </p>
      )}
    </ScreenFrame>
  );
}

const formatDay = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
};
const formatDateTime = (iso: string) => {
  const d = new Date(iso);
  const h = d.getHours();
  const period = h < 12 ? "오전" : "오후";
  const hour = h % 12 === 0 ? 12 : h % 12;
  const minute = String(d.getMinutes()).padStart(2, "0");
  return `${formatDay(iso)} ${period} ${hour}:${minute}`;
};

export function RecordsScreen({
  records,
  nickname,
  onBack,
  onLeaderboard,
  onStart,
}: {
  records: () => RecordsService;
  nickname: string;
  onBack: () => void;
  onLeaderboard: () => void;
  onStart: () => void;
}) {
  const { state, reload } = useLoad<MyRecords>(() => records().myRecords(), []);

  return (
    <ScreenFrame
      title="내 기록"
      description={`${nickname} 님의 최고 기록과 최근 플레이입니다.`}
      onBack={onBack}
    >
      {state.status === "loading" && <LoadingList rows={4} />}
      {state.status === "error" && (
        <LoadError
          message="기록을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."
          onRetry={reload}
        />
      )}
      {state.status === "ready" &&
        (state.data.plays.length === 0 ? (
          <EmptyState
            title="아직 저장된 판이 없습니다"
            description="로그인한 상태로 한 판을 끝내면 점수가 여기에 쌓입니다."
            onStart={onStart}
          />
        ) : (
          <>
            {state.data.best && (
              <Card role="group" aria-label="내 최고 기록">
                <CardContent className="grid gap-2.5">
                  <div className="flex items-baseline gap-1.5">
                    <strong className="text-5xl leading-none tabular-nums">
                      {state.data.best.score}
                    </strong>
                    <span>점 · 내 최고 기록</span>
                  </div>
                  <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-muted-foreground">
                    <span>
                      정확도{" "}
                      <b className="text-foreground tabular-nums">
                        {accuracyText(state.data.best.accuracy)}
                      </b>
                    </span>
                    <span>
                      전체{" "}
                      <b className="text-foreground tabular-nums">
                        {state.data.best.rank}위
                      </b>
                    </span>
                    <span>
                      {formatDay(state.data.best.achievedAt)}{" "}
                      달성
                    </span>
                  </div>
                  <Button variant="outline" size="lg" onClick={onLeaderboard}>
                    순위표 보기
                  </Button>
                </CardContent>
              </Card>
            )}
            <TrendSection plays={state.data.plays} bestId={state.data.best?.id ?? null} />
            <p className="text-sm font-semibold">
              최근 플레이{" "}
              <span className="font-normal text-muted-foreground">
                · 최근 20판
              </span>
            </p>
            <ol className="-mt-2 overflow-hidden rounded-lg border bg-card">
              {state.data.plays.map((p) => {
                const isBest = p.id === state.data.best?.id;
                return (
                  <li
                    key={p.id}
                    className={cn(
                      "grid grid-cols-[1fr_auto] gap-x-2 gap-y-0.5 border-t px-3 py-2.5 first:border-t-0",
                      isBest && "bg-accent shadow-[inset_3px_0_0_var(--primary)]"
                    )}
                  >
                    <span className="text-xs text-muted-foreground">
                      {formatDateTime(p.playedAt)}
                    </span>
                    <span className="text-right text-base font-bold tabular-nums">
                      {p.score}점
                    </span>
                    <span className="col-span-2 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                      정확도 {accuracyText(p.accuracy)} ·{" "}
                      {p.reason === "strikes" ? "시말서 3장" : "30초 종료"}
                      {isBest && <Badge variant="secondary">최고 기록</Badge>}
                    </span>
                  </li>
                );
              })}
            </ol>
          </>
        ))}
    </ScreenFrame>
  );
}

function TrendStat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md bg-muted px-1.5 py-1.5 text-center">
      <small className="block text-[11px] text-muted-foreground">{label}</small>
      <strong className="text-base tabular-nums">{children}</strong>
    </div>
  );
}

// 최근 판들의 점수 흐름(막대)과 요약. 지금 화면이 불러온 판만으로 계산한다.
function TrendSection({ plays, bestId }: { plays: PlayRecord[]; bestId: string | null }) {
  const summary = summarizePlays(plays);
  const bars = trendBars(plays);
  const scores = plays.map((p) => p.score);
  const description = `최근 ${plays.length}판의 점수 흐름. 가장 최근 ${plays[0].score}점, 이 중 최고 ${Math.max(...scores)}점.`;

  return (
    <section aria-label="최근 흐름" className="grid gap-2">
      <p className="text-sm font-semibold">
        최근 흐름{" "}
        <span className="font-normal text-muted-foreground">· 최근 {summary.count}판</span>
      </p>
      <div className="grid grid-cols-4 gap-1.5">
        <TrendStat label="판 수">{summary.count}</TrendStat>
        <TrendStat label="평균 점수">{summary.averageScore}</TrendStat>
        <TrendStat label="평균 정확도">
          {summary.averageAccuracy === null ? "–" : `${summary.averageAccuracy}%`}
        </TrendStat>
        <TrendStat label="시말서 종료">{summary.strikeEnds}</TrendStat>
      </div>
      {bars.length >= 2 && (
        <div className="grid gap-1">
          <div
            role="img"
            aria-label={description}
            className="flex h-24 items-end gap-0.5 rounded-lg border bg-card px-2 pt-2"
          >
            {bars.map((b) => (
              <div
                key={b.id}
                data-best={b.id === bestId ? "true" : undefined}
                style={{ height: `${b.ratio * 100}%` }}
                className={cn(
                  "min-w-0 flex-1 rounded-t-sm bg-muted-foreground/40",
                  b.id === bestId && "bg-primary"
                )}
              />
            ))}
          </div>
          <p className="flex justify-between text-xs text-muted-foreground">
            <span>오래된 판</span>
            <span>
              {bars.some((b) => b.id === bestId) && "진한 막대는 최고 기록 · "}가장 최근 {plays[0].score}점
            </span>
          </p>
        </div>
      )}
    </section>
  );
}
