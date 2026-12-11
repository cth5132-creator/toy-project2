import { describe, expect, test } from "vitest";

import {
  advance,
  approvalRules,
  makeDocument,
  pickRules,
  stageAt,
  stamp,
  startRound,
  summarize,
  type ApprovalDocument,
  type Round,
} from "@/lib/game/round";

const TODAY = new Date(2026, 11, 10);
const NORMAL = () => 0.99; // 항상 정상 서류를 만든다.

function seeded(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const okDoc: ApprovalDocument = {
  title: "출장비 정산서",
  drafter: "김민준 대리",
  amount: 500_000,
  writtenOn: new Date(2026, 11, 5),
  recipient: "재무팀",
  signature: "김민준",
  attachments: 2,
  approved: true,
  docNo: "2026-001",
  violation: null,
  limitMs: 4000,
};
const trapDoc: ApprovalDocument = {
  ...okDoc,
  amount: 1_700_000,
  violation: "amount",
};

function withDoc(round: Round, doc: ApprovalDocument): Round {
  return { ...round, doc };
}

// 해당 단계가 막 시작된 시점에 새 서류가 막 나온 상태.
function roundAtStage(stage: number, doc: ApprovalDocument): Round {
  const t = stage * 7_500;
  return { ...startRound(0, NORMAL, TODAY), stage, doc, docShownAt: t };
}

// 독립적인 결재 규정 검사: 서류 필드만 보고 어긴 규정을 센다.
function brokenRules(d: ApprovalDocument): string[] {
  const broken: string[] = [];
  if (d.signature === null) broken.push("sign");
  if (d.amount > 1_000_000) broken.push("amount");
  if (d.writtenOn.getTime() > TODAY.getTime()) broken.push("date");
  if (d.recipient !== "재무팀") broken.push("recipient");
  return broken;
}
const RULE_ORDER = ["sign", "amount", "date", "recipient"];

describe("시작", () => {
  test("한 판은 1단계, 점수 0, 시말서 0장으로 시작하고 첫 서류가 나온다", () => {
    const r = startRound(1000, NORMAL, TODAY);
    expect(r.stage).toBe(0);
    expect(r.score).toBe(0);
    expect(r.strikes).toBe(0);
    expect(r.over).toBeNull();
    expect(r.doc.title).not.toBe("");
    expect(r.feedback).toBeNull();
  });
});

describe("단계와 결재 규정", () => {
  test("단계는 7.5초마다 하나씩 오르고 4단계에서 멈춘다", () => {
    expect(stageAt(0)).toBe(0);
    expect(stageAt(7_499)).toBe(0);
    expect(stageAt(7_500)).toBe(1);
    expect(stageAt(14_999)).toBe(1);
    expect(stageAt(15_000)).toBe(2);
    expect(stageAt(22_500)).toBe(3);
    expect(stageAt(29_999)).toBe(3);
  });

  test("결재 규정은 단계마다 하나씩 늘고 앞선 규정은 바뀌지 않는다", () => {
    const all = approvalRules(3, TODAY);
    expect(all).toHaveLength(4);
    expect(all[0]).toContain("담당자 서명");
    expect(all[1]).toContain("1,000,000원 이하");
    expect(all[2]).toContain("오늘");
    expect(all[3]).toContain("재무팀");
    for (let stage = 0; stage < 3; stage++) {
      expect(approvalRules(stage, TODAY)).toHaveLength(stage + 1);
      expect(approvalRules(stage, TODAY)).toEqual(all.slice(0, stage + 1));
    }
  });

  test("진행 중 시간이 흐르면 단계가 오른다", () => {
    let r = startRound(0, NORMAL, TODAY);
    r = advance(r, 7_500);
    expect(r.stage).toBe(1);
    r = advance(r, 22_500);
    expect(r.stage).toBe(3);
  });
});

describe("서류 생성", () => {
  test("함정 서류는 현재까지 나온 규정 중 정확히 하나만 어기고 정상 서류는 모두 지킨다", () => {
    const rand = seeded(1);
    for (let stage = 0; stage < 4; stage++) {
      for (let i = 0; i < 600; i++) {
        const d = makeDocument(stage, rand, TODAY);
        const broken = brokenRules(d);
        if (d.violation === null) {
          expect(broken).toEqual([]);
        } else {
          expect(broken).toEqual([d.violation]);
          expect(RULE_ORDER.indexOf(d.violation)).toBeLessThanOrEqual(stage);
        }
      }
    }
  });

  test("함정 서류 비율은 단계가 오를수록 높아진다", () => {
    const rand = seeded(7);
    const ratios = [0, 1, 2, 3].map((stage) => {
      let traps = 0;
      for (let i = 0; i < 4000; i++) {
        if (makeDocument(stage, rand, TODAY).violation) traps++;
      }
      return traps / 4000;
    });
    expect(ratios[0]).toBeGreaterThan(0.26);
    expect(ratios[0]).toBeLessThan(0.34);
    expect(ratios[3]).toBeGreaterThan(0.51);
    expect(ratios[3]).toBeLessThan(0.59);
    expect(ratios[1]).toBeGreaterThan(ratios[0]);
    expect(ratios[2]).toBeGreaterThan(ratios[1]);
    expect(ratios[3]).toBeGreaterThan(ratios[2]);
  });

  test("서류 처리 제한 시간은 1단계 4초이고 단계가 오를 때마다 짧아진다", () => {
    const limits = [0, 1, 2, 3].map(
      (s) => makeDocument(s, NORMAL, TODAY).limitMs
    );
    expect(limits).toEqual([4000, 3200, 2600, 2100]);
  });
});

describe("처리와 판정", () => {
  test("정상 서류에 도장을 찍으면 현재 단계 가점을 받고 판정에 점수가 보인다", () => {
    const r0 = withDoc(startRound(0, NORMAL, TODAY), okDoc);
    const r = stamp(r0, "approve", 3999); // 제한 시간 직전: 속도 보너스 0
    expect(r.score).toBe(10);
    expect(r.correct).toBe(1);
    expect(r.handled).toBe(1);
    expect(r.stamped).toBe("approve");
    expect(r.feedback?.kind).toBe("good");
    expect(r.feedback?.text).toContain("+10");
  });

  test("함정 서류를 반려하면 결격 사유가 보이고 높은 단계일수록 가점이 크다", () => {
    const doc = { ...trapDoc, limitMs: 2100 };
    const r = stamp(roundAtStage(3, doc), "reject", 24_599); // 제한 시간 직전
    expect(r.score).toBe(40);
    expect(r.feedback?.text).toContain("+40");
    expect(r.feedback?.text).toContain("금액 한도 초과");
  });

  test("가점은 단계별로 10, 20, 30, 40점이다", () => {
    const gains = [0, 7_500, 15_000, 22_500].map((t) => {
      const stage = t / 7_500;
      const doc = { ...okDoc, limitMs: [4000, 3200, 2600, 2100][stage] };
      return stamp(roundAtStage(stage, doc), "approve", t + doc.limitMs - 1)
        .score;
    });
    expect(gains).toEqual([10, 20, 30, 40]);
  });

  test("함정 서류에 도장을 찍으면 시말서 1장과 감점, 틀린 이유가 보인다", () => {
    let r = withDoc(startRound(0, NORMAL, TODAY), trapDoc);
    r = { ...r, score: 50 };
    r = stamp(r, "approve", 500);
    expect(r.strikes).toBe(1);
    expect(r.score).toBe(30);
    expect(r.correct).toBe(0);
    expect(r.handled).toBe(1);
    expect(r.feedback?.kind).toBe("bad");
    expect(r.feedback?.text).toContain("시말서");
    expect(r.feedback?.text).toContain("금액 한도 초과");
  });

  test("정상 서류를 반려하면 시말서 1장을 받고 정상 서류였다는 이유가 보인다", () => {
    let r = withDoc(startRound(0, NORMAL, TODAY), okDoc);
    r = { ...r, score: 50 };
    r = stamp(r, "reject", 500);
    expect(r.strikes).toBe(1);
    expect(r.score).toBe(30);
    expect(r.feedback?.text).toContain("시말서");
    expect(r.feedback?.text).toContain("정상 서류");
  });

  test("점수는 0점 아래로 내려가지 않는다", () => {
    const r = stamp(withDoc(startRound(0, NORMAL, TODAY), okDoc), "reject", 500);
    expect(r.score).toBe(0);
    expect(r.strikes).toBe(1);
  });

  test("판정이 보이는 동안의 추가 입력은 무시된다", () => {
    const first = stamp(withDoc(startRound(0, NORMAL, TODAY), okDoc), "approve", 500);
    const second = stamp(first, "reject", 600);
    expect(second).toEqual(first);
  });

  test("판정 후 약 0.7초가 지나면 다음 서류가 나온다", () => {
    const first = stamp(withDoc(startRound(0, NORMAL, TODAY), okDoc), "approve", 500);
    const still = advance(first, 1100);
    expect(still.feedback).not.toBeNull();
    const next = advance(first, 1200);
    expect(next.feedback).toBeNull();
    expect(next.stamped).toBeNull();
    expect(next.doc).not.toBe(first.doc);
    expect(next.docShownAt).toBe(1200);
  });
});

describe("속도 보너스", () => {
  test("올바른 처리를 즉시 하면 단계 가점의 50%가 보너스로 붙고 판정에 함께 보인다", () => {
    const r = stamp(roundAtStage(0, okDoc), "approve", 0);
    expect(r.score).toBe(15);
    expect(r.feedback?.text).toContain("+15점 (속도 +5)");
  });

  test("보너스는 남은 제한 시간 비율에 비례해 정수로 반올림된다", () => {
    // 4000ms 중 1000ms 사용: 남은 75% × 가점 10 × 50% = 3.75 → 4
    const r = stamp(roundAtStage(0, okDoc), "approve", 1000);
    expect(r.score).toBe(14);
    expect(r.feedback?.text).toContain("+14점 (속도 +4)");
  });

  test("높은 단계일수록 최대 보너스가 크다", () => {
    const doc = { ...trapDoc, limitMs: 2100 };
    const r = stamp(roundAtStage(3, doc), "reject", 22_500);
    expect(r.score).toBe(60);
    expect(r.feedback?.text).toContain("(속도 +20)");
    expect(r.feedback?.text).toContain("금액 한도 초과");
  });

  test("보너스가 0이면 속도 표시 없이 가점만 보인다", () => {
    const r = stamp(roundAtStage(0, okDoc), "approve", 3999);
    expect(r.feedback?.text).toContain("+10점");
    expect(r.feedback?.text).not.toContain("속도");
  });

  test("같은 단계에서는 더 빨리 처리할수록 점수가 같거나 높다", () => {
    const scores = [0, 500, 1000, 2000, 3000, 3999].map(
      (t) => stamp(roundAtStage(0, okDoc), "approve", t).score
    );
    for (let i = 1; i < scores.length; i++) {
      expect(scores[i]).toBeLessThanOrEqual(scores[i - 1]);
    }
    expect(scores[0]).toBeGreaterThan(scores[scores.length - 1]);
  });

  test("잘못 처리하면 빨리 눌러도 보너스 없이 감점은 일정하다", () => {
    const fast = stamp({ ...roundAtStage(0, okDoc), score: 50 }, "reject", 0);
    const slow = stamp({ ...roundAtStage(0, okDoc), score: 50 }, "reject", 3999);
    expect(fast.score).toBe(30);
    expect(slow.score).toBe(30);
    expect(fast.feedback?.text).not.toContain("속도");
  });
});

describe("놓친 서류", () => {
  test("제한 시간 안에 처리하지 못하면 점수와 시말서는 그대로이고 정확도에서 빠진다", () => {
    let r = withDoc(startRound(0, NORMAL, TODAY), okDoc);
    r = advance(r, 3999);
    expect(r.feedback).toBeNull();
    r = advance(r, 4000);
    expect(r.feedback?.kind).toBe("miss");
    expect(r.feedback?.text).toContain("놓친 서류");
    expect(r.score).toBe(0);
    expect(r.strikes).toBe(0);
    expect(r.missed).toBe(1);
    expect(r.handled).toBe(0);
  });
});

describe("종료", () => {
  test("시말서 3장째 판정을 보여 준 뒤 판이 끝난다", () => {
    let r = startRound(0, NORMAL, TODAY);
    let t = 0;
    for (let i = 0; i < 3; i++) {
      r = withDoc(r, okDoc);
      t += 100;
      r = stamp(r, "reject", t);
      if (i < 2) {
        t += 700;
        r = advance(r, t);
      }
    }
    expect(r.strikes).toBe(3);
    expect(r.over).toBeNull();
    expect(r.feedback?.text).toContain("시말서");
    r = advance(r, t + 700);
    expect(r.over).toBe("strikes");
  });

  test("30초가 되면 판이 끝난다", () => {
    let r = startRound(0, NORMAL, TODAY);
    r = advance(r, 29_999);
    expect(r.over).toBeNull();
    r = advance(r, 30_000);
    expect(r.over).toBe("time");
  });

  test("시말서 3장째 판정이 보이는 중에 30초가 지나도 종료 사유는 시말서다", () => {
    let r = withDoc(startRound(0, NORMAL, TODAY), okDoc);
    r = { ...r, strikes: 2 };
    r = stamp(r, "reject", 29_600);
    expect(r.strikes).toBe(3);
    expect(advance(r, 30_000).over).toBe("strikes");
  });

  test("끝난 판은 입력과 시간 경과를 받지 않는다", () => {
    const over = advance(startRound(0, NORMAL, TODAY), 30_000);
    expect(stamp(over, "approve", 30_100)).toEqual(over);
    expect(advance(over, 31_000)).toEqual(over);
  });
});

describe("결과", () => {
  test("정확도는 올바른 처리 ÷ 처리한 전체를 백분율 정수로 보여 준다", () => {
    const base = advance(startRound(0, NORMAL, TODAY), 30_000);
    const r = { ...base, correct: 19, handled: 22, missed: 3, strikes: 2, score: 380 };
    expect(summarize(r)).toEqual({
      reason: "time",
      score: 380,
      accuracy: 86,
      correct: 19,
      handled: 22,
      strikes: 2,
      missed: 3,
    });
  });

  test("처리한 서류가 없으면 정확도는 없다", () => {
    const r = advance(startRound(0, NORMAL, TODAY), 30_000);
    expect(summarize(r).accuracy).toBeNull();
  });

  test("시말서로 끝나면 종료 사유가 시말서다", () => {
    const r = { ...startRound(0, NORMAL, TODAY), over: "strikes" as const, strikes: 3 };
    expect(summarize(r).reason).toBe("strikes");
  });
});

const ALL_RULES = ["sign", "amount", "date", "recipient", "attach", "approver", "minAmount", "docNo"] as const;

// 모든 규정을 서류 필드만 보고 독립적으로 검사한다.
function brokenAll(d: ApprovalDocument): string[] {
  const broken: string[] = [];
  if (d.signature === null) broken.push("sign");
  if (d.amount > 1_000_000) broken.push("amount");
  if (d.writtenOn.getTime() > TODAY.getTime()) broken.push("date");
  if (d.recipient !== "재무팀") broken.push("recipient");
  if (d.attachments < 1) broken.push("attach");
  if (!d.approved) broken.push("approver");
  if (d.amount < 10_000) broken.push("minAmount");
  if (d.docNo === null) broken.push("docNo");
  return broken;
}

describe("한 판마다 뽑히는 결재 규정", () => {
  test("규정 풀 8개 중 서로 다른 4개가 뽑히고 풀 밖의 규정은 없다", () => {
    const rand = seeded(3);
    for (let i = 0; i < 500; i++) {
      const rules = pickRules(rand);
      expect(rules).toHaveLength(4);
      expect(new Set(rules).size).toBe(4);
      for (const r of rules) expect(ALL_RULES).toContain(r);
    }
  });

  test("같은 무작위 값이면 같은 규정과 순서가, 다른 값이면 다른 조합이 나오고 모든 규정이 뽑힌다", () => {
    expect(pickRules(seeded(5))).toEqual(pickRules(seeded(5)));
    const seen = new Set<string>();
    const combos = new Set<string>();
    const rand = seeded(11);
    for (let i = 0; i < 2000; i++) {
      const rules = pickRules(rand);
      combos.add(rules.join());
      rules.forEach((r) => seen.add(r));
    }
    expect(combos.size).toBeGreaterThan(100);
    expect([...seen].sort()).toEqual([...ALL_RULES].sort());
  });

  test("한 판이 시작될 때 규정이 정해지고 판이 흐르는 동안 바뀌지 않는다", () => {
    let r = startRound(0, seeded(9), TODAY);
    const rules = [...r.rules];
    expect(rules).toHaveLength(4);
    for (let t = 1000; t <= 29_000; t += 1000) {
      r = advance(r, t);
      expect(r.rules).toEqual(rules);
    }
  });

  test("단계마다 뽑힌 순서대로 규정이 하나씩 늘고 앞선 규정은 바뀌지 않는다", () => {
    const rules = ["docNo", "minAmount", "approver", "attach"] as const;
    const texts = [0, 1, 2, 3].map((s) => approvalRules(s, TODAY, [...rules]));
    expect(texts[3]).toEqual([
      "문서번호가 있어야 합니다",
      "금액이 10,000원 이상이어야 합니다",
      "팀장 확인이 있어야 합니다",
      "첨부 서류가 1건 이상이어야 합니다",
    ]);
    for (let s = 0; s < 3; s++) expect(texts[s]).toEqual(texts[3].slice(0, s + 1));
  });

  test("어떤 조합에서도 함정 서류는 지금까지 나온 규정 중 정확히 하나만 어기고 정상 서류는 모든 규정을 지킨다", () => {
    const rand = seeded(21);
    for (let c = 0; c < 40; c++) {
      const rules = pickRules(rand);
      for (let stage = 0; stage < 4; stage++) {
        for (let i = 0; i < 150; i++) {
          const d = makeDocument(stage, rand, TODAY, rules);
          const broken = brokenAll(d);
          if (d.violation === null) {
            expect(broken).toEqual([]);
          } else {
            expect(broken).toEqual([d.violation]);
            expect(rules.slice(0, stage + 1)).toContain(d.violation);
          }
        }
      }
    }
  });

  test("규정 조합과 관계없이 처리 제한 시간, 함정 비율, 점수 계산이 같다", () => {
    const a = ["sign", "amount", "date", "recipient"] as const;
    const b = ["docNo", "attach", "approver", "minAmount"] as const;
    for (const stage of [0, 1, 2, 3]) {
      expect(makeDocument(stage, NORMAL, TODAY, [...a]).limitMs).toBe(
        makeDocument(stage, NORMAL, TODAY, [...b]).limitMs
      );
    }
    const ratio = (rules: readonly (typeof ALL_RULES)[number][]) => {
      const rand = seeded(33);
      let traps = 0;
      for (let i = 0; i < 4000; i++) {
        if (makeDocument(3, rand, TODAY, [...rules]).violation) traps++;
      }
      return traps / 4000;
    };
    expect(Math.abs(ratio(a) - ratio(b))).toBeLessThan(0.03);
    // 같은 판정이면 규정 조합과 무관하게 같은 점수와 시말서가 된다.
    for (const rules of [a, b]) {
      const r0 = { ...withDoc(startRound(0, NORMAL, TODAY), okDoc), rules: [...rules] };
      const good = stamp(r0, "approve", 0);
      expect(good.score).toBe(15);
      const bad = stamp(withDoc(r0, { ...okDoc, violation: "sign" }), "approve", 0);
      expect(bad.strikes).toBe(1);
      expect(bad.score).toBe(0);
    }
  });

  test("새 규정을 어긴 함정 서류를 반려하면 결격 사유가, 도장을 찍으면 시말서와 이유가 보인다", () => {
    const reasons = {
      attach: "첨부 서류 없음",
      approver: "팀장 확인 누락",
      minAmount: "최소 금액",
      docNo: "문서번호 누락",
    } as const;
    for (const [key, text] of Object.entries(reasons)) {
      const trap = { ...okDoc, violation: key as keyof typeof reasons };
      const rejected = stamp(withDoc(startRound(0, NORMAL, TODAY), trap), "reject", 100);
      expect(rejected.feedback?.kind).toBe("good");
      expect(rejected.feedback?.text).toContain(text);
      const approved = stamp(withDoc(startRound(0, NORMAL, TODAY), trap), "approve", 100);
      expect(approved.feedback?.text).toContain("시말서");
      expect(approved.feedback?.text).toContain(text);
    }
  });
});
