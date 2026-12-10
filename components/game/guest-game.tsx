"use client";

import { useEffect, useRef, useState } from "react";

import { LoginScreen, SignupScreen } from "@/components/auth/account-screens";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  advance,
  approvalRules,
  MAX_STRIKES,
  ROUND_MS,
  stamp,
  startRound,
  summarize,
  type Action,
  type ApprovalDocument,
  type Random,
  type Result,
} from "@/lib/game/round";
import { getBrowserAuth } from "@/lib/auth/browser";
import type { AuthService, AuthState } from "@/lib/auth/types";
import { cn } from "@/lib/utils";

type Screen = "start" | "play" | "result" | "login" | "signup";

export function GuestGame({
  random = Math.random,
  auth,
}: {
  random?: Random;
  auth?: AuthService;
}) {
  const [screen, setScreen] = useState<Screen>("start");
  const [result, setResult] = useState<Result | null>(null);
  const [authState, setAuthState] = useState<AuthState>({ status: "loading" });
  // 브라우저에서 처음 필요할 때 만든다. 서버 렌더링 중에는 부르지 않는다.
  const serviceRef = useRef<AuthService | null>(auth ?? null);
  const service = () => (serviceRef.current ??= getBrowserAuth());

  useEffect(() => {
    try {
      return service().watch(setAuthState);
    } catch {
      // Supabase 설정이 없어도 비로그인 플레이는 막지 않는다.
      queueMicrotask(() => setAuthState({ status: "unavailable" }));
    }
  }, []);
  // 한 판마다 key가 바뀌어 모든 값이 초기화된 새 판이 시작된다.
  const [roundKey, setRoundKey] = useState(0);

  function startNew() {
    setRoundKey((k) => k + 1);
    setScreen("play");
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-1 flex-col px-4 pt-4 select-none [touch-action:manipulation]">
      {screen === "start" && (
        <StartScreen
          authState={authState}
          onStart={startNew}
          onLogin={() => setScreen("login")}
          onLogout={() => service().signOut()}
        />
      )}
      {screen === "login" && (
        <LoginScreen
          onBack={() => setScreen("start")}
          onSignup={() => setScreen("signup")}
          onSubmit={async (email, password) => {
            const result = await service().signIn(email, password);
            if (result.ok) setScreen("start");
            return result;
          }}
        />
      )}
      {screen === "signup" && (
        <SignupScreen
          onBack={() => setScreen("start")}
          onLogin={() => setScreen("login")}
          onSubmit={async (input) => {
            const result = await service().signUp(input);
            if (result.ok) setScreen("start");
            return result;
          }}
        />
      )}
      {screen === "play" && (
        <PlayScreen
          key={roundKey}
          random={random}
          onEnd={(r) => {
            setResult(r);
            setScreen("result");
          }}
        />
      )}
      {screen === "result" && result && (
        <ResultScreen
          result={result}
          signedIn={authState.status === "signedIn"}
          canLogin={authState.status !== "unavailable"}
          onLogin={() => setScreen("login")}
          onRetry={startNew}
          onQuit={() => setScreen("start")}
        />
      )}
    </main>
  );
}

function StartScreen({
  authState,
  onStart,
  onLogin,
  onLogout,
}: {
  authState: AuthState;
  onStart: () => void;
  onLogin: () => void;
  onLogout: () => void;
}) {
  return (
    <div className="flex flex-1 flex-col gap-5 pt-2">
      <div className="flex min-h-9 items-center justify-end gap-2 text-sm">
        {authState.status === "signedOut" && (
          <Button variant="outline" size="sm" onClick={onLogin}>
            로그인
          </Button>
        )}
        {authState.status === "signedIn" && (
          <>
            <span className="text-muted-foreground">
              <b className="font-semibold text-foreground">
                {authState.nickname}
              </b>{" "}
              님
            </span>
            <Button variant="ghost" size="sm" onClick={onLogout}>
              로그아웃
            </Button>
          </>
        )}
      </div>
      <div className="grid justify-items-center gap-2.5 text-center">
        <div
          aria-hidden="true"
          className="flex size-24 -rotate-12 items-center justify-center rounded-full border-4 border-destructive text-2xl font-extrabold text-destructive"
        >
          決裁
        </div>
        <h1 className="mt-1.5 font-heading text-3xl font-bold tracking-tight">
          결재 도장 찍기
        </h1>
        <p className="text-[15px] leading-relaxed break-keep text-balance text-muted-foreground">
          쏟아지는 서류 더미 속에서 찍어도 되는 것만 골라 찍으세요. 잘못 찍으면
          시말서입니다.
        </p>
      </div>
      <ul className="grid list-disc gap-1.5 rounded-lg border p-4 pl-8 text-sm leading-relaxed">
        <li>
          <strong>60초</strong> 동안 서류가 한 장씩 나옵니다.
        </li>
        <li>
          위쪽 <strong>결재 규정</strong>에 맞으면 도장, 어긋나면 반려하세요.
        </li>
        <li>
          잘못 처리하면 시말서. <strong>3장</strong>이면 바로 끝납니다.
        </li>
      </ul>
      <div className="sticky bottom-0 mt-auto bg-background pt-2 pb-4">
        <Button size="lg" className="h-16 w-full text-xl" onClick={onStart}>
          게임 시작
        </Button>
      </div>
    </div>
  );
}

