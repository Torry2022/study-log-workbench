import assert from 'node:assert/strict';
import test from 'node:test';
import { ragPeriodLabel, ragSessionTimes, withAnswerPeriods } from '../lib/rag-message-time.ts';
import { planRagRetrieval } from '../lib/rag-retrieval-plan.ts';
import { resolveRagContextScope } from '../lib/rag-planning.ts';

const now = new Date('2032-01-06T16:30:00Z'); // Wednesday, January 7 in Shanghai
const dates = (query, time = now) => {
  const { dateFrom, dateTo } = planRagRetrieval(query, time);
  return [dateFrom, dateTo];
};

test('rolling periods include today and use calendar months across year and leap boundaries', () => {
  for (const query of ['近两个月学了什么', '回顾最近 2 个月记录', '过去二个月的变化']) {
    assert.deepEqual(dates(query), ['2031-11-08', '2032-01-07']);
  }
  assert.deepEqual(dates('近一个月', new Date('2032-03-31T09:00:00Z')), ['2032-03-01', '2032-03-31']);
  assert.deepEqual(dates('过去半年'), ['2031-07-08', '2032-01-07']);
  assert.deepEqual(dates('过去两周'), ['2031-12-25', '2032-01-07']);
  assert.deepEqual(dates('最近一周'), ['2032-01-01', '2032-01-07']);
  assert.deepEqual(dates('最近学了什么'), ['2032-01-01', '2032-01-07']);
  assert.equal(planRagRetrieval('最近0个月', now).invalidDate, true);
});

test('calendar comparisons retain each week or month instead of a combined search', () => {
  const weeks = planRagRetrieval('对比上周和本周的练习', now);
  assert.equal(weeks.strategy, 'comparison');
  assert.deepEqual(weeks.ranges, [
    { dateFrom: '2031-12-29', dateTo: '2032-01-04' },
    { dateFrom: '2032-01-05', dateTo: '2032-01-07' }
  ]);
  assert.deepEqual(dates('上周日志汇总'), ['2031-12-29', '2032-01-04']);
  assert.deepEqual(dates('上一周日志汇总'), ['2031-12-29', '2032-01-04']);
  assert.deepEqual(dates('上上个月的记录'), ['2031-11-01', '2031-11-30']);
  assert.deepEqual(dates('上一个月的记录'), ['2031-12-01', '2031-12-31']);
  assert.deepEqual(dates('从去年以来'), ['2031-01-01', '2032-01-07']);
  assert.deepEqual(dates('整理2031年的记录'), ['2031-01-01', '2031-12-31']);
  assert.deepEqual(planRagRetrieval('对比去年和今年的项目', now).ranges, [
    { dateFrom: '2031-01-01', dateTo: '2031-12-31' },
    { dateFrom: '2032-01-01', dateTo: '2032-12-31' }
  ]);
  assert.deepEqual(dates('从上个月到今天'), ['2031-12-01', '2032-01-07']);
  assert.deepEqual(dates('上月至本月'), ['2031-12-01', '2032-01-31']);
  assert.deepEqual(dates('上周二至周五'), ['2031-12-30', '2032-01-02']);
  assert.deepEqual(dates('上周末'), ['2032-01-03', '2032-01-04']);
  assert.deepEqual(dates('上周五的记录'), ['2032-01-02', '2032-01-02']);
  assert.deepEqual(dates('这周以来的安排'), ['2032-01-05', '2032-01-07']);
  assert.deepEqual(dates('上周至今的记录'), ['2031-12-29', '2032-01-07']);
  assert.deepEqual(planRagRetrieval('对比本月与上月的材料', now).ranges, [
    { dateFrom: '2031-12-01', dateTo: '2031-12-31' },
    { dateFrom: '2032-01-01', dateTo: '2032-01-31' }
  ]);
});

test('open-ended dates end at query day, not the end of the named month', () => {
  for (const query of ['去年十一月以来读过哪些书', '从2031年11月至今的笔记', '2031-11到现在的内容']) {
    assert.deepEqual(dates(query), ['2031-11-01', '2032-01-07']);
  }
  assert.deepEqual(dates('自2031年12月27日起至今'), ['2031-12-27', '2032-01-07']);
  assert.deepEqual(dates('2031-12-27以来'), ['2031-12-27', '2032-01-07']);
  assert.equal(planRagRetrieval('2032年2月以来的总结', now).invalidDate, true);
  assert.deepEqual(dates('最近两个月发布的模型我有记录吗'), [undefined, undefined]);
  assert.deepEqual(dates('上周发布的版本我有记录吗'), [undefined, undefined]);
  assert.deepEqual(dates('哪里记过“最近两个月”'), [undefined, undefined]);
  assert.deepEqual(dates('最近邻算法是什么'), [undefined, undefined]);
});

