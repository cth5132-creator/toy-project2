"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { LoginScreen, NicknameScreen, SignupScreen } from "@/components/auth/account-screens";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LeaderboardScreen, RecordsScreen } from "@/components/records/record-screens";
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
  type RuleKey,
  type Result,
} from "@/lib/game/round";
import { getBrowserAuth } from "@/lib/auth/browser";
import type { AuthService, AuthState } from "@/lib/auth/types";
import { getBrowserRecords } from "@/lib/records/browser";
import type { RecordsService } from "@/lib/records/types";
import { getBrowserSound } from "@/lib/sound/browser";
import { readSoundOn, writeSoundOn } from "@/lib/sound/preference";
import type { SoundPlayer } from "@/lib/sound/types";
import { getBrowserSharer } from "@/lib/share/browser";
import { shareText, type ShareOutcome, type Sharer } from "@/lib/share/share";
import { getBrowserHaptics } from "@/lib/haptics/browser";
import { readVibrationOn, writeVibrationOn } from "@/lib/haptics/preference";
import type { HapticName, Haptics } from "@/lib/haptics/types";
import { cn } from "@/lib/utils";

type Screen =
  | "start"
  | "play"
  | "result"
  | "login"
  | "signup"
  | "nickname"
  | "leaderboard"
  | "records";

// 결과 화면의 저장 상태. 결과 화면을 떠났다 돌아와도 유지된다.
type SaveState =
  | { status: "idle" }
  | { status: "saving" }
  | { status: "saved"; previousBest: number | null }
  | { status: "failed" };