function formatKoreanDate(d: Date) {
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
}

function Stat({
  label,
  children,
  className,
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="rounded-md bg-muted px-2 py-1.5 text-center"
    >
      <small className="block text-[11px] text-muted-foreground" aria-hidden>
        {label}
      </small>
      <strong className={cn("text-lg tabular-nums", className)}>{children}</strong>
    </div>
  );
}

function strikeDots(strikes: number) {
  return "●".repeat(strikes) + "○".repeat(MAX_STRIKES - strikes);
}

function PlayScreen({
  random,
  onEnd,
}: {
  random: Random;
  onEnd: (result: Result) => void;
}) {
  const [round, setRound] = useState(() =>
    startRound(performance.now(), random, new Date())
  );
  const [now, setNow] = useState(round.startedAt);

  useEffect(() => {
    let frame = 0;
    const loop = () => {
      const t = performance.now();
      setNow(t);
      setRound((r) => advance(r, t));
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);

  const over = round.over;
  useEffect(() => {
    if (over) onEnd(summarize(round));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 종료 순간에 한 번만 결과를 넘긴다.
  }, [over]);

  function handle(action: Action) {
    setRound((r) => stamp(r, action, performance.now()));
  }

  const left = Math.min(
    60,
    Math.max(0, Math.ceil((ROUND_MS - (now - round.startedAt)) / 1000))
  );
  const rules = approvalRules(round.stage, round.today);
  const { feedback } = round;
  const timeLeft = feedback
    ? 0
    : Math.max(0, 1 - (now - round.docShownAt) / round.doc.limitMs);

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="grid grid-cols-4 gap-1.5">
        <Stat label="남은 시간">{left}</Stat>
        <Stat label="단계">{round.stage + 1}</Stat>
        <Stat label="점수">{round.score}</Stat>
        <Stat label="시말서" className="tracking-widest text-destructive">
          {strikeDots(round.strikes)}
        </Stat>
      </div>

      <section className="rounded-lg border px-3 py-2 text-[13px]">
        <h3 className="mb-1 text-xs font-semibold text-muted-foreground">
          결재 규정
        </h3>
        <ol className="grid list-decimal gap-0.5 pl-[18px]">
          {rules.map((text, i) => (
            <li
              key={i}
              className={cn(
                i === round.stage &&
                  i > 0 &&
                  "animate-[rule-flash_1.2s] font-bold"
              )}
            >
              {text}
            </li>
          ))}
        </ol>
      </section>

      <div className="relative flex min-h-[260px] flex-1 items-center justify-center">
        <DocumentView
          doc={round.doc}
          stamped={round.stamped}
          timeLeft={timeLeft}
          dimmed={feedback?.kind === "miss"}
        />
      </div>

      <div
        role="status"
        aria-live="polite"
        className={cn(
          "min-h-10 rounded-md px-3 py-2 text-center text-sm",
          feedback?.kind === "good" && "bg-muted",
          feedback?.kind === "bad" &&
            "bg-destructive/10 font-semibold text-destructive",
          feedback?.kind === "miss" && "bg-muted text-muted-foreground"
        )}
      >
        {feedback?.text}
      </div>

      <div className="sticky bottom-0 grid grid-cols-2 gap-2.5 bg-background pt-1 pb-4">
        <Button
          variant="destructive"
          className="h-16 text-xl"
          onClick={() => handle("reject")}
        >
          반려
        </Button>
        <Button className="h-16 text-xl" onClick={() => handle("approve")}>
          도장
        </Button>
      </div>
    </div>
  );
}

function DocumentView({
  doc,
  stamped,
  timeLeft,
  dimmed,
}: {
  doc: ApprovalDocument;
  stamped: Action | null;
  timeLeft: number;
  dimmed: boolean;
}) {
  return (
    <article
      className={cn(
        "relative w-full rounded-lg border bg-card px-4 pt-3.5 pb-3 text-card-foreground shadow-lg transition-opacity",
        dimmed && "opacity-40"
      )}
    >
      <h4 className="mb-2.5 text-center text-[17px] font-semibold tracking-wide">
        {doc.title}
      </h4>
      <dl className="grid grid-cols-[64px_1fr] gap-x-2 gap-y-1.5 text-sm">
        <dt className="text-muted-foreground">기안자</dt>
        <dd className="tabular-nums">{doc.drafter}</dd>
        <dt className="text-muted-foreground">금액</dt>
        <dd className="tabular-nums">{doc.amount.toLocaleString("ko-KR")}원</dd>
        <dt className="text-muted-foreground">작성일</dt>
        <dd className="tabular-nums">{formatKoreanDate(doc.writtenOn)}</dd>
        <dt className="text-muted-foreground">수신처</dt>
        <dd>{doc.recipient}</dd>
      </dl>
      <div className="mt-3 flex items-center justify-end gap-2 text-[13px] text-muted-foreground">
        담당자 서명
        <span className="h-[30px] min-w-[72px] border-b text-center font-serif text-base text-foreground italic">
          {doc.signature}
        </span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full bg-primary"
          style={{ width: `${timeLeft * 100}%` }}
        />
      </div>
      {stamped && (
        <div
          role="img"
          aria-label={stamped === "approve" ? "도장 찍힘" : "반려 찍힘"}
          className={cn(
            "pointer-events-none absolute top-[40%] left-1/2 flex -translate-x-1/2 -translate-y-1/2 -rotate-[14deg] items-center justify-center border-4 text-2xl font-extrabold opacity-85",
            stamped === "approve"
              ? "size-28 rounded-full border-destructive text-destructive"
              : "h-14 w-32 rounded-lg border-foreground text-foreground"
          )}
        >
          {stamped === "approve" ? "決裁" : "반려"}
        </div>
      )}
    </article>
  );
}

function ResultScreen({
  result,
  signedIn,
  canLogin,
  onLogin,
  onRetry,
  onQuit,
}: {
  result: Result;
  signedIn: boolean;
  canLogin: boolean;
  onLogin: () => void;
  onRetry: () => void;
  onQuit: () => void;
}) {
  const [rankOpen, setRankOpen] = useState(false);
  const byStrikes = result.reason === "strikes";

  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <p
        className={cn(
          "text-center text-sm text-muted-foreground",
          byStrikes && "font-semibold text-destructive"
        )}
      >
        {byStrikes ? "시말서 3장 — 즉시 종료" : "60초 종료"}
      </p>
      <div
        role="group"
        aria-label="최종 점수"
        className="flex flex-wrap items-baseline justify-center gap-1 text-center"
      >
        <small className="basis-full text-[13px] text-muted-foreground" aria-hidden>
          최종 점수
        </small>
        <strong className="text-6xl leading-none tabular-nums">
          {result.score}
        </strong>
        <span>점</span>
      </div>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border">
        <Summary label="정확도">
          {result.accuracy === null ? "–" : `${result.accuracy}%`}
        </Summary>
        <Summary label="올바른 처리">
          {`${result.correct} / ${result.handled}장`}
        </Summary>
        <Summary label="시말서">{strikeDots(result.strikes)}</Summary>
        <Summary label="놓친 서류">{`${result.missed}장`}</Summary>
      </dl>
      {!signedIn && (
        <p className="text-center text-xs text-muted-foreground">
          로그인하지 않은 플레이는 기록되지 않습니다.{" "}
          {canLogin && (
            <button
              type="button"
              className="font-semibold text-foreground underline underline-offset-3"
              onClick={onLogin}
            >
              로그인
            </button>
          )}
        </p>
      )}
      <div className="sticky bottom-0 mt-auto grid gap-2 bg-background pt-2 pb-4">
        <Button className="h-16 text-xl" onClick={onRetry}>
          한 판 더
        </Button>
        <Button
          variant="outline"
          className="h-16 text-xl"
          onClick={() => setRankOpen(true)}
        >
          랭킹 확인
        </Button>
        <Button variant="ghost" onClick={onQuit}>
          그만하기
        </Button>
      </div>

      <Dialog open={rankOpen} onOpenChange={setRankOpen}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>순위표 준비 중</DialogTitle>
            <DialogDescription>
              전체 순위표와 내 기록은 로그인 기능과 함께 열릴 예정입니다.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button onClick={() => setRankOpen(false)}>확인</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Summary({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className="bg-card px-3 py-2.5">
      <dt className="text-xs text-muted-foreground" aria-hidden>
        {label}
      </dt>
      <dd className="mt-0.5 text-lg font-semibold tabular-nums">{children}</dd>
    </div>
  );
}