const history = [{ role: 'user', content: '整理近一周的资料',
  evidenceScope: { mode: 'logs_only', coverage: 'search', asOf: '2031-12-29', dateFrom: '2031-12-23', dateTo: '2031-12-29' } }, { role: 'assistant', content: '已整理' }];
const resolve = (question, messages = history, scopeSource = 0) => resolveRagContextScope(question, messages,
  { query: '2043年4月另一条问题', strategy: 'comparison', scopeSource }, now);

test('a stored scope pins relative dates, including a literal lookup with an explicit continuation', () => {
  for (const query of ['仍在上述范围内，查找“热传导”', '在这段时间里搜索“热传导”']) {
    const { plan } = resolve(query);
    assert.equal(plan.matchMode, 'literal');
    assert.equal(plan.literalQuery, '热传导');
    assert.equal(plan.dateFrom, '2031-12-23');
    assert.equal(plan.dateTo, '2031-12-29');
    assert.equal(plan.strategy, 'relevance');
  }
  assert.equal(resolve('它有哪些变化').plan.dateFrom, '2031-12-23');
  assert.equal(resolve('2031年3月查找“热传导”').plan.dateFrom, '2031-03-01');
  assert.equal(resolve('2031年3月查找“热传导”').plan.literalQuery, '热传导');
  assert.equal(resolve('哪里出现过“上述范围内”').plan.dateFrom, undefined);
  assert.equal(resolve('查找“新词”', history, null).plan.dateFrom, undefined);
});

test('inherited literal lookup preserves gaps, but unresolved references never broaden to all dates', () => {
  const question = '在上述范围内，查找“分组”';
  const range = [{ role: 'user', content: '比较2030年8月和10月' }];
  assert.deepEqual(resolve(question, range).plan.ranges, [
    { dateFrom: '2030-08-01', dateTo: '2030-08-31' },
    { dateFrom: '2030-10-01', dateTo: '2030-10-31' }
  ]);
  assert.throws(() => resolve(question, [{ role: 'user', content: '今年读了哪些书' }]), { code: 'RAG_CONTEXT_UNCERTAIN' });
  assert.throws(() => resolve(question, range, null), { code: 'RAG_CONTEXT_UNCERTAIN' });
});

test('only the matching answer version receives its saved or live date range, without editing history', () => {
  const ranges = [
    { dateFrom: '2031-11-03', dateTo: '2031-11-07' },
    { dateFrom: '2031-12-12', dateTo: '2031-12-12' }
  ];
  const evidenceScope = { ...history[0].evidenceScope, dateFrom: ranges[0].dateFrom, dateTo: ranges[1].dateTo, ranges, coverage: 'partial' };
  const summary = { id: 'first', createdAt: '2031-12-29T12:00:00Z', sessionId: 's', evidenceScope };
  const { answerPeriods } = ragSessionTimes([summary, { ...summary, id: 'other', sessionId: 'another' },
    { ...summary, id: 'old', evidenceScope: undefined }, { ...summary, id: 'deleted', applicable: false }], 's');
  assert.deepEqual(answerPeriods, { 'first:assistant': '日志范围 2031-11-03 至 2031-11-07、2031-12-12，未完整读取' });
  const live = { id: 'retry', sessionId: 's', questionMessageId: 'first:user', result: { evidenceScope: ranges[1] } };
  const messages = [{ id: 'first:user', role: 'user' }, { id: 'first:assistant', role: 'assistant' },
    { id: 'retry:assistant', role: 'assistant' }, { id: 'old:assistant', role: 'assistant' }];
  const view = withAnswerPeriods(messages, [live], 's', answerPeriods);
  assert.deepEqual(view.map(message => message.periodLabel), [undefined, answerPeriods['first:assistant'], '日志范围 2031-12-12', undefined]);
  assert.equal(messages.some(message => 'periodLabel' in message), false);
  assert.equal(ragPeriodLabel({ ...evidenceScope, ranges: [{ dateFrom: 'invalid' }] }), '');
  assert.equal(ragPeriodLabel({ mode: 'logs_only' }), '');
});

test('typographic spaces around calendar units never broaden an exact lookup', () => {
  const plan = planRagRetrieval('2030 年 8 月查找“key 1 月”', now);
  assert.equal(plan.literalQuery, 'key 1 月');
  assert.deepEqual([plan.dateFrom, plan.dateTo], ['2030-08-01', '2030-08-31']);
  assert.deepEqual(dates('2030 年 7 月 2 日 至 8 月 3 日的日志'), ['2030-07-02', '2030-08-03']);
  assert.deepEqual(dates('去年 11 月 6 日记过什么'), ['2031-11-06', '2031-11-06']);
});
