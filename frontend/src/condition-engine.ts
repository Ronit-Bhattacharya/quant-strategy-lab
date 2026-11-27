import type { Condition, Operand, Operator } from './sdl';

export type ConditionContext = {
  current: Record<string, string | number | boolean>;
  previous?: Record<string, string | number | boolean>;
};

export type ConditionResult = {
  conditionId: string;
  passed: boolean;
  left: string | number | boolean;
  right: string | number | boolean;
  operator: Operator;
};

function resolveOperand(operand: Operand, values: Record<string, string | number | boolean>) {
  if (operand.kind === 'constant') return operand.value;
  if (!(operand.ref in values)) throw new Error(`Condition references missing value '${operand.ref}'.`);
  return values[operand.ref];
}

function numericPair(left: unknown, right: unknown) {
  if (typeof left !== 'number' || !Number.isFinite(left) || typeof right !== 'number' || !Number.isFinite(right)) {
    throw new Error('This comparison requires two finite numeric values.');
  }
  return [left, right] as const;
}

function compare(operator: Exclude<Operator, 'crosses_above' | 'crosses_below'>, left: any, right: any) {
  switch (operator) {
    case 'gt': { const [a,b]=numericPair(left,right); return a>b; }
    case 'gte': { const [a,b]=numericPair(left,right); return a>=b; }
    case 'lt': { const [a,b]=numericPair(left,right); return a<b; }
    case 'lte': { const [a,b]=numericPair(left,right); return a<=b; }
    case 'eq': return left===right;
    case 'neq': return left!==right;
    case 'in': return Array.isArray(right) ? right.includes(left) : String(right).split(',').map(x=>x.trim()).includes(String(left));
    case 'not_in': return Array.isArray(right) ? !right.includes(left) : !String(right).split(',').map(x=>x.trim()).includes(String(left));
  }
}

export function evaluateCondition(condition: Condition, context: ConditionContext): ConditionResult {
  const left = resolveOperand(condition.left, context.current);
  const right = resolveOperand(condition.right, context.current);

  let passed: boolean;
  if (condition.operator === 'crosses_above' || condition.operator === 'crosses_below') {
    if (!context.previous) throw new Error(`Condition '${condition.id}' requires previous-period values.`);
    const previousLeft = resolveOperand(condition.left, context.previous);
    const previousRight = resolveOperand(condition.right, context.previous);
    const [cl,cr]=numericPair(left,right);
    const [pl,pr]=numericPair(previousLeft,previousRight);
    passed = condition.operator === 'crosses_above'
      ? pl <= pr && cl > cr
      : pl >= pr && cl < cr;
  } else {
    passed = compare(condition.operator, left, right);
  }

  return {conditionId:condition.id,passed,left,right,operator:condition.operator};
}

export function evaluateAllConditions(conditions: Condition[], context: ConditionContext) {
  const results = conditions.map(condition => evaluateCondition(condition, context));
  return {passed: results.every(result => result.passed), results};
}

export function evaluateAnyCondition(conditions: Condition[], context: ConditionContext) {
  const results = conditions.map(condition => evaluateCondition(condition, context));
  return {passed: results.some(result => result.passed), results};
}
