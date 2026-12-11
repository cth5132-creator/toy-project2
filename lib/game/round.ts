export type RuleKey =
  | "sign"
  | "amount"
  | "date"
  | "recipient"
  | "attach"
  | "approver"
  | "minAmount"
  | "docNo";
export type Action = "approve" | "reject";
export type EndReason = "time" | "strikes";
export type Random = () => number;

export type ApprovalDocument = {
  title: string;
  drafter: string;
  amount: number;
  writtenOn: Date;
  recipient: string;
  signature: string | null;
  // 새 규정이 뽑힌 판에서만 서류에 보이는 값. 모든 서류가 항상 만들어 둔다.
  attachments: number;
  approved: boolean;
  docNo: string | null;
  violation: RuleKey | null;
  limitMs: number;
};

export type Feedback = {
  kind: "good" | "bad" | "miss";
  text: string;
};

export type Round = {
  startedAt: number;
  today: Date;
  rand: Random;
  // 이번 판에 뽑힌 결재 규정. 단계 순서대로 하나씩 보인다.
  rules: RuleKey[];
  stage: number;
  score: number;
  strikes: number;
  correct: number;
  handled: number;
  missed: number;
  doc: ApprovalDocument;
  docShownAt: number;
  stamped: Action | null;
  feedback: Feedback | null;
  feedbackUntil: number;
  over: EndReason | null;
};

export type Result = {
  reason: EndReason;
  score: number;
  accuracy: number | null;
  correct: number;
  handled: number;
  strikes: number;
  missed: number;
};

export const ROUND_MS = 30_000;
export const MAX_STRIKES = 3;
const STAGE_MS = 7_500;
const FEEDBACK_MS = 700;
const PENALTY = 20;
const AMOUNT_LIMIT = 1_000_000;
const AMOUNT_MIN = 10_000;
const RULES_PER_ROUND = 4;
const MAX_SPEED_BONUS_RATIO = 0.5;

const STAGES = [
  { limitMs: 4000, trapRatio: 0.3, gain: 10 },
  { limitMs: 3200, trapRatio: 0.4, gain: 20 },
  { limitMs: 2600, trapRatio: 0.5, gain: 30 },
  { limitMs: 2100, trapRatio: 0.55, gain: 40 },
];
// 규정 풀. 한 판을 시작할 때 이 중 4개가 순서까지 무작위로 뽑힌다.
const RULE_POOL: RuleKey[] = [
  "sign",
  "amount",
  "date",
  "recipient",
  "attach",
  "approver",
  "minAmount",
  "docNo",
];
const DEFAULT_RULES: RuleKey[] = RULE_POOL.slice(0, RULES_PER_ROUND);
const REASONS: Record<RuleKey, string> = {
  sign: "담당자 서명 누락",
  amount: "금액 한도 초과",
  date: "작성일이 오늘 이후",
  recipient: "수신처가 재무팀이 아님",
  attach: "첨부 서류 없음",
  approver: "팀장 확인 누락",
  minAmount: "금액이 최소 금액 미만",
  docNo: "문서번호 누락",
};
const RULE_TEXT: Record<RuleKey, (today: Date) => string> = {
  sign: () => "담당자 서명이 있어야 합니다",
  amount: () => "금액이 1,000,000원 이하여야 합니다",
  date: (today) =>
    `작성일이 오늘(${today.getMonth() + 1}월 ${today.getDate()}일) 이후면 안 됩니다`,
  recipient: () => "수신처가 재무팀이어야 합니다",
  attach: () => "첨부 서류가 1건 이상이어야 합니다",
  approver: () => "팀장 확인이 있어야 합니다",
  minAmount: () => "금액이 10,000원 이상이어야 합니다",
  docNo: () => "문서번호가 있어야 합니다",
};

const TITLES = [
  "출장비 정산서",
  "비품 구매 요청서",
  "회식비 청구서",
  "교육비 지원 신청서",
  "외주 용역 계약 품의서",
  "택시비 영수증 정산",
  "사무용 의자 교체 품의",
];
const DRAFTERS = [
  "김민준 대리",
  "이서연 사원",
  "박지훈 과장",
  "최수아 주임",
  "정도윤 차장",
  "한예린 사원",
  "오세훈 대리",
];
const WRONG_RECIPIENTS = ["총무팀", "인사팀", "영업2팀"];

const pick = <T,>(items: T[], rand: Random): T =>
  items[Math.floor(rand() * items.length)];

function addDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

export function stageAt(elapsedMs: number): number {
  return Math.min(
    STAGES.length - 1,
    Math.max(0, Math.floor(elapsedMs / STAGE_MS))
  );
}

// 풀에서 서로 다른 4개를 순서까지 무작위로 뽑는다(Fisher-Yates).
// rand가 항상 최댓값에 가까우면 섞이지 않아 풀의 앞 4개가 그대로 나온다.
export function pickRules(rand: Random): RuleKey[] {
  const pool = [...RULE_POOL];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, RULES_PER_ROUND);
}

export function approvalRules(
  stage: number,
  today: Date,
  rules: RuleKey[] = DEFAULT_RULES
): string[] {
  return rules.slice(0, stage + 1).map((key) => RULE_TEXT[key](today));
}