// crypto.randomUUID는 보안 컨텍스트(https, localhost)에서만 있어, 아니면 직접 만든다.
function makeId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function GuestGame({
  random = Math.random,
  auth,
  records,
  newId = makeId,
  sound,
  haptics,
  sharer,
}: {
  random?: Random;
  auth?: AuthService;
  records?: RecordsService;
  newId?: () => string;
  sound?: SoundPlayer;
  haptics?: Haptics;
  sharer?: Sharer;
}) {
  const [screen, setScreen] = useState<Screen>("start");
  const screenRef = useRef<Screen>("start");
  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);
  const [result, setResult] = useState<Result | null>(null);
  const [authState, setAuthState] = useState<AuthState>({ status: "loading" });
  // 브라우저에서 처음 필요할 때 만든다. 서버 렌더링 중에는 부르지 않는다.
  const serviceRef = useRef<AuthService | null>(auth ?? null);
  const service = () => (serviceRef.current ??= getBrowserAuth());
  const recordsRef = useRef<RecordsService | null>(records ?? null);
  const recordsService = () => (recordsRef.current ??= getBrowserRecords());
  const [save, setSave] = useState<SaveState>({ status: "idle" });
  // 저장 중인 판. 다시 시도하면 같은 id로 보내 한 판이 두 번 저장되지 않게 한다.
  const pendingRef = useRef<{ id: string; result: Result } | null>(null);
  // 순위표와 내 기록의 [돌아가기]가 돌아갈 화면.
  const [origin, setOrigin] = useState<"start" | "result">("start");

  // 효과음. 켜짐 여부는 브라우저에 기억된 값이 있을 때만 읽는다.
  const [soundOn, setSoundOn] = useState(true);
  const soundOnRef = useRef(true);
  const rawSound = () => sound ?? getBrowserSound();
  const player = useMemo<SoundPlayer>(
    () => ({
      unlock: () => (sound ?? getBrowserSound()).unlock(),
      play: (name, delay) => {
        if (soundOnRef.current) (sound ?? getBrowserSound()).play(name, delay);
      },
      tick: (high) => {
        if (soundOnRef.current) (sound ?? getBrowserSound()).tick(high);
      },
    }),
    [sound]
  );
  // 공유. 시트도 복사도 쓸 수 없으면 버튼이 보이지 않는다.
  const [canShare, setCanShare] = useState(false);
  const shareService = () => sharer ?? getBrowserSharer();
  useEffect(() => {
    const can = (sharer ?? getBrowserSharer()).available();
    queueMicrotask(() => setCanShare(can));
  }, [sharer]);

  // 진동. 낼 수 없는 기기에서는 버튼도 보이지 않는다.
  const [canVibrate, setCanVibrate] = useState(false);
  const [vibrationOn, setVibrationOn] = useState(true);
  const vibrationOnRef = useRef(true);
  const vibrate = useMemo(
    () => (name: HapticName) => {
      if (vibrationOnRef.current) (haptics ?? getBrowserHaptics()).vibrate(name);
    },
    [haptics]
  );
  useEffect(() => {
    const on = readVibrationOn();
    vibrationOnRef.current = on;
    const can = (haptics ?? getBrowserHaptics()).supported();
    queueMicrotask(() => {
      setVibrationOn(on);
      setCanVibrate(can);
    });
  }, [haptics]);

  function toggleVibration() {
    const next = !vibrationOn;
    vibrationOnRef.current = next;
    setVibrationOn(next);
    writeVibrationOn(next);
    if (next) (haptics ?? getBrowserHaptics()).vibrate("enable");
  }

  useEffect(() => {
    const on = readSoundOn();
    soundOnRef.current = on;
    queueMicrotask(() => setSoundOn(on));
  }, []);

  function toggleSound() {
    const next = !soundOn;
    soundOnRef.current = next;
    setSoundOn(next);
    writeSoundOn(next);
    if (next) {
      rawSound().unlock();
      rawSound().play("enable");
    }
  }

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
    player.unlock();
    pendingRef.current = null;
    setSave({ status: "idle" });
    setRoundKey((k) => k + 1);
    setScreen("play");
  }

  function quit() {
    pendingRef.current = null;
    setSave({ status: "idle" });
    setScreen("start");
  }

  function persist() {
    const pending = pendingRef.current;
    if (!pending) return;
    setSave({ status: "saving" });
    let outcome;
    try {
      const { score, correct, handled, strikes, missed, reason } = pending.result;
      outcome = recordsService().save({
        id: pending.id,
        score,
        correct,
        handled,
        strikes,
        missed,
        reason,
      });
    } catch {
      outcome = Promise.resolve({ ok: false as const });
    }
    outcome.then((r) => {
      // 그사이 다른 판이 시작되었거나 결과 화면을 떠났으면 무시한다.
      if (pendingRef.current?.id !== pending.id) return;
      setSave(r.ok ? { status: "saved", previousBest: r.previousBest } : { status: "failed" });
      if (
        r.ok &&
        r.previousBest !== null &&
        pending.result.score > r.previousBest &&
        screenRef.current === "result"
      ) {
        player.play("record");
      }
    });
  }

  function open(target: "leaderboard" | "records") {
    setOrigin(screen === "result" ? "result" : "start");
    setScreen(target);
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-1 flex-col px-4 pt-4 select-none [touch-action:manipulation]">
      {screen === "start" && (
        <StartScreen
          authState={authState}
          onStart={startNew}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          canVibrate={canVibrate}
          vibrationOn={vibrationOn}
          onToggleVibration={toggleVibration}
          onLogin={() => setScreen("login")}
          onLogout={() => service().signOut()}
          onLeaderboard={() => open("leaderboard")}
          onRecords={() => open("records")}
          onNickname={() => setScreen("nickname")}
        />
      )}
      {screen === "nickname" && authState.status === "signedIn" && (
        <NicknameScreen
          current={authState.nickname}
          onBack={() => setScreen("start")}
          onSubmit={async (nickname) => {
            const result = await service().changeNickname(nickname);
            if (result.ok) {
              setAuthState({ status: "signedIn", nickname: result.nickname });
              setScreen("start");
            }
            return result;
          }}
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
          sound={player}
          vibrate={vibrate}
          soundOn={soundOn}
          onToggleSound={toggleSound}
          canVibrate={canVibrate}
          vibrationOn={vibrationOn}
          onToggleVibration={toggleVibration}
          onEnd={(r) => {
            player.play("end");
            // 시말서 3장으로 끝날 때는 그 순간의 시말서 진동만 난다.
            if (r.reason !== "strikes") vibrate("end");
            setResult(r);
            setScreen("result");
            if (authState.status === "signedIn") {
              pendingRef.current = { id: newId(), result: r };
              persist();
            }
          }}
        />
      )}
      {screen === "result" && result && (
        <ResultScreen
          result={result}
          signedIn={authState.status === "signedIn"}
          canLogin={authState.status !== "unavailable"}
          canShare={canShare}
          onShare={() =>
            shareService().share(shareText(result, `${window.location.origin}/`))
          }
          onLogin={() => setScreen("login")}
          save={save}
          onRetrySave={persist}
          onLeaderboard={() => open("leaderboard")}
          onRetry={startNew}
          onQuit={quit}
        />
      )}
      {screen === "leaderboard" && (
        <LeaderboardScreen
          records={recordsService}
          signedIn={authState.status === "signedIn"}
          canLogin={authState.status !== "unavailable"}
          onBack={() => setScreen(origin === "result" && result ? "result" : "start")}
          onLogin={() => setScreen("login")}
          onStart={startNew}
        />
      )}
      {screen === "records" && authState.status === "signedIn" && (
        <RecordsScreen
          records={recordsService}
          nickname={authState.nickname}
          onBack={() => setScreen(origin === "result" && result ? "result" : "start")}
          onLeaderboard={() => open("leaderboard")}
          onStart={startNew}
        />
      )}
    </main>
  );
}

