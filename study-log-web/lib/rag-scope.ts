import { chinaTodayIso, type RagRetrievalPlan } from "./rag-retrieval-plan.ts";
import type { RagAnswerMode, RagEvidenceScope } from "./rag-types.ts";

export function evidenceScope(now: Date, mode: RagAnswerMode, plan: RagRetrievalPlan,
  coverage: RagEvidenceScope["coverage"]): RagEvidenceScope {
  return {
    asOf: chinaTodayIso(now), mode, coverage,
    ...(plan.dateFrom && plan.dateTo ? { dateFrom: plan.dateFrom, dateTo: plan.dateTo } : {}),
    ...(plan.ranges?.length ? { ranges: plan.ranges } : {})
  };
}