export function makeDocument(
  stage: number,
  rand: Random,
  today: Date,
  rules: RuleKey[] = DEFAULT_RULES
): ApprovalDocument {
  const { limitMs, trapRatio } = STAGES[stage];
  const drafter = pick(DRAFTERS, rand);
  const doc: ApprovalDocument = {
    title: pick(TITLES, rand),
    drafter,
    amount: 30_000 + Math.floor((rand() * 920_000) / 100) * 100,
    writtenOn: addDays(today, -Math.floor(rand() * 10)),
    recipient: "재무팀",
    signature: drafter.split(" ")[0],
    attachments: 1 + Math.floor(rand() * 4),
    approved: true,
    docNo: `${today.getFullYear()}-${String(1 + Math.floor(rand() * 899)).padStart(3, "0")}`,
    violation: null,
    limitMs,
  };
  if (rand() < trapRatio) {
    const violation = pick(rules.slice(0, stage + 1), rand);
    doc.violation = violation;
    if (violation === "sign") doc.signature = null;
    if (violation === "amount") {
      doc.amount =
        AMOUNT_LIMIT + 100 + Math.floor((rand() * 3_000_000) / 100) * 100;
    }
    if (violation === "date") {
      doc.writtenOn = addDays(today, 1 + Math.floor(rand() * 14));
    }
    if (violation === "recipient") {
      doc.recipient = pick(WRONG_RECIPIENTS, rand);
    }
    if (violation === "attach") doc.attachments = 0;
    if (violation === "approver") doc.approved = false;
    if (violation === "minAmount") {
      doc.amount = 100 + Math.floor((rand() * (AMOUNT_MIN - 200)) / 100) * 100;
    }
    if (violation === "docNo") doc.docNo = null;
  }
  return doc;
}

export function startRound(now: number, rand: Random, today: Date): Round {
  const rules = pickRules(rand);
  return {
    startedAt: now,
    today,
    rand,
    rules,
    stage: 0,
    score: 0,
    strikes: 0,
    correct: 0,
    handled: 0,
    missed: 0,
    doc: makeDocument(0, rand, today, rules),
    docShownAt: now,
    stamped: null,
    feedback: null,
    feedbackUntil: 0,
    over: null,
  };
}

export function advance(round: Round, now: number): Round {
  if (round.over) return round;
  const elapsed = now - round.startedAt;
  const stage = stageAt(elapsed);
  let next = stage === round.stage ? round : { ...round, stage };

  if (elapsed >= ROUND_MS) {
    return { ...next, over: next.strikes >= MAX_STRIKES ? "strikes" : "time" };
  }

  if (next.feedback) {
    if (now < next.feedbackUntil) return next;
    if (next.strikes >= MAX_STRIKES) return { ...next, over: "strikes" };
    return {
      ...next,
      doc: makeDocument(stage, next.rand, next.today, next.rules),
      docShownAt: now,
      stamped: null,
      feedback: null,
    };
  }

  if (now - next.docShownAt >= next.doc.limitMs) {
    next = {
      ...next,
      missed: next.missed + 1,
      feedback: {
        kind: "miss",
        text: "놓친 서류 · 점수와 시말서는 그대로입니다",
      },
      feedbackUntil: now + FEEDBACK_MS,
    };
  }
  return next;
}

export function stamp(round: Round, action: Action, now: number): Round {
  if (round.over || round.feedback) return round;
  const { doc } = round;
  const trap = doc.violation !== null;
  const right = (action === "approve") !== trap;
  const base = {
    ...round,
    handled: round.handled + 1,
    stamped: action,
    feedbackUntil: now + FEEDBACK_MS,
  };

  if (right) {
    const gain = STAGES[round.stage].gain;
    const remaining = Math.max(
      0,
      Math.min(1, 1 - (now - round.docShownAt) / doc.limitMs)
    );
    const bonus = Math.round(gain * MAX_SPEED_BONUS_RATIO * remaining);
    const total = gain + bonus;
    const points = bonus > 0 ? `+${total}점 (속도 +${bonus})` : `+${total}점`;
    return {
      ...base,
      score: round.score + total,
      correct: round.correct + 1,
      feedback: {
        kind: "good",
        text:
          action === "approve"
            ? `${points} · 정상 서류에 도장`
            : `${points} · 함정 서류 반려: ${REASONS[doc.violation!]}`,
      },
    };
  }
  return {
    ...base,
    score: Math.max(0, round.score - PENALTY),
    strikes: round.strikes + 1,
    feedback: {
      kind: "bad",
      text:
        action === "approve"
          ? `시말서! ${REASONS[doc.violation!]} 서류에 도장 (−${PENALTY})`
          : `시말서! 규정에 맞는 정상 서류를 반려 (−${PENALTY})`,
    },
  };
}

export function summarize(round: Round): Result {
  return {
    reason: round.over ?? "time",
    score: round.score,
    accuracy:
      round.handled === 0
        ? null
        : Math.round((round.correct / round.handled) * 100),
    correct: round.correct,
    handled: round.handled,
    strikes: round.strikes,
    missed: round.missed,
  };
}