type Toggles = {
  soundOn: boolean;
  onToggleSound: () => void;
  canVibrate: boolean;
  vibrationOn: boolean;
  onToggleVibration: () => void;
};

function Toggle({
  label,
  on,
  action,
  onToggle,
}: {
  label: string;
  on: boolean;
  action: string;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center gap-1">
      <span>
        {label} {on ? "켜짐" : "꺼짐"}
      </span>
      <Button variant="ghost" size="sm" onClick={onToggle}>
        {action} {on ? "끄기" : "켜기"}
      </Button>
    </div>
  );
}

// 효과음과 진동 켜기·끄기. 진동은 낼 수 있는 기기에서만 보인다.
function SoundToggle({
  soundOn,
  onToggleSound,
  canVibrate,
  vibrationOn,
  onToggleVibration,
}: Toggles) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-x-3 text-xs text-muted-foreground">
      <Toggle label="효과음" on={soundOn} action="소리" onToggle={onToggleSound} />
      {canVibrate && (
        <Toggle label="진동" on={vibrationOn} action="진동" onToggle={onToggleVibration} />
      )}
    </div>
  );
}

function StartScreen({
  authState,
  soundOn,
  onToggleSound,
  canVibrate,
  vibrationOn,
  onToggleVibration,
  onStart,
  onLogin,
  onLogout,
  onLeaderboard,
  onRecords,
  onNickname,
}: Toggles & {
  authState: AuthState;
  onStart: () => void;
  onLogin: () => void;
  onLogout: () => void;
  onLeaderboard: () => void;
  onRecords: () => void;
  onNickname: () => void;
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
            <Button variant="ghost" size="sm" onClick={onNickname}>
              닉네임 변경
            </Button>
            <Button variant="ghost" size="sm" onClick={onLogout}>
              로그아웃
            </Button>
          </>
        )}
      </div>
      <SoundToggle
        soundOn={soundOn}
        onToggleSound={onToggleSound}
        canVibrate={canVibrate}
        vibrationOn={vibrationOn}
        onToggleVibration={onToggleVibration}
      />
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
          <strong>30초</strong> 동안 서류가 한 장씩 나옵니다.
        </li>
        <li>
          위쪽 <strong>결재 규정</strong>에 맞으면 도장, 어긋나면 반려하세요.
        </li>
        <li>
          잘못 처리하면 시말서. <strong>3장</strong>이면 바로 끝납니다.
        </li>
      </ul>
      <div className="sticky bottom-0 mt-auto grid gap-2 bg-background pt-2 pb-4">
        <Button size="lg" className="h-16 w-full text-xl" onClick={onStart}>
          게임 시작
        </Button>
        {authState.status === "signedIn" ? (
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="lg" className="h-12" onClick={onLeaderboard}>
              순위표
            </Button>
            <Button variant="outline" size="lg" className="h-12" onClick={onRecords}>
              내 기록
            </Button>
          </div>
        ) : (
          <Button variant="outline" size="lg" className="h-12 w-full" onClick={onLeaderboard}>
            순위표
          </Button>
        )}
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
  sound,
  vibrate,
  soundOn,
  onToggleSound,
  canVibrate,
  vibrationOn,
  onToggleVibration,
  onEnd,
}: Toggles & {
  random: Random;
  sound: SoundPlayer;
  vibrate: (name: HapticName) => void;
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

  // 판정이 새로 생길 때: 도장·반려 소리 직후에 판정 소리를 잇는다.
  const lastFeedback = useRef<unknown>(null);
  useEffect(() => {
    const f = round.feedback;
    if (!f || f === lastFeedback.current) return;
    lastFeedback.current = f;
    if (f.kind === "miss") {
      sound.play("miss");
      return;
    }
    sound.play(round.stamped === "reject" ? "reject" : "stamp");
    sound.play(f.kind === "good" ? "good" : "bad", 0.09);
    vibrate(f.kind === "good" ? "tap" : "bad");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 판정 객체가 바뀔 때만 소리를 낸다.
  }, [round.feedback]);

  const lastStage = useRef(round.stage);
  useEffect(() => {
    if (round.stage > lastStage.current) sound.play("stage");
    lastStage.current = round.stage;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 단계가 오를 때만 소리를 낸다.
  }, [round.stage]);

  function handle(action: Action) {
    setRound((r) => stamp(r, action, performance.now()));
  }

  const left = Math.min(
    30,
    Math.max(0, Math.ceil((ROUND_MS - (now - round.startedAt)) / 1000))
  );
  // 남은 시간이 5초 이하로 줄면 숫자가 바뀔 때마다 째깍, 3초 이하는 한 옥타브 높게.
  useEffect(() => {
    if (over || left < 1 || left > 5 || document.hidden) return;
    sound.tick(left <= 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 남은 초가 바뀔 때만 소리를 낸다.
  }, [left]);

  const rules = approvalRules(round.stage, round.today, round.rules);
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
      <SoundToggle
        soundOn={soundOn}
        onToggleSound={onToggleSound}
        canVibrate={canVibrate}
        vibrationOn={vibrationOn}
        onToggleVibration={onToggleVibration}
      />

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
          rules={round.rules}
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
  rules,
  stamped,
  timeLeft,
  dimmed,
}: {
  doc: ApprovalDocument;
  rules: RuleKey[];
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
        {rules.includes("docNo") && (
          <>
            <dt className="text-muted-foreground">문서번호</dt>
            <dd className="tabular-nums">{doc.docNo ?? "없음"}</dd>
          </>
        )}
        {rules.includes("attach") && (
          <>
            <dt className="text-muted-foreground">첨부</dt>
            <dd className="tabular-nums">{doc.attachments}건</dd>
          </>
        )}
        {rules.includes("approver") && (
          <>
            <dt className="text-muted-foreground">팀장 확인</dt>
            <dd>{doc.approved ? "확인됨" : "없음"}</dd>
          </>
        )}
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
  canShare,
  onShare,
  onLogin,
  save,
  onRetrySave,
  onLeaderboard,
  onRetry,
  onQuit,
}: {
  result: Result;
  signedIn: boolean;
  canLogin: boolean;
  canShare: boolean;
  onShare: () => Promise<ShareOutcome>;
  onLogin: () => void;
  save: SaveState;
  onRetrySave: () => void;
  onLeaderboard: () => void;
  onRetry: () => void;
  onQuit: () => void;
}) {
  const byStrikes = result.reason === "strikes";
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
  }, []);

  // 공유 시트가 열려 있는 동안 다시 누르면 시트가 거절해 복사로 넘어가므로 무시한다.
  const sharing = useRef(false);
  async function handleShare() {
    if (sharing.current) return;
    sharing.current = true;
    const outcome = await onShare().finally(() => {
      sharing.current = false;
    });
    if (outcome !== "copied") return;
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-1 flex-col gap-5 pt-6">
      <p
        className={cn(
          "text-center text-sm text-muted-foreground",
          byStrikes && "font-semibold text-destructive"
        )}
      >
        {byStrikes ? "시말서 3장 — 즉시 종료" : "30초 종료"}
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
      {signedIn && <SaveStatus save={save} score={result.score} onRetry={onRetrySave} />}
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
      {canShare && (
        <div className="grid justify-items-center gap-1">
          <Button variant="outline" className="h-12 w-full text-base" onClick={handleShare}>
            점수 공유하기
          </Button>
          <p role="status" className="min-h-4 text-xs text-muted-foreground">
            {copied && "복사했어요"}
          </p>
        </div>
      )}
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
          onClick={onLeaderboard}
        >
          순위표
        </Button>
        <Button variant="ghost" onClick={onQuit}>
          그만하기
        </Button>
      </div>
    </div>
  );
}

function SaveStatus({
  save,
  score,
  onRetry,
}: {
  save: SaveState;
  score: number;
  onRetry: () => void;
}) {
  if (save.status === "failed") {
    return (
      <Alert variant="destructive">
        <AlertDescription className="grid justify-items-start gap-2">
          <span>기록을 저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.</span>
          <Button variant="outline" size="sm" onClick={onRetry}>
            다시 시도
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  const base = "flex min-h-7 items-center justify-center gap-2 text-sm text-muted-foreground";
  if (save.status === "saved") {
    const improved = save.previousBest !== null && score > save.previousBest;
    return (
      <p role="status" className={base}>
        {improved ? (
          <>
            <Badge>최고 기록 갱신</Badge>
            <b className="font-semibold text-foreground">
              이전 최고 {save.previousBest}점
            </b>
          </>
        ) : (
          <b className="font-semibold text-foreground">기록에 저장했어요</b>
        )}
      </p>
    );
  }
  return (
    <p role="status" className={base}>
      {save.status === "saving" && (
        <>
          <span
            aria-hidden="true"
            className="size-3.5 animate-spin rounded-full border-2 border-border border-t-foreground"
          />
          기록을 저장하는 중…
        </>
      )}
    </p>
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
